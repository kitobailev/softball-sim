import { ballPath, type Path } from './ballPath';
import { alignment, bySkill, matchTuning, POSITIONS, type Alignment, type Ground, type Player, type Position } from './config';
import type { BattedBall } from './contact';
import type { Rng } from './rng';

/**
 * A ball in play, from contact until everyone stops. It is stepped forward in small slices of time,
 * so the same code runs a match on screen, with a person tapping, and a simulated one.
 *
 * Bases are numbered 0 (the batter at home), 1, 2, 3 and 4 (home again).
 */
const run = matchTuning.running;
const field = matchTuning.fielding;
export const STEP = 1 / 30;

const half = run.basePath / Math.SQRT2;
const BASE_SPOTS: [number, number][] = [[0, 0], [half, half], [0, half * 2], [-half, half], [0, 0]];
export const baseSpot = (base: number) => BASE_SPOTS[base];
const distance = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

export type Fielders = Record<Position, Player>;
export type BatterResult =
  | 'single'
  | 'double'
  | 'triple'
  | 'homeRun'
  | 'caught'
  | 'forceOut'
  | 'fieldersChoice'
  | 'error'
  | 'tagged';
export interface Out {
  player: string;
  base: number;
  how: 'caught' | 'forceOut' | 'tagged';
}
export interface PlaySummary {
  batter: BatterResult;
  outs: Out[];
  /** Players who scored, in order. */
  runs: string[];
  /** Who is left on first, second and third. */
  bases: (string | null)[];
  fielder: string;
  carry: number;
}
export interface Runner {
  player: Player;
  start: number;
  /** Position along the base path: 1.5 is halfway from first to second. */
  at: number;
  target: number;
  touched: number;
  out: boolean;
  home: boolean;
  /** Left early on a catch, so has to go back. */
  returning: boolean;
}
type Ball =
  | { mode: 'hit' }
  | { mode: 'held'; by: Position; readyAt: number; since: number; base: number }
  | { mode: 'moving'; by: Position; to: number; fromX: number; fromY: number; start: number; arrive: number; carried: boolean; wild: boolean };

export interface PlaySetup {
  ball: BattedBall;
  batter: Player;
  on: (Player | null)[];
  outs: number;
  fielders: Fielders;
  rng: Rng;
  positions?: Alignment;
  ground?: Ground;
  /** Which side, if any, a person is controlling. */
  control?: 'running' | 'fielding';
}
export type Risk = 'safe' | 'close' | 'risky';

export class LivePlay {
  t = 0;
  over = false;
  readonly path: Path;
  readonly runners: Runner[];
  readonly outs: Out[] = [];
  readonly spots = {} as Record<Position, { x: number; y: number }>;
  readonly homes: Alignment;
  /** Who gets to the ball first, and when. */
  readonly chaser: Position;
  readonly meetTime: number;
  readonly catchable: boolean;
  ball: Ball = { mode: 'hit' };
  caught = false;
  dropped = false;

  private readonly reaction: number;
  private readonly boost: number;
  private readonly pickup: number;
  private readonly covers = {} as Record<number, Position>;
  private readonly runs: { player: string; t: number }[] = [];
  private settledFor = 0;
  private catchTap: number | null = null;
  private queuedThrow: number | null = null;
  private released = false;
  private runsVoid = false;

