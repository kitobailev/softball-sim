import { describe, expect, it } from 'vitest';
import { matchTuning, rules } from '../src/sim/config';
import { beforeMatch, choicesFor, decide, EVENTS, eventBy, outcomeOf, usualChoice, type Happening } from '../src/sim/events';
import { Match } from '../src/sim/match';
import { chooseBefore, claimWin, createMatch, eventBefore, isOver, newSeason, nextWeek, ourFixture, record, simulateFixture, table, toPlay } from '../src/sim/season';
import { opposition, ourSquad } from '../src/sim/team';
import { vibesData } from '../src/sim/vibes';

const us = 'basemakers';
const start = (o: Parameters<typeof Match.create>[3] = {}) => Match.create(ourSquad(us), opposition('dt-underdogs'), 7, { user: 0, events: false, ...o });
const did = (event: string, choice: string, outcome = 0): Happening => ({ event, choice, outcome, inning: 0, at: 0 });
/** A match with one event about to happen. */
function during(id: string, setUp: (m: Match) => void = () => {}) {
  const m = start();
  m.state.due = { id, from: 0, seed: 3 };
  setUp(m);
  return m;
}
const fieldersOf = (m: Match) => Object.values((m.startPlay({ speed: 60, launch: 20, spray: 0, height: 3 }) as unknown as { setup: { fielders: Record<string, { id: string; skills: Record<string, number> }> } }).setup.fielders);

describe('before a match', () => {
  it('every choice changes something in the match', () => {
    const plain = JSON.stringify(start().snapshot());
    for (const e of EVENTS.filter((e) => e.phase === 'preMatch')) for (const c of e.choices) c.outcomes.forEach((o, i) => {
      if (o.effects.walkover) return;
      const { events, ...after } = start({ before: [did(e.id, c.id, i)] }).snapshot();
      if (o.effects.wet) expect(o.effects).toHaveProperty('wet', true);
      else expect(JSON.stringify({ ...after, events: [] }), `${e.id} ${c.id}`).not.toBe(plain);
    });
  });
  it('late players start on the bench and come on when they arrive', () => {
    const usual = start().state.teams[0];
    const m = start({ before: [did('tube-strike', 'start')] });
    const team = m.state.teams[0];
    const late = usual.batting.filter((id) => !team.batting.includes(id));
    expect(late).toHaveLength(2);
    expect(late).not.toContain(usual.fielding.P);
    while (m.state.inning < 2) if (m.state.phase === 'break') (m.makePlannedSubstitutions(0), m.startNextHalf()); else m.simulateAtBat();
    for (const id of late) expect(team.batting).toContain(id);
  });
  it('players who cannot come are out for the whole match', () => {
    const usual = start().state.teams[0];
    const m = start({ before: [did('england-match', 'stay')] });
    const missing = usual.batting.filter((id) => !m.state.teams[0].batting.includes(id));
    expect(missing).toHaveLength(2);
    m.simulate();
    for (const id of missing) expect(m.state.log.some((e) => e.batter === id || e.fielder === id)).toBe(false);
    expect(m.state.vibes).not.toBe(vibesData.start);
  });
  it('a side with nobody spare simply plays', () => {
    const team = ourSquad(us);
    team.bench = [];
    const m = Match.create(team, opposition('dt-underdogs'), 7, { user: 0, events: false, before: [did('tube-strike', 'start')] });
    expect(m.state.teams[0].batting).toHaveLength(10);
    expect(m.simulate().state.phase).toBe('over');
  });
  it('heat bakes the ground and tires both sides in the second half only', () => {
    const m = start({ venue: 'hyde-park', before: [did('extreme-heat', 'play')] });
    expect(m.state.ground).toBe('tundra');
    const speeds = () => fieldersOf(m).map((p) => p.skills.speed);
    const fresh = speeds();
    m.state.inning = m.innings;
    expect(speeds().every((v, i) => v === Math.max(1, fresh[i] - 1))).toBe(true);
  });
  it('a shorter match is one innings shorter', () => {
    const m = start({ before: [did('captain-gig', 'quick')] });
    expect(m.innings).toBe(rules.match.innings.league - 1);
    expect(m.simulate().state.inning).toBeLessThanOrEqual(m.innings);
  });
  it('nothing happens twice in a season, and summer heat only comes in summer', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = newSeason(seed);
      while (!isOver(s)) {
        const f = ourFixture(s);
        if (f) simulateFixture(s, f);
        for (const x of toPlay(s)) record(s, x, x.teams[0] < x.teams[1] ? [9, 4] : [4, 9]);
        nextWeek(s);
      }
      const before = s.seen.filter((id) => eventBy(id).phase === 'preMatch');
      expect(new Set(before).size).toBe(before.length);
      expect(s.fairPlay.every((n) => n >= 1 && n <= 5)).toBe(true);
    }
    for (let seed = 0; seed < 400; seed++) expect(beforeMatch(seed, { stage: 'preseason', competition: 'friendly', seen: [] })?.id).not.toBe('extreme-heat');
  });
  it('is settled once, and the same answer always gives the same result', () => {
    let settled = 0;
    for (let seed = 1; seed < 20; seed++) {
      const make = () => { const s = newSeason(seed); nextWeek(s); return s; };
      const [a, b] = [make(), make()];
      const f = ourFixture(a)!;
      const e = eventBefore(a, f);
      if (!e) continue;
      settled++;
      expect(chooseBefore(a, f, e, e.choices[0].id)).toEqual(chooseBefore(b, f, e, e.choices[0].id));
      expect(eventBefore(a, f)).toBeNull();
      expect(createMatch(a, f, { watched: true }).state.events).toEqual(a.before!.events);
    }
    expect(settled).toBeGreaterThan(3);
  });
  it('a claimed win counts as a walkover, and only in the league', () => {
    const e = eventBy('oppo-short');
    expect(choicesFor(e, 'cup').map((c) => c.id)).not.toContain('claim');
    const s = newSeason(5);
    while (ourFixture(s)?.competition !== 'league') {
      for (const x of toPlay(s)) record(s, x, [5, 4]);
      nextWeek(s);
    }
    const f = ourFixture(s)!;
    chooseBefore(s, f, e, 'claim');
    claimWin(s, f);
    const row = table(s, f.slot).find((r) => r.team === us)!;
    expect([row.won, row.runsFor, row.runsAgainst]).toEqual([1, ...rules.season.walkoverScore]);
    expect(s.vibes).toBeLessThan(vibesData.start);
    expect(toPlay(s)).not.toContainEqual(f);
  });
});

