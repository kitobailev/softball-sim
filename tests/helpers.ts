import { AtBat, type BatterAction } from '../src/sim/atBat';
import { chooseAction } from '../src/sim/computer';
import { POSITIONS, type Player, type Skills } from '../src/sim/config';
import { LivePlay, type BatterResult, type Fielders } from '../src/sim/play';
import { createRng } from '../src/sim/rng';

export const average: Skills = { power: 5, contact: 5, discipline: 5, speed: 5, catching: 5, throwing: 5, pitching: 5 };
export const player = (id: string, change: Partial<Skills> = {}): Player => ({ id, name: id, skills: { ...average, ...change } });
export const nine = (change: Partial<Skills> = {}) => Object.fromEntries(POSITIONS.map((p) => [p, player(`f-${p}`, change)])) as Fielders;

/** Many at bats with the bases empty, to measure what a skill is worth. */
export function simulate(change: Partial<Skills>, pitching: number, n = 4000, bunting = false) {
  const batter = player('batter', change);
  const fielders = nine();
  const tally: Partial<Record<BatterResult | 'walk' | 'strikeout', number>> = {};
  let carry = 0, inPlay = 0, swings = 0, misses = 0, bad = 0, chased = 0;
  for (let i = 0; i < n; i++) {
    const rng = createRng(i * 7919);
    const ab = new AtBat(batter.skills, pitching, rng);
    let result: BatterResult | 'walk' | 'strikeout' | null = null;
    while (!result) {
      const p = ab.nextPitch();
      let action: BatterAction = chooseAction(p, batter.skills, rng);
      if (bunting && action.type === 'swing') action = { type: 'bunt', aim: action.aim };
      const out = ab.respond(action);
      if (!p.strike) bad++;
      if (action.type !== 'leave') {
        swings++;
        if (!p.strike) chased++;
        if (out.call === 'swingingStrike') misses++;
      }
      if (out.result === 'inPlay') {
        inPlay++;
        carry += out.path!.carry;
        result = new LivePlay({ ball: out.ball!, batter, on: [null, null, null], outs: 0, fielders, rng }).finish().batter;
      } else result = out.result;
    }
    tally[result] = (tally[result] ?? 0) + 1;
  }
  const share = (...r: (keyof typeof tally)[]) => r.reduce((s, k) => s + (tally[k] ?? 0), 0) / n;
  return {
    tally,
    hits: share('single', 'double', 'triple', 'homeRun', 'error'),
    onBase: share('walk', 'single', 'double', 'triple', 'homeRun', 'error'),
    missRate: misses / swings,
    chaseRate: chased / Math.max(1, bad),
    carry: carry / Math.max(1, inPlay),
  };
}