  constructor(private readonly setup: PlaySetup) {
    this.path = ballPath(setup.ball, setup.ground);
    // Infielders see the batter square up and charge in.
    this.reaction = setup.ball.bunted ? field.onBunt.reaction : field.reaction;
    this.boost = setup.ball.bunted ? field.onBunt.speedBoost : 1;
    this.homes = setup.positions ?? alignment();
    for (const pos of POSITIONS) this.spots[pos] = { x: this.homes[pos][0], y: this.homes[pos][1] };

    const met = this.findMeeting();
    this.chaser = met.pos;
    this.meetTime = met.t;
    const where = this.path.at(met.t);
    this.pickup = Math.hypot(where.x, where.y) < field.pickup.infieldDepth ? field.pickup.infield : field.pickup.outfield;
    this.catchable = met.t < this.path.hang;
    for (const base of [1, 2, 3, 4] as const) {
      const options = field.covers[`${base}`] as Position[];
      this.covers[base] = options.find((p) => p !== this.chaser)!;
    }
    const runner = (player: Player, start: number): Runner => ({
      player, start, at: start, target: start === 0 ? 1 : start, touched: start, out: false, home: false, returning: false,
    });
    this.runners = [runner(setup.batter, 0)];
    setup.on.forEach((p, i) => p && this.runners.push(runner(p, i + 1)));
    // A ball on the ground straight away sends the forced runners at once.
    if (this.path.hang < 0.9 || this.meetTime > this.path.hang + 0.6) this.releaseRunners();
  }

  // Controls for a person

  tapCatch() {
    if (this.canCatch() && this.catchTap === null) this.catchTap = this.t;
  }
  canCatch() {
    return this.setup.control === 'fielding' && this.catchable && this.ball.mode === 'hit' && !this.dropped;
  }
  throwTo(base: number) {
    this.queuedThrow = base;
  }
  awaitingThrow() {
    return this.setup.control === 'fielding' && !this.over && this.ball.mode === 'held';
  }
  catchWindow() {
    return bySkill(field.skill.catchWindow, this.setup.fielders[this.chaser].skills.catching);
  }

  /** The base a runner could be sent to next, or null if they cannot go. */
  nextBase(r: Runner): number | null {
    if (this.over || r.out || r.home || r.returning || r.target >= 4) return null;
    return r.target + 1;
  }
  risk(r: Runner): Risk {
    const next = this.nextBase(r);
    const margin = next === null ? 0 : this.margin(r, next);
    return margin > run.risk.safe ? 'safe' : margin > run.risk.close ? 'close' : 'risky';
  }
  /** Sends a runner on. Anyone standing in the way is sent on too. */
  send(r: Runner) {
    const next = this.nextBase(r);
    if (next === null) return;
    const ahead = this.runners.find((o) => o !== r && !o.out && !o.home && o.target === next);
    if (ahead && next < 4) this.send(ahead);
    r.target = next;
  }

  // Simulation

  /** Moves on by dt seconds, in fixed slices so results never depend on frame rate. */
  advance(dt: number) {
    this.leftover += dt;
    while (this.leftover >= STEP && !this.over) {
      this.leftover -= STEP;
      this.step();
    }
  }
  private leftover = 0;

  finish(): PlaySummary {
    while (!this.over) this.step();
    return this.summary();
  }

  private step() {
    this.t += STEP;
    this.moveFielders();
    if (this.ball.mode === 'hit') this.tryToField();
    if (!this.released && !this.caught && (this.t >= this.path.hang || this.dropped)) this.releaseRunners();
    for (const r of this.runners) this.moveRunner(r);
    if (this.ball.mode === 'moving' && this.t >= this.ball.arrive) this.receive(this.ball);
    this.checkOuts();
    if (!this.over) this.decideRunning();
    if (this.ball.mode === 'held' && this.t >= this.ball.readyAt) this.decideThrow(this.ball);
    this.checkOver();
  }

  private findMeeting(): { pos: Position; t: number } {
    const fielders = POSITIONS.map((pos) => ({ pos, x: this.homes[pos][0], y: this.homes[pos][1], speed: this.fielderSpeed(pos) * this.boost }));
    for (let t = 0.2; t < 40; t += STEP) {
      const p = this.path.at(t);
      if (p.z > field.reachHeight) continue;
      let best: Position | null = null;
      let bestGap = Infinity;
      for (const { pos, x, y, speed } of fielders) {
        const gap = distance(p.x, p.y, x, y) - field.reach - speed * Math.max(0, t - this.reaction);
        if (gap <= 0 && gap < bestGap) {
          best = pos;
          bestGap = gap;
        }
      }
      if (best) return { pos: best, t };
    }
    throw new Error('Nobody reached the ball');
  }
  private fielderSpeed(pos: Position) {
    return bySkill(field.skill.speed, this.setup.fielders[pos].skills.speed);
  }