describe('during a match', () => {
  it('waits for the right moment', () => {
    expect(during('generous-umpire').event?.id).toBe('generous-umpire');
    expect(during('wet-turf').event).toBeNull();
    expect(during('volleyball').event).toBeNull();
    expect(during('calling-by-committee').event).toBeNull();
    expect(during('calling-by-committee', (m) => (m.state.bases[0] = m.state.teams[0].batting[4])).event).not.toBeNull();
    expect(during('duck-or-goose', (m) => (m.state.count.balls = 1)).event).toBeNull();
  });
  it('the umpire can change the count, and honesty is noticed', () => {
    const own = during('generous-umpire');
    own.choose('own');
    expect(own.state.count).toEqual({ balls: 0, strikes: 1 });
    expect(own.startAtBat().count.strikes).toBe(1);
    expect(own.fairPlay).toBe(5);
    const quiet = during('generous-umpire');
    quiet.choose('quiet');
    expect(quiet.state.count.balls).toBe(1);
    expect([quiet.fairPlay, quiet.state.vibes]).toEqual([2, vibesData.start + vibesData.changes.disputedCall]);
  });
  it('a football match brings the outfield in for one innings', () => {
    const m = during('football-drift');
    const usual = matchTuning.alignments[0].positions;
    m.choose('share');
    const depth = ([x, y]: number[]) => Math.hypot(x, y);
    expect(depth(m.positions.LC)).toBeCloseTo(depth(usual.LC) - 35);
    expect(m.positions['1B']).toEqual(usual['1B']);
    m.state.inning++;
    expect(m.positions).toEqual(usual);
  });
  it('happens once, is remembered, and survives a save', () => {
    const m = during('duck-or-goose');
    const again = new Match(JSON.parse(JSON.stringify(m.snapshot())));
    expect(again.event?.id).toBe('duck-or-goose');
    again.choose('goose');
    expect(again.event).toBeNull();
    expect(again.state.events).toEqual([{ event: 'duck-or-goose', choice: 'goose', outcome: 0, inning: 1, at: 0 }]);
  });
  it('comes up in over a third of matches, and never in one that is only simulated around us', () => {
    let happened = 0;
    for (let seed = 1; seed <= 60; seed++) if (Match.create(ourSquad(us), opposition('dt-underdogs'), seed, { user: 0 }).simulate().state.events.length) happened++;
    expect(happened).toBeGreaterThan(20);
    expect(happened).toBeLessThan(45);
    expect(Match.create(opposition('the-crabs'), opposition('dt-underdogs'), 1).state.due).toBeNull();
  });
  it('chance picks between outcomes', () => {
    const e = eventBy('football-drift');
    const found = new Set(Array.from({ length: 40 }, (_, seed) => decide(e, 'ask', seed).outcome));
    expect([...found].sort()).toEqual([0, 1]);
    for (const x of EVENTS) expect(outcomeOf(decide(x, usualChoice(x).id, 1)).effects).toBeTruthy();
  });
});
