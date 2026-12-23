import { expect, it } from 'vitest';
import { Match } from '../src/sim/match';
import { opposition, ourSquad } from '../src/sim/team';

/** Plays whole matches and checks nothing impossible happens. Split over several files so they run side by side. */
export function checkMatches(from: number, matches = 300) {
  let runs = 0;
  let draws = 0;
  it(`plays matches ${from} to ${from + matches - 1} without anything impossible`, () => {
    for (let seed = from; seed < from + matches; seed++) {
      const m = Match.create(ourSquad('basemakers'), opposition('dt-underdogs'), seed);
      while (m.state.phase !== 'over') {
        if (m.state.phase === 'break') m.startNextHalf();
        const { half, inning, outs } = m.state;
        const on = m.state.bases.filter(Boolean).length;
        const e = m.simulateAtBat();
        const s = m.state;
        // Everyone who was on base, plus the batter, is now on base, home or out.
        const ended = s.half !== half || s.inning !== inning || s.phase !== 'atBat';
        const accounted = s.bases.filter(Boolean).length + e.runs.length + (s.outs - outs);
        if (!ended && accounted !== on + 1) throw new Error(`Seed ${seed}: lost a runner. ${JSON.stringify(e)}`);
        const people = [...s.bases.filter(Boolean), ...e.runs];
        if (new Set(people).size !== people.length) throw new Error(`Seed ${seed}: someone is in two places`);
        if (s.outs > 3) throw new Error(`Seed ${seed}: too many outs`);
      }
      runs += m.score[0] + m.score[1];
      if (m.winner === null) draws++;
    }
  }, 60_000);
  it('averages about 14.5 runs a team', () => {
    expect(runs / matches / 2).toBeGreaterThan(12.5);
    expect(runs / matches / 2).toBeLessThan(16.5);
  });
  it('rarely ends level', () => expect(draws / matches).toBeLessThan(0.12));
}
