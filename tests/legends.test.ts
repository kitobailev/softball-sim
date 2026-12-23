import { describe, expect, it } from 'vitest';
import squad from '../data/basemakers.json';
import { createOldFacesMatch, earn, oldFaces, oldFacesSheet, guestsAllowed, invite, legendsOf, metBy, newBook, nextArrival, reasonFor, REASONS, secretCode, welcome } from '../src/sim/legends';
import { Match, type LogEntry, type MatchState } from '../src/sim/match';
import { mentoring } from '../src/sim/pub';
import { whoIsHere } from '../src/sim/prep';
import { newSeason, type SeasonState } from '../src/sim/season';
import { opposition, ourSquad, positionOf, swapFielding, substitute } from '../src/sim/team';

const US = 'basemakers';
const find = (id: string) => legendsOf(US).find((l) => l.id === id)!;
const start = (seed = 1) => Match.create(ourSquad(US), opposition('dt-underdogs'), seed, { user: 0, events: false });
/** A finished match with this score and these things in our half of the field. */
const finished = (score: [number, number], field: Partial<LogEntry>[] = []): MatchState => {
  const m = start().snapshot();
  m.line = [[score[0]], [score[1]]];
  m.log = field.map((e) => ({ inning: 1, half: 1, batter: 'x', pitcher: 'y', result: 'single', runs: [], outs: [], ...e }) as LogEntry);
  return m;
};
const out = (base: number) => ({ id: 'a', base, how: 'forceOut' }) as unknown as LogEntry['outs'][number];
const error: Partial<LogEntry> = { result: 'error' };

describe('coming back', () => {
  it('has a reason for every legend, and a way to tell', () => {
    for (const l of legendsOf(US)) {
      expect(REASONS[l.unlock], l.name).toBeTypeOf('function');
      expect(reasonFor(US, l.unlock)).toBeTruthy();
    }
    expect(legendsOf(US)).toHaveLength(6);
  });
  it('happens for the right things and no others', () => {
    const s = newSeason(1);
    const who = (matches: MatchState[], season: SeasonState = s) => {
      const book = newBook(US);
      earn(book, matches, season);
      return book.earned;
    };
    expect(who([])).toEqual([]);
    expect(who([finished([3, 9], [error])])).toEqual([]);
    expect(who([finished([9, 3], [error])])).toEqual(['andy']);
    expect(who([finished([9, 3])])).toEqual(['andy', 'kate']);
    expect(who([finished([3, 9])])).toEqual([]);
    expect(who([1, 2, 3].map(() => finished([3, 9], [error])))).toEqual(['harry']);
    expect(who([finished([3, 9], [error, { result: 'fieldersChoice', outs: [out(2), out(3)] }])])).toEqual(['helen']);
    const outs = (n: number) => finished([3, 9], [error, ...Array.from({ length: n }, () => ({ result: 'forceOut' as const, outs: [out(1)] }))]);
    expect(who([outs(2), outs(2)])).toEqual([]);
    expect(who([outs(2), outs(3)])).toEqual(['jules']);
    const semi = (score: [number, number]) => ({ ...s, results: [{ stage: 'semiFinal', competition: 'plate' as const, slot: 0, game: 0, teams: [US, 'the-crabs'] as [string, string], score }] });
    expect(who([], semi([5, 4]))).toEqual(['rachel']);
    expect(who([], semi([4, 5]))).toEqual([]);
  });
  it('is one at a time, once each', () => {
    const book = newBook(US);
    earn(book, [finished([9, 3])], newSeason(1));
    expect(nextArrival(book)?.id).toBe('andy');
    earn(book, [finished([9, 3])], newSeason(1));
    expect(nextArrival(book)?.id).toBe('kate');
    expect(nextArrival(book)).toBeNull();
    expect(metBy(book).map((l) => l.id)).toEqual(['andy', 'kate']);
  });
  it('can be hurried along by the code, and only the whole code', () => {
    const { tap } = secretCode(US)!;
    const { input } = squad.legendRules.secretCode;
    expect(tap('home')).toEqual({ right: false, who: null });
    expect(input.slice(0, -1).map(tap)).toEqual(Array(7).fill({ right: true, who: null }));
    expect(tap(input.at(-1)!)).toEqual({ right: true, who: 'rachel' });
    expect(input.slice(0, 4).map((b) => tap(b).who)).toEqual([null, null, null, null]);
    // A wrong one starts it again, unless it is the first base
    expect(tap('3B').right).toBe(false);
    expect([tap('1B').right, tap('1B').right, tap('2B').right]).toEqual([true, true, true]);
    const book = newBook(US);
    book.earned.push('rachel');
    welcome(book, 'rachel');
    welcome(book, 'rachel');
    expect(book).toEqual({ team: US, earned: [], met: ['rachel'] });
  });
  it('is only for teams who have legends', () => {
    expect(legendsOf('the-crabs')).toEqual([]);
    expect(guestsAllowed('the-crabs', 'league')).toBe(false);
    expect(secretCode('the-crabs')).toBeNull();
    const book = newBook('the-crabs');
    earn(book, [finished([9, 3])], newSeason(1, 1, 'the-crabs'));
    expect(nextArrival(book)).toBeNull();
  });
});

