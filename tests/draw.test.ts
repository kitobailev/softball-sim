import { describe, expect, it } from 'vitest';
import teamData from '../data/teams.json';
import tuning from '../data/draw.json';
import { freshPast, ranked, type Past } from '../src/sim/draw';
import { COMPETITIONS, isOver, LEAGUES, newSeason, nextWeek, ourFixture, pastOf, record, toPlay, winnerOf, type SeasonState } from '../src/sim/season';
import { opposition, ourSquad } from '../src/sim/team';
import { aboutOpponent } from '../src/ui/seasonWords';

const ids = teamData.teams.map((t) => t.id);
const real = Object.fromEntries(teamData.teams.map((t) => [t.id, t.strength]));
/** A whole season in a moment: stronger teams usually win, and luck does the rest. ours decides our own. */
function play(s: SeasonState, ours?: boolean) {
  let g = s.seed;
  const luck = () => ((g = (Math.imul(g ^ (g >>> 15), 0x2c1b3c6d) + 12345) >>> 0) / 2 ** 32) * 9 - 4.5;
  while (!isOver(s)) {
    for (const f of toPlay(s)) {
      const us = f.teams.indexOf(s.us);
      const first = us >= 0 && ours !== undefined ? ours === (us === 0) : s.strengths[f.teams[0]] - s.strengths[f.teams[1]] + luck() > 0;
      record(s, f, first ? [14, 9] : [9, 14]);
    }
    nextWeek(s);
  }
  return s;
}
const league = (s: SeasonState) => s.leagues.find((l) => l.includes(s.us))!;

describe.each(['basemakers', 'the-crabs', 'girlguiding'])('the draw for %s', (us) => {
  it('gives every league one team from each pot, for fifty seasons', () => {
    let past: Past = freshPast();
    let before: string[] = [];
    for (let n = 1; n <= 50; n++) {
      const s = newSeason(n * 104729, n, us, past);
      expect(s.pots!.map((p) => p.length)).toEqual(Array(6).fill(LEAGUES));
      expect(s.leagues.flat().sort()).toEqual([...ids].sort());
      for (const l of s.leagues) expect(s.pots!.map((pot) => pot.filter((id) => l.includes(id)).length)).toEqual(Array(6).fill(1));
      expect(league(s).filter((id) => before.includes(id)).length).toBeLessThanOrEqual(tuning.repeats);
      expect(league(s)).not.toContain(s.friendly);
      for (const id of league(s)) if (id !== us) expect(aboutOpponent(s, id)).not.toMatch(/undefined|\{/);
      const now = Object.values(s.strengths);
      expect(Math.min(...now)).toBeGreaterThanOrEqual(1);
      expect(Math.max(...now)).toBeLessThanOrEqual(10);
      // Nobody is the same for ever, but there are always better and worse teams.
      expect(Math.max(...now) - Math.min(...now)).toBeGreaterThan(3);
      before = league(s).filter((id) => id !== us);
      past = pastOf(play(s));
    }
  });
  it('is the same every time for the same season', () => {
    const past = pastOf(play(newSeason(5, 1, us)));
    expect(newSeason(77, 2, us, past)).toEqual(newSeason(77, 2, us, past));
    expect(newSeason(78, 2, us, past).leagues).not.toEqual(newSeason(77, 2, us, past).leagues);
  });
  it('puts us in a better pot after a good season than a bad one', () => {
    const pot = (won: boolean) => newSeason(9, 2, us, pastOf(play(newSeason(5, 1, us), won))).pots!.findIndex((p) => p.includes(us));
    expect(pot(true)).toBe(0);
    expect(pot(false)).toBeGreaterThan(2);
  });
});
describe('seeding', () => {
  it('goes on strength for the first season, with ties settled by lots', () => {
    const { pots } = newSeason(3);
    const order = pots!.flat().map((id) => real[id]);
    expect(order).toEqual([...order].sort((a, b) => b - a));
    expect(newSeason(4).pots).not.toEqual(pots);
  });
  it('goes mostly on the season before after that', () => {
    const s = play(newSeason(11));
    const past = pastOf(s);
    const order = ranked(past, 1);
    expect(past.last!.order).toHaveLength(48);
    expect(order.indexOf(winnerOf(s, 'cup')!)).toBeLessThan(LEAGUES);
    // The Plate is worth more than going out of the Cup at once.
    const plate = past.last!.order.indexOf(winnerOf(s, 'plate')!);
    const out = Object.entries(past.last!.finishes).filter(([, f]) => f.competition === 'bluestepCup' && !f.won && f.place === 2).map(([id]) => past.last!.order.indexOf(id));
    expect(plate).toBeLessThan(Math.max(...out));
    for (const c of COMPETITIONS) expect(past.last!.finishes[winnerOf(s, c)!]).toMatchObject({ competition: c, won: true });
  });
  it('forgets a season that was given up on', () => {
    const past = pastOf(play(newSeason(1)));
    const s = newSeason(2, 2, 'basemakers', past);
    for (const f of toPlay(s)) record(s, f, [20, 1]);
    nextWeek(s);
    expect(pastOf(s)).toEqual(past);
    expect(pastOf(newSeason(6))).toEqual(freshPast());
  });
  it('says only what happened', () => {
    const s = play(newSeason(21));
    const past = pastOf(s);
    const next = newSeason(22, 2, 'basemakers', past);
    for (const m of past.last!.met.filter((m) => m.competition === 'league')) {
      expect(aboutOpponent(next, m.team)).toMatch(m.score[0] > m.score[1] ? /^You beat them 14 to 9/ : /^They beat you 14 to 9/);
      expect(s.results.some((r) => r.teams.includes(m.team) && r.teams.includes('basemakers'))).toBe(true);
    }
    const stranger = winnerOf(s, 'shield')!;
    if (!past.last!.met.some((m) => m.team === stranger)) expect(aboutOpponent(next, stranger)).toBe('Won the Shield last season');
  });
});
it('a team that has got better or worse still has the same people', () => {
  const [weak, strong] = [2, 9].map((x) => opposition('the-crabs', undefined, 0, x));
  const names = (t: typeof weak) => t.batting.map((id) => t.players[id].name);
  const total = (t: typeof weak) => Object.values(t.players).reduce((sum, p) => sum + Object.values(p.skills).reduce((a, b) => a + b, 0), 0);
  expect(names(strong)).toEqual(names(weak));
  expect(total(strong)).toBeGreaterThan(total(weak));
});
it('our own squad does not change with the seasons', () => {
  const before = JSON.stringify(ourSquad('basemakers'));
  expect(ourFixture(newSeason(3, 9, 'basemakers', pastOf(play(newSeason(2)))))).toBeNull();
  expect(JSON.stringify(ourSquad('basemakers'))).toBe(before);
});
