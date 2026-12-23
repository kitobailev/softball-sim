import { describe, expect, it } from 'vitest';
import version4 from './saves/version4.json';
import version5 from './saves/version5.json';
import version6 from './saves/version6.json';
import version7 from './saves/version7.json';
import { matchFacts } from '../src/sim/facts';
import { Match, type MatchState } from '../src/sim/match';
import { isOver, nextWeek, ourFixture, record, scoreFor, simulateFixture, toPlay, type SeasonState } from '../src/sim/season';
import { read, VERSION } from '../src/state/save';

/** Seasons really saved by each earlier version of the game. Add one whenever the format changes, and never edit an old one. */
const SAVES: Record<string, Record<string, unknown>> = { version4, version5, version6, version7 };
describe.each(Object.entries(SAVES))('a season saved by %s', (_, saved) => {
  const load = <T,>(key: string) => {
    const lost: string[] = [];
    const data = read<T>(key.replace('softball.', ''), { getItem: (k) => JSON.stringify(saved[k.replace('softball.', '')]), setItem: (k) => void lost.push(k) });
    expect(lost).toEqual([]);
    return data!;
  };
  it('was saved before now', () => expect((saved.season as { version: number }).version).toBeLessThan(VERSION));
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