describe('a guest spot', () => {
  it('is for friendlies and the league, one at a time', () => {
    expect(['friendly', 'league', 'cup', 'plate', 'rival'].map((k) => guestsAllowed(US, k))).toEqual([true, true, false, false, false]);
    const team = ourSquad(US);
    const usual = structuredClone(team);
    invite(team, find('andy'));
    invite(team, find('kate'));
    expect(team.bench.filter((id) => ['andy', 'kate'].includes(id))).toEqual(['kate']);
    invite(team, null);
    expect(team).toEqual(usual);
  });
  it('leaves a full side behind, however much was changed', () => {
    const team = ourSquad(US);
    invite(team, find('rachel'));
    substitute(team, 'rachel', team.batting[3]);
    swapFielding(team, 'rachel', team.batting[7]);
    invite(team, null);
    expect(new Set(team.batting).size).toBe(10);
    expect(new Set(Object.values(team.fielding))).toEqual(new Set(team.batting));
    expect([...team.batting, ...team.bench].sort()).toEqual(Object.keys(ourSquad(US).players).sort());
  });
  it('puts every one of their traits to use', () => {
    for (const l of legendsOf(US).filter((x) => x.id !== 'rachel')) {
      let used = 0;
      for (let seed = 0; seed < 60; seed++) {
        const team = ourSquad(US);
        invite(team, l);
        const off = l.positions.length ? team.fielding[l.positions[0]] : team.fielding.SS;
        team.planned = [];
        substitute(team, l.id, off);
        const m = Match.create(team, opposition('dt-underdogs'), seed, { user: 0, events: false }).simulate();
        if ([...m.state.log.flatMap((e) => e.traits ?? []), ...m.state.asides.map((a) => a.who)].includes(l.id)) used++;
      }
      expect(used, l.name).toBeGreaterThan(2);
    }
  });
  it('Andy opens the crisps once, after an innings', () => {
    const team = ourSquad(US);
    invite(team, find('andy'));
    substitute(team, 'andy', team.batting[0]);
    team.planned = [];
    const m = Match.create(team, opposition('dt-underdogs'), 4, { user: 0, events: false });
    expect(m.state.asides.filter((a) => a.who === 'andy')).toEqual([]);
    m.simulate();
    expect(m.state.asides.filter((a) => a.who === 'andy')).toHaveLength(1);
  });
});

describe('taking back a play', () => {
  const withRachel = (seed: number) => {
    const team = ourSquad(US);
    invite(team, find('rachel'));
    substitute(team, 'rachel', team.batting[0]);
    return Match.create(team, opposition('dt-underdogs'), seed, { user: 0, events: false });
  };
  it('puts everything back, once a match, and it does not go the same way every time', () => {
    let changed = 0;
    for (let seed = 0; seed < 30; seed++) {
      const m = withRachel(seed);
      for (let i = 0; i < 4 && m.state.phase === 'atBat'; i++) m.simulateAtBat();
      if (m.state.phase !== 'atBat') continue;
      const before = m.snapshot();
      const first = m.simulateAtBat();
      expect(m.rewinder).toBe('rachel');
      m.rewind(before);
      expect({ ...m.snapshot(), rng: 0, asides: [] }).toEqual({ ...before, rng: 0, asides: [] });
      expect(m.newAsides).toEqual(['rachel']);
      expect(m.rewinder).toBeNull();
      expect(() => m.rewind(before)).toThrow();
      const again = m.simulateAtBat();
      if (JSON.stringify(first) !== JSON.stringify(again)) changed++;
      m.simulate();
    }
    expect(changed).toBeGreaterThan(8);
  });
  it('is not for anyone else, or from the bench', () => {
    expect(start().rewinder).toBeNull();
    const team = ourSquad(US);
    invite(team, find('rachel'));
    expect(Match.create(team, opposition('dt-underdogs'), 1, { user: 0 }).rewinder).toBeNull();
  });
});

