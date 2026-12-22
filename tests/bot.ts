import { AtBat, type AtBatResult, type BatterAction } from '../src/sim/atBat';
import type { Skills } from '../src/sim/config';
import { ballFlagTime } from '../src/sim/pitch';
import { createRng } from '../src/sim/rng';

export const average: Skills = { power: 5, contact: 5, discipline: 5, speed: 5, catching: 5, throwing: 5, pitching: 5 };

/** A stand-in for a casual player: roughly on time, roughly on target. */
export function simulate(change: Partial<Skills>, pitching: number, n = 4000, bunting = false) {
  const skills = { ...average, ...change };
  const human = createRng(99);
  const tally: Partial<Record<AtBatResult, number>> = {};
  let distance = 0;
  let inPlay = 0;
  let swings = 0;
  let misses = 0;
  let bad = 0;
  let chased = 0;
  for (let i = 0; i < n; i++) {
    const ab = new AtBat(skills, pitching, i);
    while (!ab.result) {
      const p = ab.nextPitch();
      const warned = !p.strike && p.duration - ballFlagTime(p, skills.discipline) > 0.55 + human.gauss(0.12);
      // The later the pitch can be read, the worse the aim.
      const wobble = 0.2 + 0.7 * (p.readAt / p.duration);
      const aim = { x: p.x + human.gauss(wobble), h: p.h + human.gauss(wobble) };
      const action: BatterAction = warned
        ? { type: 'leave' }
        : bunting
          ? { type: 'bunt', aim }
          : { type: 'swing', tapTime: p.duration - 0.05 + human.gauss(0.11), aim };
      const out = ab.respond(action);
      if (!p.strike) bad++;
      if (!warned) {
        swings++;
        if (!p.strike) chased++;
        if (out.call === 'swingingStrike') misses++;
      }
      if (out.play) {
        inPlay++;
        distance += out.path!.carry;
      }
    }
    tally[ab.result] = (tally[ab.result] ?? 0) + 1;
  }
  const share = (...r: AtBatResult[]) => r.reduce((s, k) => s + (tally[k] ?? 0), 0) / n;
  return {
    tally,
    hits: share('single', 'double', 'triple', 'homeRun'),
    onBase: share('walk', 'single', 'double', 'triple', 'homeRun'),
    strikeouts: share('strikeout'),
    walks: share('walk'),
    missRate: misses / swings,
    chaseRate: chased / Math.max(1, bad),
    carry: distance / Math.max(1, inPlay),
  };
}
