import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import teams from '../data/teams.json';
import squad from '../data/basemakers.json';
import { DEFAULT_TEAM, editionName, editionOf, kitOf, mascotOf, placesOf, realPeople } from '../src/sim/edition';
import { POSITIONS } from '../src/sim/config';
import { ourSide } from '../src/sim/facts';
import { FORMATS, lineNames, writeReport, type Recent } from '../src/sim/report';
import { createMatch, isOver, newSeason, nextWeek, ourFinish, ourFixture, record, scoreFor, simulateFixture, table, toPlay } from '../src/sim/season';
import { opposition, ourSquad } from '../src/sim/team';
import { traitOf } from '../src/sim/traits';
import { stakes, standing, verdict } from '../src/ui/seasonWords';

const others = teams.teams.map((t) => t.id).filter((id) => id !== DEFAULT_TEAM);
// Things that belong to one team and must never reach another
const PRIVATE = /Catch of the Day|basemaker|\barty\b|sheephaven|pinstripe(?!")|\bcats?\b|dr dan|sideways|mornington/i;

describe('a team with no edition', () => {
  it('has a full made-up squad, held to the same total as anyone, with a trait each', () => {
    for (const id of others) {
      const t = ourSquad(id);
      expect(editionOf(id)).toBeNull();
      expect(new Set(t.batting).size).toBe(10);
      expect(Object.keys(t.fielding).sort()).toEqual([...POSITIONS].sort());
      expect(t.bench.length).toBe(4);
      const people = Object.values(t.players);
      expect(new Set(people.map((p) => p.name)).size).toBe(14);
      for (const p of people) {
        expect(Object.values(p.skills).reduce((a, b) => a + b, 0)).toBe(35);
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
  it('meets a made-up Basemakers, never the real people', () => {
    for (const p of Object.values(opposition(DEFAULT_TEAM).players)) {
      expect(traitOf(p.id)).toBeUndefined();
      expect(realPeople.map((r) => r.name)).not.toContain(p.name);
    }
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
    expect(lineNames(DEFAULT_TEAM).length).toBeGreaterThan(lineNames('the-crabs').length + 25);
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
  expect(direct.sort()).toEqual(['src/debug.ts', 'src/sim/edition.ts']);
});
