import { matchTuning, POSITIONS, type Position } from '../sim/config';
import type { LivePlay } from '../sim/play';

/** How people and the clock move on screen. It only ever smooths what the simulation decided, so results never depend on it. */

const { motion } = matchTuning.flow;

/** How fast a live play runs. It is only ever eased from one speed to another. */
export class Pace {
  constructor(public now: number) {}
  toward(target: number, dt: number) {
    const most = motion.easePerSecond * dt;
    this.now += Math.max(-most, Math.min(most, target - this.now));
    return this.now;
  }
}

/** A share of a run, from 0 to 1, that gets up to speed and slows down again instead of starting and stopping dead. */
export function easedRun(share: number, ends = motion.runEnds) {
  const s = Math.max(0, Math.min(1, share));
  const k = 2 * ends * (1 - ends);
  if (s < ends) return s ** 2 / k;
  if (s > 1 - ends) return 1 - (1 - s) ** 2 / k;
  return (s - ends / 2) / (1 - ends);
}

/** One person as drawn: where they are, how fast they are going and how far they have run. */
export class Mover {
  vx = 0;
  vy = 0;
  /** Feet covered, which is what turns the legs over. */
  run = 0;
  /** Radians, towards wherever they are pushing. */
  lean = 0;
  left = false;
  constructor(public x: number, public y: number) {}
  get speed() {
    return Math.hypot(this.vx, this.vy);
  }
  follow(x: number, y: number, dt: number) {
    if (dt <= 0) return;
    const k = 1 - Math.exp(-dt / motion.follow);
    const [dx, dy] = [(x - this.x) * k, (y - this.y) * k];
    this.x += dx;
    this.y += dy;
    this.run += Math.hypot(dx, dy);
    const push = (dx / dt - this.vx) / dt;
    [this.vx, this.vy] = [dx / dt, dy / dt];
    const lean = Math.max(-motion.mostLean, Math.min(motion.mostLean, push * motion.leanPerPush + this.vx * motion.leanPerSpeed));
    this.lean += (lean - this.lean) * (1 - Math.exp(-dt / 0.08));
    if (Math.abs(this.vx) > 2) this.left = this.vx < 0;
  }
}

/** Everyone in a live play, as drawn. */
export class Motion {
  readonly fielders = {} as Record<Position, Mover>;
  readonly runners: Mover[];
  constructor(private readonly play: LivePlay) {
    for (const pos of POSITIONS) this.fielders[pos] = new Mover(play.spots[pos].x, play.spots[pos].y);
    this.runners = play.between().runners.map((r) => new Mover(r.x, r.y));
  }
  advance(dt: number) {
    const { play } = this;
    const now = play.between();
    for (const pos of POSITIONS) {
      let { x, y } = now.spots[pos];
      if (pos === play.chaser && play.ball.mode === 'hit') {
        const [hx, hy] = play.homes[pos];
        const end = play.path.at(play.meetTime);
        const whole = Math.hypot(end.x - hx, end.y - hy);
        const share = whole ? easedRun(Math.hypot(x - hx, y - hy) / whole) : 1;
        [x, y] = [hx + (end.x - hx) * share, hy + (end.y - hy) * share];
      }
      this.fielders[pos].follow(x, y, dt);
    }
    now.runners.forEach((r, i) => this.runners[i].follow(r.x, r.y, dt));
  }
}
