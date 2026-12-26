import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import teams from '../data/teams.json';
import squad from '../data/basemakers.json';
import { DEFAULT_TEAM, editionName, editionOf, kitOf, mascotOf, placesOf, realPeople } from '../src/sim/edition';
import { POSITIONS } from '../src/sim/config';
import { ourSide } from '../src/sim/facts';
import { lineNames, writeReport, type Recent } from '../src/sim/report';
import { FORMATS } from '../src/sim/reportStyles';
import { createMatch, isOver, newSeason, nextWeek, ourFinish, ourFixture, record, scoreFor, simulateFixture, table, toPlay } from '../src/sim/season';

import { matchFacts } from '../src/sim/facts';
import { Match } from '../src/sim/match';
import { choosePictures } from '../src/sim/shots';
import { arcOf } from '../src/sim/story';
import { opposition, ourSquad, renamed, visitorOf, type TeamSheet } from '../src/sim/team';
import { checkName } from '../src/sim/career';
import { lookOf } from '../src/ui/art/people';
import { traitOf } from '../src/sim/traits';
import { stakes, standing, verdict } from '../src/ui/seasonWords';

const others = teams.teams.map((t) => t.id).filter((id) => id !== DEFAULT_TEAM);
// Things that belong to one team and must never reach another
const PRIVATE = /Catch of the Day|basemaker|\barty\b|sheephaven|tattersalls|pinstripe(?!")|\bcats?\b|dr dan|sideways|mornington/i;

const firstMatch = (us: string, sheet: TeamSheet): Parameters<typeof createMatch> => {
  const s = newSeason(5, 1, us);
  while (!ourFixture(s)) nextWeek(s);
  return [s, ourFixture(s)!, { us: sheet, watched: true, difficulty: 'league', batFirst: 1 }];
};
/** Real people's names, apart from the one that starts sentences. */
const REAL = new RegExp(`\\b(${realPeople.map((p) => p.name).filter((n) => n !== 'Will').join('|')})\\b`);
describe('a team with no edition', () => {
  it('has a full made-up squad, no better in all than a real one, with a trait each', () => {
    for (const id of others) {
      const t = ourSquad(id);
      expect(editionOf(id)).toBeNull();
      expect(new Set(t.batting).size).toBe(10);
      expect(Object.keys(t.fielding).sort()).toEqual([...POSITIONS].sort());
      expect(t.bench.length).toBe(4);
      const people = Object.values(t.players);
      expect(new Set(people.map((p) => p.name)).size).toBe(14);
      for (const p of people) {
        expect(Object.values(p.skills).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(35);
        expect(traitOf(p.id)?.effect, p.id).toBeTruthy();
        expect(realPeople.map((r) => r.name)).not.toContain(p.name);
      }
      expect(ourSquad(id)).toEqual(t);
    }
  });
  it('has a kit, a face and places of its own, and no badge', () => {
    expect([mascotOf('the-crabs'), editionName('the-crabs')]).toEqual([null, null]);
    expect(kitOf('the-crabs')).not.toEqual(squad.kit.home);
    expect(Object.values(placesOf('the-crabs'))).not.toEqual(Object.values(placesOf(DEFAULT_TEAM)));
  });
  it('starts as good as its record, but nobody starts hopeless', () => {
    const total = (id: string) => new Set(Object.values(ourSquad(id).players).map((p) => Object.values(p.skills).reduce((a, b) => a + b, 0)));
    const by = [...teams.teams].filter((t) => t.id !== DEFAULT_TEAM).sort((a, b) => a.strength - b.strength);
    let last = 33;
    for (const t of by) {
      const [each, ...rest] = total(t.id);
      expect(rest, t.id).toEqual([]);
      expect(each, t.id).toBeGreaterThanOrEqual(last);
      expect(each, t.id).toBeLessThanOrEqual(35);
      last = each;
    }
    expect(last).toBe(35);
  });
  it('has a varied squad, much the same whichever side they are on', () => {
    for (const id of others) {
      const people = Object.values(ourSquad(id).players);
      const looks = people.map((p) => lookOf(p.id));
      expect(new Set(looks.map((l) => l.skin)).size, id).toBeGreaterThan(1);
      expect(new Set(looks.map((l) => l.style)).size, id).toBeGreaterThan(2);
      const met = Object.values(opposition(id).players);
      expect(met.map((p) => p.name)).toEqual(people.slice(0, met.length).map((p) => p.name));
      expect(met.map((p) => lookOf(p.id))).toEqual(looks.slice(0, met.length));
    }
  });
  it('keeps whatever its players are called, and nothing else changes', () => {
    const t = ourSquad('the-crabs');
    const [a, b] = Object.keys(t.players);
    const now = renamed(t, { [a]: 'Bob', nobody: 'Sue' });
    expect([now.players[a].name, now.players[b]]).toEqual(['Bob', t.players[b]]);
    expect(Object.keys(now.players)).toEqual(Object.keys(t.players));
    expect(t.players[a].name).not.toBe('Bob');
    // Whatever somebody types is only letters by the time it is a name.
    for (const [typed, name] of [['<b>$&{mvp}', 'bmvp'], ['  Zoë  C ', 'Zoë C'], ['Alexandrina-Maria', 'Alexandrin']]) expect(checkName(typed, t)).toEqual({ name });
    for (const typed of ['', '   ', "'-'", '💥']) expect(checkName(typed, t)).toEqual({ problem: 'none' });
    const m = createMatch(...firstMatch('the-crabs', renamed(t, Object.fromEntries(Object.keys(t.players).map((id, i) => [id, `O'Name-${i}`])))));
    m.simulate();
    for (const { id } of FORMATS) expect(JSON.stringify(writeReport(m.state, id, { recent: {} }).blocks), id).not.toMatch(/undefined|\{\w+\}/);
  });
  it('meets the real Basemakers, as they are and as they look, without their traits', () => {
    const turns = [0, 1, 2, 3, 4, 5, 6, 7].map((turn) => opposition(DEFAULT_TEAM, undefined, 0, undefined, turn));
    for (const p of turns.flatMap((met) => Object.values(met.players))) {
      const real = squad.players.find((r) => r.id === visitorOf(p.id))!;
      expect([real.name, real.agreedToAppear]).toEqual([p.name, true]);
      expect(lookOf(p.id)).toEqual(lookOf(real.id));
      expect(traitOf(p.id)).toBeUndefined();
      expect(Math.min(...Object.values(p.skills))).toBeGreaterThan(0);
    }
    for (const met of turns) {
      expect(new Set(met.batting).size).toBe(10);
      expect(new Set(Object.values(met.fielding))).toEqual(new Set(met.batting));
      // A few of the stand-ins get a point more, to be as hard to beat as the usual ten
      expect(Object.values(met.players).reduce((sum, p) => sum + Object.values(p.skills).reduce((a, b) => a + b, 0), 0)).toBe(met === turns[0] ? 380 : 385);
      expect(met.players[met.fielding.P].skills.pitching).toBeGreaterThan(4);
    }
  });
  it('gives every Basemaker a game, where they really play', () => {
    const outfield = ['LF', 'LC', 'RC', 'RF'];
    const area = (pos: string) => (outfield.includes(pos) ? 'outfield' : pos);
    const come = (turn: number) => opposition(DEFAULT_TEAM, undefined, 0, undefined, turn);
    expect(Object.values(come(0).fielding).map(visitorOf).sort()).toEqual(Object.values(squad.defaultLineup.fielding).sort());
    // Any three matches running bring nearly everyone, and the first three bring them all.
    const willing = squad.players.filter((p) => p.agreedToAppear === true).map((p) => p.id);
    expect(new Set([0, 1, 2].flatMap((n) => come(n).batting.map(visitorOf)))).toEqual(new Set(willing));
    for (let turn = 0; turn < 20; turn++) {
      expect(come(turn)).toEqual(come(turn));
      for (const [pos, id] of Object.entries(come(turn).fielding)) expect(squad.players.find((p) => p.id === visitorOf(id))!.positions.map(area), `${id} at ${pos}`).toContain(area(pos));
    }
  });
  it('meets different Basemakers next time, and the same ones all through a match', () => {
    const [s, ours] = firstMatch('the-crabs', ourSquad('the-crabs'));
    const f = { ...ours, teams: ['the-crabs', DEFAULT_TEAM] as [string, string] };
    const them = () => createMatch(s, f, { batFirst: 0 }).state.teams[1].batting;
    const first = them();
    expect(them()).toEqual(first);
    const m = createMatch(s, f, { batFirst: 0 });
    m.simulate();
    expect(m.state.teams[1].batting).toEqual(first);
    s.results.push({ ...f, score: [5, 4] } as (typeof s.results)[number]);
    expect(them().filter((id) => first.includes(id))).toEqual([]);
  });
  it('never puts a real Basemaker down in a report, and does say when they play well', () => {
    let praised = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const m = Match.create(ourSquad('the-crabs'), opposition(DEFAULT_TEAM, undefined, 0, undefined, seed), seed, { user: 0 });
      m.simulate();
      const facts = matchFacts(m.state);
      for (const f of [facts.match, ...facts.innings.map((i) => i.facts)]) {
        if (f.caught) expect(f.caught).toBe('their batter');
        expect(f.theirBeamerBy).toBeUndefined();
      }
      for (const x of facts.moments) if (x.other) expect(x.other).toBe('their batter');
      const arc = arcOf(m.state);
      for (const p of arc.halves.flatMap((h) => h.stops)) expect(p.facts.b).toBe('their batter');
      for (const p of choosePictures(m.state, arc)) if (p.facts.other) expect(p.facts.other).toBe('their batter');
      for (const { id } of FORMATS) {
        const said = JSON.stringify(writeReport(m.state, id, { recent: {} }).blocks);
        if (REAL.test(said)) praised++;
        // The only words a real name may come with are about something they did well, or a walk.
        for (const [sentence] of said.matchAll(/[^.!?"]+/g)) if (REAL.test(sentence)) expect(sentence, id).not.toMatch(/\b(caught|struck|strikes|dropped|drops|sorry|worst|fine|fined|out at)\b/i);
      }
    }
    expect(praised).toBeGreaterThan(25);
  });
  it.each(['dt-underdogs', 'the-crabs', 'mighty-cruks'])('%s can play whole seasons, with everything told from their side', (us) => {
    const seen = new Set<string>();
    const recent: Recent = {};
    for (const number of [1, 2]) {
      const s = newSeason(77 + number, number, us);
      let vibes = 0;
      while (!isOver(s)) {
        const f = ourFixture(s);
        if (f) {
          expect(f.teams).toContain(us);
          expect(stakes(s, f)).toBeTruthy();
          // By hand, then recorded the way the game records it
          const m = createMatch(s, f, { us: ourSquad(us), watched: true, difficulty: 'league', batFirst: 1 });
          expect(m.state.teams[m.state.user!].id).toBe(us);
          m.simulate();
          const [a, b] = m.score;
          record(s, f, scoreFor(f, m));
          const r = s.results.at(-1)!;
          expect(r.score[r.teams.indexOf(us)]).toBe([a, b][m.state.user!]);
          for (const e of m.state.log) for (const id of e.traits ?? []) seen.add(id);
          vibes += Math.abs(m.state.vibes - 50);
          expect(ourSide(m.state)).toBe(m.state.user);
          for (const { id } of FORMATS) {
            const text = JSON.stringify(writeReport(m.state, id, { fixture: f, recent }).blocks);
            // They may well be playing the Basemakers, whose name is on the fixture list like anyone else's
            const opponent = m.state.teams[1 - m.state.user!].name;
            expect(text.replaceAll(opponent, ''), id).not.toMatch(PRIVATE);
            if (m.state.teams.every((t) => t.id !== DEFAULT_TEAM)) expect(text, id).not.toMatch(REAL);
          }
        }
        for (const x of toPlay(s)) if (x.stage === 'preseason') simulateFixture(s, x); else record(s, x, x.teams[0] < x.teams[1] ? [9, 4] : [4, 9]);
        expect(verdict(s)).toBeTruthy();
        nextWeek(s);
      }
      const league = s.leagues.findIndex((l) => l.includes(us));
      expect(table(s, league).find((r) => r.team === us)).toEqual(standing(s).row);
      expect(standing(s).row.played).toBe(5);
      expect(ourFinish(s)).not.toBeNull();
      expect(vibes).toBeGreaterThan(0);
    }
    expect([...seen].every((id) => id.startsWith(`${us}:`) || id === 'vibes')).toBe(true);
    expect(seen.size).toBeGreaterThan(4);
  });
  it('is only told lines that anyone could say', () => {
    for (const { line } of lineNames('the-crabs')) expect(line).not.toMatch(PRIVATE);
    expect(lineNames(DEFAULT_TEAM).length).toBeGreaterThan(lineNames('the-crabs').length + 10);
  });
});

it('nothing shared mentions one team', () => {
  const edition = ['basemakers.json', 'basemakers-reports.json', 'history.json'];
  // The league lists every team, and places say which edition they belong to.
  const lists = ['teams.json', 'venues.json', 'calendar.json'];
  // Where a real figure or ruling came from. Never shown in the game.
  const sources = /"(note|rosterNote|basemakersPractice|basemakersAverage2026)"/;
  for (const f of readdirSync('data').filter((f) => !edition.includes(f) && !lists.includes(f))) {
    const text = readFileSync(`data/${f}`, 'utf8').split('\n').filter((l) => !sources.test(l)).join('\n');
    expect(text.match(PRIVATE)?.[0], f).toBeUndefined();
  }
  const code = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? code(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  const direct = code('src').filter((f) => f.endsWith('.ts') && /basemakers[\w-]*\.json'/.test(readFileSync(f, 'utf8')));
  expect(direct.sort()).toEqual(['src/debug.ts', 'src/sim/edition.ts', 'src/sim/report.ts']);
});