it('legends pass on tips once they are back', () => {
  const team = ourSquad(US);
  const from = (legends: ReturnType<typeof legendsOf>) => new Set(Array.from({ length: 200 }, (_, seed) => mentoring(team, [], seed, legends)!.mentor.id));
  expect(from([]).has('rachel')).toBe(false);
  expect(from(legendsOf(US)).size).toBe(10);
});

describe('the Old Faces match', () => {
  const all = legendsOf(US).map((l) => l.id);
  const book = (met: string[]) => ({ ...newBook(US), met });
  const level = { batting: 0, fielding: 0 };
  it('waits until enough of them are back, and is only for a team that has some', () => {
    expect(oldFaces(ourSquad(US), book(all.slice(0, 2)))).toBeNull();
    expect(oldFaces(ourSquad(US), book(all.slice(0, 3)))).not.toBeNull();
    expect(oldFaces(ourSquad('the-crabs'), { ...newBook('the-crabs'), met: all })).toBeNull();
  });
  it('is six legends and the veterans in the data, once everyone is back', () => {
    const faces = oldFaces(ourSquad(US), book(all))!;
    const veterans = squad.players.filter((p) => p.veteran).map((p) => p.id);
    expect(faces.side.map((x) => x.player.id).sort()).toEqual([...all, ...veterans].sort());
    expect([faces.venue, faces.stage]).toEqual(['regents-park', 'preseason']);
  });
  it('gives both sides ten different people, each where they can play', () => {
    for (let n = 3; n <= 6; n++) {
      const faces = oldFaces(ourSquad(US), book(all.slice(0, n)))!;
      const them = oldFacesSheet(faces, level, n);
      const us = whoIsHere(ourSquad(US), faces.side.map((x) => x.player.id));
      expect(new Set(them.batting).size).toBe(10);
      expect(new Set(us.batting).size).toBe(10);
      expect(us.batting.filter((id) => them.players[id])).toEqual([]);
      expect(Object.values(them.fielding).sort()).toEqual([...them.batting].sort());
      if (them.players.helen) expect(positionOf(them, 'helen')).toBe('2B');
      if (them.players.jules) expect(positionOf(them, 'jules')).toBe('1B');
      // Someone who can pitch steps in when both usual pitchers are on the other side.
      const spares = [...us.batting, ...us.bench].map((id) => us.players[id].skills.pitching);
      expect(us.players[us.fielding.P].skills.pitching).toBeGreaterThanOrEqual([...spares].sort((a, b) => b - a)[4]);
    }
  });
  it('can be played to the end, and is a fair match', () => {
    const faces = oldFaces(ourSquad(US), book(all))!;
    const us = whoIsHere(ourSquad(US), faces.side.map((x) => x.player.id));
    let won = 0;
    const runs = [0, 0];
    for (let seed = 1; seed <= 60; seed++) {
      const batFirst = seed % 2 === 0;
      const m = createOldFacesMatch(faces, seed, { us: structuredClone(us), difficulty: 'league', batFirst });
      m.simulate();
      const user = m.state.user!;
      runs[0] += m.score[user];
      runs[1] += m.score[1 - user];
      won += +(m.score[user] > m.score[1 - user]);
      expect(m.state.venue).toBe('regents-park');
    }
    console.log(`old faces: won ${won} of 60, ${runs.map((r) => (r / 60).toFixed(1))}`);
    expect(won).toBeGreaterThan(12);
    expect(won).toBeLessThan(48);
  });
});