  private moveFielders() {
    const toward = (pos: Position, x: number, y: number, speed: number) => {
      const s = this.spots[pos];
      const d = distance(s.x, s.y, x, y);
      const go = Math.min(d, speed * STEP);
      if (d > 0.01) {
        s.x += ((x - s.x) * go) / d;
        s.y += ((y - s.y) * go) / d;
      }
    };
    if (this.ball.mode === 'hit' && !this.dropped) {
      const spot = this.path.at(this.meetTime);
      const [hx, hy] = this.homes[this.chaser];
      const share = Math.min(1, Math.max(0, (this.t - this.reaction * 0.5) / Math.max(0.1, this.meetTime - this.reaction * 0.5)));
      this.spots[this.chaser] = { x: hx + (spot.x - hx) * share, y: hy + (spot.y - hy) * share };
    }
    if (this.t < this.reaction) return;
    for (const base of [1, 2, 3, 4]) {
      const pos = this.covers[base];
      const holding = this.ball.mode === 'held' && this.ball.by === pos;
      const carrying = this.ball.mode === 'moving' && this.ball.carried && this.ball.by === pos;
      if (!holding && !carrying) toward(pos, ...baseSpot(base), this.fielderSpeed(pos));
    }
    if (this.ball.mode === 'moving' && this.ball.carried) toward(this.ball.by, ...baseSpot(this.ball.to), this.fielderSpeed(this.ball.by));
  }

  private tryToField() {
    const skill = this.setup.fielders[this.chaser].skills.catching;
    const spot = this.path.at(this.meetTime);
    const hold = (delay: number) => {
      this.spots[this.chaser] = { x: spot.x, y: spot.y };
      this.ball = { mode: 'held', by: this.chaser, readyAt: this.t + delay, since: this.t, base: 0 };
    };
    if (this.canCatch()) {
      const window = this.catchWindow();
      if (this.catchTap !== null && this.t >= this.meetTime) {
        if (Math.abs(this.catchTap - this.meetTime) <= window) this.makeCatch(hold);
        else this.drop(hold);
      } else if (this.t > this.meetTime + window) this.drop(hold);
      return;
    }
    if (this.t < this.meetTime) return;
    const clean = this.setup.rng.next() < bySkill(field.skill.cleanChance, skill);
    if (!clean) this.drop(hold);
    else if (this.catchable) this.makeCatch(hold);
    else hold(this.pickup);
  }
  private drop(hold: (delay: number) => void) {
    this.dropped = true;
    hold(this.pickup + field.fumbleDelay);
  }
  private makeCatch(hold: (delay: number) => void) {
    this.caught = true;
    hold(this.pickup);
    this.putOut(this.runners[0], 0, 'caught');
    for (const r of this.runners) {
      if (r.out || r.start === 0) continue;
      r.target = r.start;
      r.returning = r.at > r.start;
    }
  }

  private releaseRunners() {
    this.released = true;
    for (const r of this.runners) if (this.isForced(r)) r.target = Math.max(r.target, r.start + 1);
  }

  /** Forced while everyone behind, back to the batter, is still in. */
  isForced(r: Runner): boolean {
    if (r.out || r.home || r.touched > r.start || this.runners[0].out) return false;
    for (let base = 1; base < r.start; base++) {
      if (!this.runners.some((o) => o.start === base && !o.out)) return false;
    }
    return true;
  }

  private pace(r: Runner) {
    return bySkill(run.skill.speed, r.player.skills.speed) / run.basePath;
  }

