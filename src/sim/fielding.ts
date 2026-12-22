import { bySkill, ground, tuning, type Skills } from './config';
import type { BattedBall } from './contact';
import { GRAVITY } from './pitch';
import type { Rng } from './rng';

export type Position = keyof typeof tuning.fielding.positions;
export type Hit = 'single' | 'double' | 'triple' | 'homeRun';
export interface Point {
  x: number;
  y: number;
  z: number;
}
export interface Path {
  hang: number;
  carry: number;
  /** Time and distance at which the ball stops. */
  stopTime: number;
  total: number;
  at(t: number): Point;
}
export interface Play {
  result: Hit | 'caught' | 'forceOut';
  fielder: Position;
  path: Path;
  /** When and where the ball was fielded. */
  time: number;
  spot: Point;
}

/** Fair if it is between the two foul lines. The lines themselves are fair. */
export function isFair(x: number, y: number): boolean {
  return y >= 0 && Math.abs(x) <= y + 1e-9;
}
export function isFairBall(ball: BattedBall): boolean {
  const a = (ball.spray * Math.PI) / 180;
  return isFair(Math.sin(a), Math.cos(a));
}

export function ballPath(ball: BattedBall): Path {
  const up = (ball.launch * Math.PI) / 180;
  const side = (ball.spray * Math.PI) / 180;
  const vh = ball.speed * Math.cos(up);
  const vz = ball.speed * Math.sin(up);
  const hang = (vz + Math.sqrt(vz * vz + 2 * GRAVITY * ball.height)) / GRAVITY;
  const carry = vh * hang;
  // Steeper landings lose more pace. Harder ground keeps the ball running.
  const steep = Math.atan2(Math.abs(vz - GRAVITY * hang), Math.max(vh, 1));
  const roll = Math.max(0, vh) * (1 - 0.7 * Math.sin(steep));
  const drag = tuning.fielding.groundDrag / ground.groundBallSpeed;
  const rollTime = roll / drag;
  const total = carry + (roll * rollTime) / 2;
  return {
    hang,
    carry,
    stopTime: hang + rollTime,
    total,
    at(t) {
      let d: number;
      let z: number;
      if (t < hang) {
        d = vh * t;
        z = ball.height + vz * t - (GRAVITY * t * t) / 2;
      } else {
        const r = Math.min(t - hang, rollTime);
        d = carry + roll * r - (drag * r * r) / 2;
        z = 0;
      }
      return { x: d * Math.sin(side), y: d * Math.cos(side), z: Math.max(0, z) };
    },
  };
}

const base = tuning.running.basePath / Math.SQRT2;
export const BASES: [number, number][] = [
  [base, base],
  [0, base * 2],
  [-base, base],
  [0, 0],
];
const HITS: Hit[] = ['single', 'double', 'triple', 'homeRun'];

/** Fielders start in fixed spots. The first to reach the ball plays it. */
export function fieldBall(ball: BattedBall, skills: Skills, rng: Rng): Play {
  const f = tuning.fielding;
  const path = ballPath(ball);
  const spots = Object.entries(f.positions) as [Position, number[]][];
  let fielder: Position = 'P';
  let time = 0;
  for (let t = 0.2, found = false; !found && t < 30; t += 0.03) {
    const p = path.at(t);
    if (p.z > f.reachHeight) continue;
    const range = f.reach + f.speed * Math.max(0, t - f.reaction);
    let best = Infinity;
    for (const [pos, [x, y]] of spots) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d <= range && d < best) {
        best = d;
        fielder = pos;
        time = t;
        found = true;
      }
    }
  }
  const spot = path.at(time);
  const clean = rng.next() < f.catchChance;
  if (time < path.hang && clean) return { result: 'caught', fielder, path, time, spot };

  const ready = time + f.pickup + (clean ? 0 : f.fumbleDelay);
  const pace = bySkill(tuning.running.skill.speed, skills.speed);
  let reached = 0;
  for (let n = 1; n <= 4; n++) {
    const [bx, by] = BASES[n - 1];
    const throwTime = Math.hypot(bx - spot.x, by - spot.y) / f.throwSpeed;
    const runTime = tuning.running.startDelay + (n * tuning.running.basePath) / pace;
    // Ties go to the runner. Later bases need a little more certainty.
    if (runTime > ready + throwTime - (n > 1 ? 0.4 : 0)) break;
    reached = n;
  }
  return { result: reached === 0 ? 'forceOut' : HITS[reached - 1], fielder, path, time, spot };
}

/** Where the batter has run to, t seconds after contact. */
export function runnerPosition(t: number, play: Play, skills: Skills): { x: number; y: number } {
  const bases = Math.max(1, HITS.indexOf(play.result as Hit) + 1);
  const pace = bySkill(tuning.running.skill.speed, skills.speed);
  const run = Math.min(bases, (Math.max(0, t - tuning.running.startDelay) * pace) / tuning.running.basePath);
  const leg = Math.min(bases - 1, Math.floor(run));
  const [ax, ay] = leg === 0 ? [0, 0] : BASES[leg - 1];
  const [bx, by] = BASES[leg];
  const share = run - leg;
  return { x: ax + (bx - ax) * share, y: ay + (by - ay) * share };
}
