import { describe, expect, it } from 'vitest';
import version4 from './saves/version4.json';
import version5 from './saves/version5.json';
import version6 from './saves/version6.json';
import version7 from './saves/version7.json';
import version8 from './saves/version8.json';
import version9 from './saves/version9.json';
import version10 from './saves/version10.json';
import version12 from './saves/version12.json';
import version13 from './saves/version13.json';
import { matchFacts, mostUseful, ourSide } from '../src/sim/facts';
import { Match, type MatchState } from '../src/sim/match';
import { isOver, newSeason, nextWeek, pastOf, ourFixture, record, scoreFor, simulateFixture, toPlay, type SeasonState } from '../src/sim/season';
import { read, VERSION } from '../src/state/save';

/** Seasons really saved by each earlier version of the game. Add one whenever the format changes, and never edit an old one. */
const SAVES: Record<string, Record<string, unknown>> = { version4, version5, version6, version7, version8, version9, version10, version12, version13 };
describe.each(Object.entries(SAVES))('a season saved by %s', (_, saved) => {
  const load = <T,>(key: string) => {
    const lost: string[] = [];
    const data = read<T>(key.replace('softball.', ''), { getItem: (k) => JSON.stringify(saved[k.replace('softball.', '')]), setItem: (k) => void lost.push(k) });
    expect(lost).toEqual([]);
    return data!;
  };
  it('was saved before now', () => expect((saved.season as { version: number }).version).toBeLessThan(VERSION));
  it('keeps the leagues it has, and draws the next season from pots', () => {
    const s = load<SeasonState>('season');
    const was = (saved.season as unknown as { data: SeasonState }).data;
    expect(s.leagues.map((l) => [...l].sort())).toEqual(was.leagues.map((l) => [...l].sort()));
    // Pots came in with version 9.
    if ((saved.season as { version: number }).version < 9) expect(s.pots).toBeNull();
    // Nobody we have already played comes round again.
    const met = s.results.filter((r) => r.competition === 'league' && r.teams.includes(s.us)).map((r) => r.teams.find((t) => t !== s.us));
    const now = ourFixture(s)!;
    expect(met).not.toContain(now.teams.find((t) => t !== s.us));
    while (!isOver(s)) {
      for (const f of toPlay(s)) record(s, f, f.teams[0] < f.teams[1] ? [9, 4] : [4, 9]);
      nextWeek(s);
    }
    expect(newSeason(1, s.number + 1, s.us, pastOf(s)).pots).toHaveLength(6);
  });
  it('still has its reports', () => {
    const album = load<{ match: MatchState; fixture: Parameters<typeof matchFacts>[1] }[]>('season.album');
    expect(album.length).toBeGreaterThan(0);
    for (const { match, fixture } of album) expect(matchFacts(match, fixture).innings.length).toBeGreaterThan(3);
  });
  it('carries on from the middle of a match to the end of the season', () => {
    const s = load<SeasonState>('season');
    const played = s.results.length;
    const m = new Match(load<MatchState>('season.match'));
    const before = m.state.log.length;
    m.simulate();
    expect(m.state.log.length).toBeGreaterThan(before);
    const ours = ourFixture(s)!;
    record(s, ours, scoreFor(ours, m));
    while (!isOver(s)) {
      for (const f of toPlay(s)) if (f.teams.includes('basemakers')) simulateFixture(s, f); else record(s, f, f.teams[0] < f.teams[1] ? [9, 4] : [4, 9]);
      nextWeek(s);
    }
    expect(s.results.length).toBeGreaterThan(played);
    expect(Number.isInteger(s.vibes)).toBe(true);
  });
});

it('a match begun when runners could be tagged carries on by the new rules', () => {
  const was = version12['season.match'].data;
  expect(JSON.stringify(was.log)).toContain('tagged');
  const now = read<MatchState>('season.match', { getItem: () => JSON.stringify(version12['season.match']), setItem: () => {} })!;
  expect(JSON.stringify(now.log)).not.toContain('tagged');
  expect(now.log.map((e) => [e.batter, e.runs, e.outs.length])).toEqual(was.log.map((e) => [e.batter, e.runs, e.outs.length]));
  const album = read<{ match: MatchState }[]>('season.album', { getItem: () => JSON.stringify(version12['season.album']), setItem: () => {} })!;
  expect(album).toHaveLength(2);
  expect(JSON.stringify(album)).not.toContain('tagged');
  const m = new Match(now);
  const on = m.state.bases.filter(Boolean).length;
  expect(on).toBeGreaterThan(0);
  expect(m.simulate().state.phase).toBe('over');
});

describe('MVPs already given', () => {
  it('stay with whoever had them', () => {
    const before = (saved: { 'season.album': { data: unknown } }) => (saved['season.album'].data as { match: MatchState }[]).map(({ match }) => mostUseful(match, ourSide(match))[0]);
    expect(before(version8)).toEqual(['gavin', 'keith']);
    expect(before(version9)).toEqual(['aarnav', 'tom', 'keith', 'aarnav']);
  });
  it('are chosen the new way for a match still being played', () => {
    expect(read<MatchState>('season.match', { getItem: () => JSON.stringify(version9['season.match']), setItem: () => {} })!.judging).toBe('byPosition');
  });
});

it('an evening already under way can still have a turn at the karaoke', () => {
  const s = read<SeasonState>('season', { getItem: () => JSON.stringify(version13.season), setItem: () => {} })!;
  expect(s.evening).toEqual({ ...version13.season.data.evening, karaoke: null });
});
