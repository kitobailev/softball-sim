import { describe, expect, it } from 'vitest';
import squad from '../data/basemakers.json';
import { earn, guestsAllowed, invite, legendsOf, metBy, newBook, nextArrival, reasonFor, REASONS, secretCode, welcome } from '../src/sim/legends';
import { Match, type LogEntry, type MatchState } from '../src/sim/match';
import { mentoring } from '../src/sim/pub';
import { newSeason, type SeasonState } from '../src/sim/season';
import { opposition, ourSquad, swapFielding, substitute } from '../src/sim/team';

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
    const tap = secretCode(US);
    const { input } = squad.legendRules.secretCode;
    expect(['home', ...input.slice(0, -1)].map(tap)).toEqual(Array(8).fill(null));
    expect(tap(input.at(-1)!)).toBe('rachel');
    expect(input.slice(0, 4).map(tap)).toEqual([null, null, null, null]);
    const book = newBook(US);
    book.earned.push('rachel');
    welcome(book, 'rachel');
    welcome(book, 'rachel');
    expect(book).toEqual({ team: US, earned: [], met: ['rachel'] });
  });
  it('is only for teams who have legends', () => {
    expect(legendsOf('the-crabs')).toEqual([]);
    expect(guestsAllowed('the-crabs', 'league')).toBe(false);
    const tap = secretCode('the-crabs');
    expect(squad.legendRules.secretCode.input.map(tap)).toEqual(Array(8).fill(null));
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
