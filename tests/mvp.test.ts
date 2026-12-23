import { describe, expect, it } from 'vitest';
import { matchTuning } from '../src/sim/config';
import { mvpOf } from '../src/sim/facts';
import { Match, type LogEntry, type MatchState } from '../src/sim/match';
import { opposition, ourSquad } from '../src/sim/team';

const US = 'basemakers';
const start = () => Match.create(ourSquad(US), opposition('dt-underdogs'), 1, { user: 0, events: false }).snapshot();
const outs = (n: number) => Array.from({ length: n }, () => ({ runner: 'x', base: 1 })) as unknown as LogEntry['outs'];
/** A match in which only these things happened. */
const after = (...log: Partial<LogEntry>[]): MatchState => {
  const s = start();
  s.log = log.map((e) => ({ inning: 1, half: 1, batter: s.teams[1].batting[0], pitcher: s.teams[0].fielding.P, result: 'forceOut', runs: [], outs: [], ...e }) as LogEntry);
  return s;
};
const { fielding } = start().teams[0];
const bats = (batter: string, result: LogEntry['result'], runs: string[] = []) => ({ half: 0 as const, batter, result, runs });
const strikeout = { result: 'strikeout' as const };
const catches = (fielder: string) => ({ result: 'caught' as const, fielder, outs: outs(1) });

describe('the MVP', () => {
  it('can be won at the plate, in the field or by pitching', () => {
    const { P, SS, LF } = fielding;
    const single = bats(LF, 'single');
    expect(mvpOf(after(bats(LF, 'homeRun', [LF]), ...Array(3).fill(strikeout)), 0)).toBe(LF);
    expect(mvpOf(after(single, ...Array(4).fill(catches(SS))), 0)).toBe(SS);
    expect(mvpOf(after(single, ...Array(8).fill(strikeout)), 0)).toBe(P);
  });
  it('is not given for what anyone would do in that position', () => {
    const { P, LF } = fielding;
    expect(mvpOf(after(bats(LF, 'single'), ...Array(3).fill(strikeout)), 0)).toBe(LF);
    expect(mvpOf(after(bats(P, 'single'), catches(LF)), 0)).toBe(LF);
  });
  it('goes round the team, and to the pitcher under a fifth or so of the time', () => {
    const won: Record<string, number> = {};
    const n = 400;
    for (let i = 0; i < n; i++) {
      const us = ourSquad(US);
      const them = opposition(matchTuning.opponents[i % matchTuning.opponents.length]);
      const id = mvpOf(Match.create(i % 2 ? them : us, i % 2 ? us : them, i * 7919 + 3, { user: (i % 2) as 0 | 1 }).simulate().state, (i % 2) as 0 | 1)!;
      won[id] = (won[id] ?? 0) + 1;
    }
    const shares = Object.values(won).map((x) => x / n);
    expect((won[fielding.P] ?? 0) / n).toBeGreaterThan(0.1);
    expect((won[fielding.P] ?? 0) / n).toBeLessThan(0.23);
    expect(Math.max(...shares)).toBeLessThan(0.27);
    expect(shares.filter((x) => x > 0.03).length).toBeGreaterThanOrEqual(7);
  });
});