  private moveRunner(r: Runner) {
    if (r.out || r.home || this.t < (r.start === 0 ? run.batterDelay : run.runnerDelay)) return;
    let goal = r.target;
    // While the ball is in the air, runners creep off the base but stay close enough to get back.
    if (!this.released && !this.caught && r.start > 0 && r.target === r.start) goal = r.start + (this.path.carry > run.leadCarry ? run.lead : 0);
    const move = this.pace(r) * STEP;
    r.at = r.at < goal ? Math.min(goal, r.at + move) : Math.max(goal, r.at - move);
    const reached = Math.floor(r.at + 1e-9);
    if (reached > r.touched) r.touched = reached;
    if (r.returning && r.at <= r.start) {
      r.returning = false;
      r.touched = r.start;
    }
    if (r.at >= 4) {
      r.home = true;
      this.runs.push({ player: r.player.id, t: this.t });
    }
  }

  private throwTime(pos: Position, fromX: number, fromY: number, base: number) {
    const [x, y] = baseSpot(base);
    const d = distance(fromX, fromY, x, y);
    const thrown = field.release + d / bySkill(field.skill.throwSpeed, this.setup.fielders[pos].skills.throwing);
    const cover = this.covers[base];
    const ready = cover === pos ? Infinity : distance(this.spots[cover].x, this.spots[cover].y, x, y) / this.fielderSpeed(cover);
    const onFoot = d / this.fielderSpeed(pos);
    const viaThrow = Math.max(thrown, ready);
    return { time: Math.min(viaThrow, onFoot), carried: onFoot <= viaThrow };
  }

  /** Best guess at how long until a fielder holds the ball at this base. */
  private ballTime(base: number): number {
    const b = this.ball;
    if (b.mode === 'moving') {
      const left = b.arrive - this.t;
      if (b.to === base) return left;
      const [x, y] = baseSpot(b.to);
      return left + field.release + this.throwTime(b.by, x, y, base).time;
    }
    if (b.mode === 'held') {
      if (b.base === base) return 0;
      const s = this.spots[b.by];
      return Math.max(0, b.readyAt - this.t) + this.throwTime(b.by, s.x, s.y, base).time;
    }
    const spot = this.path.at(this.meetTime);
    return Math.max(0, this.meetTime - this.t) + this.pickup + this.throwTime(this.chaser, spot.x, spot.y, base).time;
  }
  private margin(r: Runner, base: number) {
    return this.ballTime(base) - (base - r.at) / this.pace(r);
  }

  private decideRunning() {
    const needed = this.setup.control === 'running' ? run.autoMargin.player : run.autoMargin.computer;
    const inAir = !this.released && !this.caught;
    // Lead runners decide first, which clears the way for those behind.
    for (const r of [...this.runners].sort((a, b) => b.at - a.at)) {
      const next = this.nextBase(r);
      if (next === null || (inAir && r.start > 0) || r.target - r.at > 0.15 || r.at > r.target) continue;
      if (next < 4 && this.runners.some((o) => o !== r && !o.out && !o.home && o.target === next)) continue;
      if (this.margin(r, next) > needed) r.target = next;
    }
  }

  private decideThrow(ball: Extract<Ball, { mode: 'held' }>) {
    if (this.setup.control === 'fielding') {
      if (this.queuedThrow !== null) {
        const base = this.queuedThrow;
        this.queuedThrow = null;
        if (base !== ball.base) this.moveBall(ball, base);
        return;
      }
      if (this.t - Math.max(ball.since, ball.readyAt) < field.holdLimit) return;
    }
    const s = this.spots[ball.by];
    let choice: { base: number; margin: number } | null = null;
    for (const r of this.runners) {
      if (r.out || r.home || r.at === r.target) continue;
      const base = r.target;
      const needsTag = !this.isForced(r) && !r.returning;
      const margin = Math.abs(base - r.at) / this.pace(r) - this.throwTime(ball.by, s.x, s.y, base).time - (needsTag ? field.tagMargin : 0);
      if (margin <= 0.03) continue;
      // A comfortable out nearer home beats a certain one further back.
      const better = !choice || (margin > 0.3 && (choice.margin <= 0.3 || base > choice.base)) || (choice.margin <= 0.3 && margin > choice.margin);
      if (better) choice = { base, margin };
    }
    if (choice) return this.moveBall(ball, choice.base);
    const lead = this.runners.filter((r) => !r.out && !r.home && r.at !== r.target).sort((a, b) => b.at - a.at)[0];
    if (lead && ball.base !== lead.target) this.moveBall(ball, lead.target);
  }
  private moveBall(ball: Extract<Ball, { mode: 'held' }>, to: number) {
    const s = this.spots[ball.by];
    const { time, carried } = this.throwTime(ball.by, s.x, s.y, to);
    const wild = !carried && this.setup.rng.next() < bySkill(field.skill.wildChance, this.setup.fielders[ball.by].skills.throwing);
    this.ball = { mode: 'moving', by: carried ? ball.by : this.covers[to], to, fromX: s.x, fromY: s.y, start: this.t, arrive: this.t + time, carried, wild };
  }
  private receive(b: Extract<Ball, { mode: 'moving' }>) {
    const [x, y] = baseSpot(b.to);
    this.spots[b.by] = { x, y };
    const delay = b.wild ? field.wildDelay : field.release;
    this.ball = { mode: 'held', by: b.by, readyAt: this.t + delay, since: this.t, base: b.wild ? 0 : b.to };
  }

  private checkOuts() {
    if (this.ball.mode !== 'held' || this.ball.base === 0) return;
    const base = this.ball.base;
    for (const r of [...this.runners].sort((a, b) => b.at - a.at)) {
      if (this.over || r.out || r.home || r.target !== base || r.at === r.target) continue;
      if (r.returning) this.putOut(r, base, 'forceOut');
      else if (this.isForced(r) && base === r.start + 1) this.putOut(r, base, 'forceOut');
      else {
        const back = Math.floor(r.at);
        const free = back >= 1 && !this.runners.some((o) => o !== r && !o.out && !o.home && o.target === back);
        if (base - r.at > 0.5 && free && r.at < base) r.target = back;
        else if (Math.abs(base - r.at) < 0.12) this.putOut(r, base, 'tagged');
      }
    }
  }
  private putOut(r: Runner, base: number, how: Out['how']) {
    r.out = true;
    this.outs.push({ player: r.player.id, base, how });
    if (this.setup.outs + this.outs.length >= 3) {
      // No run counts if the third out is a catch, a force, or the batter short of first.
      this.runsVoid = how !== 'tagged' || (r.start === 0 && r.touched === 0);
      this.over = true;
    }
  }

  private checkOver() {
    if (this.over) return;
    const settled = this.runners.every((r) => r.out || r.home || (r.at === r.target && !r.returning));
    this.settledFor = settled && this.ball.mode === 'held' ? this.settledFor + STEP : 0;
    const allDone = this.runners.every((r) => r.out || r.home);
    if ((allDone && this.ball.mode !== 'hit') || this.settledFor >= field.settle || this.t > 60) this.over = true;
  }

  // Results

  summary(): PlaySummary {
    const bases: (string | null)[] = [null, null, null];
    for (const r of this.runners) if (!r.out && !r.home) bases[Math.max(1, Math.round(r.target)) - 1] = r.player.id;
    return {
      batter: this.batterResult(),
      outs: this.outs,
      runs: this.runsVoid ? [] : this.runs.map((r) => r.player),
      bases,
      fielder: this.setup.fielders[this.chaser].id,
      carry: this.path.carry,
    };
  }
  private batterResult(): BatterResult {
    const b = this.runners[0];
    const out = this.outs.find((o) => o.player === b.player.id);
    if (out) return out.how;
    if (this.dropped) return 'error';
    if (this.outs.some((o) => o.how === 'forceOut')) return 'fieldersChoice';
    const reached = b.home ? 4 : b.target;
    return (['single', 'double', 'triple', 'homeRun'] as const)[Math.max(1, reached) - 1];
  }
}
