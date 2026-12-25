import { ballPath, type Path } from './ballPath';
import { alignment, bySkill, matchTuning, POSITIONS, type Alignment, type Ground, type Player, type Position } from './config';
import type { BattedBall } from './contact';
import type { Rng } from './rng';
import { Fired, has, traitOf, traitTuning, VIBES } from './traits';

/**
 * A ball in play, from contact until everyone stops. It is stepped forward in small slices of time,
 * so the same code runs a match on screen, with a person tapping, and a simulated one.
 *
 * Bases are numbered 0 (the batter at home), 1, 2, 3 and 4 (home again).
 *
 * Running follows the league's rules, by number in data/rulebook.json. Forced runners go as soon as the ball is hit
 * (3.6.7). Anyone else has until the batter is done running to first (3.6.8). Nobody turns back (3.6.10) or goes again
 * after stopping (3.6.5), and a runner is out if the ball beats them to the next base (3.7.1). On a catch play is dead,
 * and everyone goes back to where they started (3.7.1).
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
  | 'runOut';
export interface Out {
  player: string;
  base: number;
  /** A force out had to run. Anyone else beaten to a base is run out. */
  how: 'caught' | 'forceOut' | 'runOut';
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
  /** Whose traits did something. */
  traits: string[];
  /** Caught in foul territory. */
  foul?: true;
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
  /** On the way back after a catch. Nobody can put them out. */
  returning: boolean;
  /** When they stopped at a base they had run to. */
  stoppedAt: number | null;
}
/** Why a runner cannot be sent on. */
export type Stay = 'stopped' | 'late' | 'blocked' | 'home';
type Ball =
  | { mode: 'hit' }
  | { mode: 'held'; by: Position; readyAt: number; since: number; base: number }
  | { mode: 'moving'; by: Position; from: Position; to: number; fromX: number; fromY: number; start: number; arrive: number; carried: boolean; wild: boolean };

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
  /** Traits that work once a match and have been used. */
  used?: string[];
  /** Our Vibes are full, so the next high ball to us comes down in slow motion. */
  slowCatch?: boolean;
  /** Someone on the batting side who gives good advice to runners. */
  voice?: string;
  /** Hit into foul territory, so all that can come of it is a catch. */
  foul?: boolean;
}
/** Where everything is at one moment. */
export interface Picture {
  spots: Record<Position, { x: number; y: number }>;
  runners: { x: number; y: number }[];
  ball: { x: number; y: number; z: number };
}
/** Seconds without anything left to decide before a play counts as settled. */
const IDLE = 0.2;
function runnerSpot(r: Runner) {
  const leg = Math.min(3, Math.floor(r.at));
  const [ax, ay] = baseSpot(leg);
  const [bx, by] = baseSpot(leg + 1);
  return { x: ax + (bx - ax) * (r.at - leg), y: ay + (by - ay) * (r.at - leg) };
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
  readonly fired = new Fired();
  /** The catch comes down in slow motion, and is hard to miss. */
  readonly slow: boolean;

  private readonly reaction: number;
  private readonly boost: number;
  private readonly pickup: number;
  private readonly covers = {} as Record<number, Position>;
  private readonly runs: { player: string; t: number }[] = [];
  private settledFor = 0;
  private catchTap: number | null = null;
  private queuedThrow: number | null = null;
  private runsVoid = false;

  constructor(private readonly setup: PlaySetup) {
    this.path = ballPath(setup.ball, setup.ground);
    // Infielders see the batter square up and charge in.
    const hesitate = !setup.foul && has(setup.batter.id, 'fielderHesitates') && this.fresh(setup.batter.id);
    if (hesitate) this.fired.add(setup.batter.id);
    this.reaction = (setup.ball.bunted ? field.onBunt.reaction : field.reaction) + (hesitate ? traitTuning.hesitate : 0);
    this.boost = setup.ball.bunted ? field.onBunt.speedBoost : 1;
    this.homes = setup.positions ?? alignment();
    for (const pos of POSITIONS) this.spots[pos] = { x: this.homes[pos][0], y: this.homes[pos][1] };

    const met = this.stopIt(this.findMeeting());
    this.chaser = met.pos;
    this.meetTime = met.t;
    const where = this.path.at(met.t);
    this.pickup = Math.hypot(where.x, where.y) < field.pickup.infieldDepth ? field.pickup.infield : field.pickup.outfield;
    this.catchable = met.t < this.path.hang;
    const catcher = setup.fielders[met.pos].id;
    const by = !this.catchable || this.path.hang < traitTuning.slowMotion.hang ? null : has(catcher, 'slowMotion') && this.fresh(catcher) ? catcher : setup.slowCatch ? VIBES : null;
    this.slow = by !== null;
    if (by) this.fired.add(by);
    for (const base of [1, 2, 3, 4] as const) {
      const options = field.covers[`${base}`] as Position[];
      // Nobody can cover two bases at once.
      const free = options.filter((p) => p !== this.chaser);
      this.covers[base] = free.find((p) => !Object.values(this.covers).includes(p)) ?? free[0];
    }
    const runner = (player: Player, start: number): Runner => ({
      player, start, at: start, target: start, touched: start, out: false, home: false, returning: false, stoppedAt: null,
    });
    this.runners = [runner(setup.batter, 0)];
    setup.on.forEach((p, i) => p && this.runners.push(runner(p, i + 1)));
    if (!setup.foul) for (const r of this.runners) if (this.isForced(r)) r.target = r.start + 1;
  }
  get foul() {
    return !!this.setup.foul;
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
  /** Where the next throw will go. It can be chosen before the ball arrives, and changed until it is let go. */
  get chosen() {
    return this.queuedThrow;
  }
  /**
   * Whether anything the person does could still change how this ends. Once it cannot, that is final:
   * the play is finished off for them, and time can be sped up without taking a decision away.
   */
  get undecided() {
    return !this.over && !this.caught && this.idleFor < IDLE;
  }
  /** Everyone has stopped and nothing more can be done, so all that is left is the ball coming back in. */
  get resting() {
    if (this.over || this.caught || this.foul || this.undecided || this.ball.mode === 'hit' || (this.ball.mode === 'moving' && this.ball.wild)) return false;
    return this.runners.every((r) => r.out || r.home || r.at === r.target);
  }
  private idleFor = 0;
  private couldMatter() {
    if (this.caught || (this.foul && this.ball.mode !== 'hit')) return false;
    const inIt = this.runners.filter((r) => !r.out && !r.home);
    if (!inIt.length) return false;
    if (this.setup.control === 'running') return !this.foul && inIt.some((r) => this.nextBase(r) !== null && this.margin(r, r.target + 1) > -field.hopeless);
    if (this.ball.mode === 'hit') return true;
    return inIt.some((r) => {
      if (r.at === r.target) return false;
      if (this.ahead(r).some((base) => this.margin(r, base) < field.hopeless)) return true;
      return this.nextBase(r) !== null && this.margin(r, r.target + 1) > -field.hopeless;
    });
  }
  catchWindow() {
    return bySkill(field.skill.catchWindow, this.setup.fielders[this.chaser].skills.catching) * (this.slow ? traitTuning.slowMotion.catchWindow : 1) * this.safeHands();
  }
  /** Some people are harder to beat when running, or with runners on. */
  private safeHands() {
    const { id } = this.setup.fielders[this.chaser];
    const k = has(id, 'catchRadiusMultiplier');
    if (!k) return 1;
    if (traitOf(id)!.trigger === 'runnersOn') return this.setup.on.some(Boolean) ? k : 1;
    const spot = this.path.at(this.meetTime);
    const [x, y] = this.homes[this.chaser];
    return this.catchable && distance(spot.x, spot.y, x, y) >= traitTuning.sprint ? k : 1;
  }
  /** Whether a trait that works once a match still can. */
  private fresh(id: string) {
    return !this.setup.used?.includes(id);
  }

  /** The bases a runner still has to touch to get where they are going, nearest first. */
  private ahead(r: Runner): number[] {
    const next = Math.floor(r.at + 1e-9) + 1;
    return r.at < r.target ? Array.from({ length: r.target - next + 1 }, (_, i) => next + i) : [];
  }
  /** The bases that somebody is on the way to now. */
  get headedFor(): Set<number> {
    return new Set(this.runners.flatMap((r) => (r.out || r.home || this.caught ? [] : this.ahead(r))));
  }
  /** Whether a throw to this base could put someone out, or stop them going there. */
  worthThrowing(base: number): boolean {
    if (this.caught || this.foul) return false;
    return this.runners.some((r) => !r.out && !r.home && (this.ahead(r).includes(base) || this.nextBase(r) === base));
  }
  /** Who a runner would have to push along to go on. */
  private inFront(r: Runner) {
    return this.runners.find((o) => o !== r && !o.out && !o.home && o.target === r.target + 1);
  }
  /** Why a runner has to stay where they are, or go no further, or null if they can be sent on. */
  staying(r: Runner): Stay | null {
    if (r.target >= 4) return 'home';
    if (r.stoppedAt !== null && this.t - r.stoppedAt >= run.pause) return 'stopped';
    const [batter] = this.runners;
    if (r.start > 0 && r.target === r.start && (batter.touched >= 1 || batter.out)) return 'late';
    const front = r.target < 3 ? this.inFront(r) : undefined;
    return front && this.staying(front) !== null ? 'blocked' : null;
  }
  /** The base a runner could be sent to next, or null if they cannot go. */
  nextBase(r: Runner): number | null {
    if (this.over || this.caught || this.foul || r.out || r.home || this.staying(r) !== null) return null;
    return r.target + 1;
  }
  risk(r: Runner): Risk {
    const next = this.nextBase(r);
    const margin = next === null ? 0 : this.margin(r, next);
    return margin > run.risk.safe ? 'safe' : margin > run.risk.close ? 'close' : 'risky';
  }
  /** Seconds in hand, or short, for someone with good advice in their ear. Null without it. */
  advice(r: Runner): number | null {
    const next = this.nextBase(r);
    if (!this.setup.voice || next === null) return null;
    this.fired.add(this.setup.voice);
    return this.margin(r, next);
  }
  /** Whether the person has sent anybody on. */
  sentOn = false;
  /** Sends a runner on. Anyone standing in the way is sent on too. */
  send(r: Runner) {
    const next = this.nextBase(r);
    if (next === null) return;
    const front = this.inFront(r);
    if (front && next < 4) this.send(front);
    r.target = next;
    r.stoppedAt = null;
  }

  // Simulation

  /** Moves on by dt seconds, in fixed slices so results never depend on frame rate. */
  advance(dt: number) {
    this.leftover += dt;
    while (this.leftover >= STEP && (!this.over || this.goingBack)) {
      this.leftover -= STEP;
      this.was = this.picture();
      if (!this.over) this.step();
      else {
        this.t += STEP;
        for (const r of this.runners) this.moveRunner(r);
      }
    }
  }
  /** After a catch the result is known at once, but people are still on their way back to their bases. */
  get goingBack() {
    return this.caught && this.runners.some((r) => r.returning);
  }
  private leftover = 0;

  // For drawing. Time moves in steps, so what is drawn is part way between the last two.

  private was: Picture | null = null;
  private picture(): Picture {
    const spots = {} as Picture['spots'];
    for (const pos of POSITIONS) spots[pos] = { ...this.spots[pos] };
    return { spots, runners: this.runners.map(runnerSpot), ball: this.ballSpot() };
  }
  between(): Picture {
    const { tail, tailAt } = this;
    if (tail.length) return this.mixed(tail[Math.floor(tailAt)], tail[Math.min(tail.length - 1, Math.floor(tailAt) + 1)], tailAt % 1);
    const now = this.picture();
    const { was } = this;
    if (!was || (this.over && !this.caught)) return now;
    return this.mixed(was, now, Math.min(1, this.leftover / STEP));
  }
  /** What happened after the play was cut short, still to be shown. */
  private tail: Picture[] = [];
  private tailAt = 0;
  /** Finishes a play that is only waiting for the ball to come back in, and keeps the rest of it to be watched while the result is up. */
  wrapUp() {
    this.tail = [this.picture()];
    while (!this.over) {
      this.step();
      this.tail.push(this.picture());
    }
  }
  /** Shows a little more of what was left. Returns whether there was any. */
  unwind(dt: number) {
    if (this.tailAt >= this.tail.length - 1) return false;
    this.tailAt = Math.min(this.tail.length - 1, this.tailAt + dt / STEP);
    return true;
  }
  private mixed(was: Picture, now: Picture, share: number): Picture {
    const part = (a: number, b: number) => a + (b - a) * share;
    const spots = {} as Picture['spots'];
    for (const pos of POSITIONS) spots[pos] = { x: part(was.spots[pos].x, now.spots[pos].x), y: part(was.spots[pos].y, now.spots[pos].y) };
    return {
      spots,
      runners: now.runners.map((r, i) => ({ x: part(was.runners[i].x, r.x), y: part(was.runners[i].y, r.y) })),
      ball: { x: part(was.ball.x, now.ball.x), y: part(was.ball.y, now.ball.y), z: part(was.ball.z, now.ball.z) },
    };
  }
  private ballSpot() {
    const b = this.ball;
    if (b.mode === 'hit') return this.path.at(Math.min(this.t, this.meetTime));
    const s = this.spots[b.by];
    if (b.mode === 'held' || b.carried) return { x: s.x + 1, y: s.y, z: this.dropped && b.mode === 'held' && this.t < b.readyAt ? 0 : 3.4 };
    const share = Math.min(1, Math.max(0, (this.t - b.start) / Math.max(0.01, b.arrive - b.start)));
    const [tx, ty] = baseSpot(b.to);
    return { x: b.fromX + (tx - b.fromX) * share, y: b.fromY + (ty - b.fromY) * share, z: 5 + 10 * share * (1 - share) };
  }

  finish(): PlaySummary {
    while (!this.over) this.step();
    return this.summary();
  }

  private step() {
    this.t += STEP;
    this.moveFielders();
    if (this.ball.mode === 'hit') this.tryToField();
    for (const r of this.runners) this.moveRunner(r);
    if (this.ball.mode === 'moving' && this.t >= this.ball.arrive) this.receive(this.ball);
    this.checkOuts();
    if (!this.over) this.decideRunning();
    if (this.ball.mode === 'held' && this.t >= this.ball.readyAt && !this.caught && !this.foul) this.decideThrow(this.ball);
    this.checkOver();
    if (this.setup.control && this.idleFor < IDLE) this.idleFor = this.couldMatter() ? 0 : this.idleFor + STEP;
  }

  /** Two people can get to a ball nobody else would: one a high ball at full stretch, one, once a match, a ball on the ground. */
  private stopIt(met: { pos: Position; t: number }) {
    const { hang } = this.path;
    if (met.t < hang) return met;
    for (const pos of POSITIONS) {
      const { id } = this.setup.fielders[pos];
      const dives = traitOf(id)?.trigger === 'catchWhileRunning';
      if (!dives && !(!this.foul && has(id, 'guaranteedStop') && pos !== met.pos && this.fresh(id))) continue;
      const further = dives ? field.reach * has(id, 'catchRadiusMultiplier') + traitTuning.dive - field.reach : traitTuning.stopReach;
      const stop = this.findMeeting(pos, further);
      if (stop.pos !== pos || (dives && stop.t >= hang)) continue;
      this.fired.add(id);
      return stop;
    }
    return met;
  }
  private findMeeting(who?: Position, further = 0): { pos: Position; t: number } {
    const fielders = POSITIONS.map((pos) => ({ pos, x: this.homes[pos][0], y: this.homes[pos][1], speed: this.fielderSpeed(pos) * this.boost }));
    for (let t = 0.2; t < 40; t += STEP) {
      const p = this.path.at(t);
      if (p.z > field.reachHeight) continue;
      let best: Position | null = null;
      let bestGap = Infinity;
      for (const { pos, x, y, speed } of fielders) {
        const gap = distance(p.x, p.y, x, y) - field.reach - (pos === who ? further : 0) - speed * Math.max(0, t - this.reaction);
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
    // Nobody has to cover anything once play is dead.
    if (this.t < this.reaction || this.caught || this.foul) return;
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
        const off = Math.abs(this.catchTap - this.meetTime);
        if (off <= window) {
          if (off > window / this.safeHands()) this.fired.add(this.setup.fielders[this.chaser].id);
          this.makeCatch(hold);
        }
        else this.drop(hold);
      } else if (this.t > this.meetTime + window) this.drop(hold);
      return;
    }
    if (this.t < this.meetTime) return;
    const { id } = this.setup.fielders[this.chaser];
    const roll = this.setup.rng.next();
    let clean = roll < bySkill(field.skill.cleanChance, skill) || this.slow;
    // A trait only gets the credit if it made the difference.
    const saved = roll < 1 - (1 - bySkill(field.skill.cleanChance, skill)) / this.safeHands() ** 2;
    if (!clean && (saved || (!this.catchable && has(id, 'noFumble')) || (has(id, 'guaranteedStop') && this.fired.list.includes(id)))) {
      clean = true;
      this.fired.add(id);
    }
    if (!clean) this.drop(hold);
    else if (this.catchable) this.makeCatch(hold);
    else if (has(id, 'fieldAndThrowInstantly')) {
      this.fired.add(id);
      hold(traitTuning.instantPickup);
    } else hold(this.pickup);
  }
  private drop(hold: (delay: number) => void) {
    this.dropped = true;
    hold(this.pickup + field.fumbleDelay);
  }
  private makeCatch(hold: (delay: number) => void) {
    this.caught = true;
    hold(this.pickup);
    this.putOut(this.runners[0], 0, 'caught');
    // Play is dead. Nobody has scored, and everyone goes back, even from home.
    this.runs.length = 0;
    for (const r of this.runners) {
      if (r.out) continue;
      r.target = r.touched = r.start;
      r.home = false;
      r.returning = r.at > r.start;
    }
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
    return (bySkill(run.skill.speed, r.player.skills.speed) * this.burst(r)) / run.basePath;
  }
  private burst(r: Runner) {
    const { batter, on } = this.setup;
    const own = has(r.player.id, 'speedMultiplier');
    const kind = traitOf(r.player.id)?.trigger;
    // Heading home with the right person batting, or running.
    const zoom = kind === 'runnerHeadingHome' ? own : traitOf(batter.id)?.trigger === 'runnerHeadingHome' ? has(batter.id, 'speedMultiplier') : 0;
    if (zoom && r.at >= 3) {
      if (r.target === 4) this.fired.add(kind === 'runnerHeadingHome' ? r.player.id : batter.id);
      return zoom;
    }
    if (own && kind === 'oncePerMatch' && r.start === 0 && this.fresh(r.player.id)) {
      this.fired.add(r.player.id);
      return own;
    }
    // Someone on first has been explaining how it is done.
    if (r.start === 0 && on[0] && traitOf(on[0].id)?.trigger === 'onFirstBase') {
      this.fired.add(on[0].id);
      return has(on[0].id, 'speedMultiplier');
    }
    return 1;
  }

  private moveRunner(r: Runner) {
    if (r.out || r.home || this.t < (r.start === 0 ? run.batterDelay : run.runnerDelay)) return;
    if (r.at === r.target) return;
    const move = this.pace(r) * STEP;
    if (r.returning) {
      r.at = Math.max(r.start, r.at - move);
      r.returning = r.at > r.start;
      return;
    }
    r.at = Math.min(r.target, r.at + move);
    r.touched = Math.max(r.touched, Math.floor(r.at + 1e-9));
    if (r.at === r.target) r.stoppedAt = this.t;
    if (r.at >= 4) {
      r.home = true;
      this.runs.push({ player: r.player.id, t: this.t });
    }
  }

  /** Quicker throws, from some people or around second base. */
  private arm(pos: Position, base: number) {
    const { fielders } = this.setup;
    let k = has(fielders[pos].id, 'throwSpeedMultiplier');
    if (k && traitOf(fielders[pos].id)!.trigger === 'throw') return { k, by: fielders[pos].id };
    const pair = base === 2 ? [pos, this.covers[2]].find((p) => traitOf(fielders[p].id)?.trigger === 'outAtSecond') : undefined;
    if (!pair) return { k: 1, by: null };
    const friend = traitOf(fielders[pair].id)!.alongside;
    k = has(fielders[pair].id, 'throwSpeedMultiplier') * (friend && POSITIONS.some((p) => fielders[p].id === friend.who) ? friend.by : 1);
    return { k, by: fielders[pair].id };
  }
  private throwTime(pos: Position, fromX: number, fromY: number, base: number) {
    const [x, y] = baseSpot(base);
    const d = distance(fromX, fromY, x, y);
    const thrown = field.release + d / (bySkill(field.skill.throwSpeed, this.setup.fielders[pos].skills.throwing) * this.arm(pos, base).k);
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
    const needed = this.setup.control === 'running' ? run.autoMargin.player : run.autoMargin.computer * (this.setup.voice ? traitTuning.voiceMargin : 1);
    // Lead runners decide first, which clears the way for those behind.
    for (const r of [...this.runners].sort((a, b) => b.at - a.at)) {
      const next = this.nextBase(r);
      if (next === null || r.target - r.at > 0.15) continue;
      if (next < 4 && this.runners.some((o) => o !== r && !o.out && !o.home && o.target === next)) continue;
      const margin = this.margin(r, next);
      if (margin <= needed) continue;
      this.send(r);
      if (this.setup.voice && this.setup.control !== 'running' && margin <= run.autoMargin.computer) this.fired.add(this.setup.voice);
    }
  }

  private decideThrow(ball: Extract<Ball, { mode: 'held' }>) {
    if (this.setup.control === 'fielding') {
      if (this.queuedThrow !== null) {
        const base = this.queuedThrow;
        this.queuedThrow = null;
        // Everyone may have stopped by the time the ball is in hand.
        if (base === ball.base || !this.worthThrowing(base)) return;
        return this.moveBall(ball, base);
      }
      if (this.t - Math.max(ball.since, ball.readyAt) < field.holdLimit && this.undecided) return;
    }
    const s = this.spots[ball.by];
    let choice: { base: number; margin: number } | null = null;
    for (const r of this.runners) {
      if (r.out || r.home) continue;
      for (const base of this.ahead(r)) {
        const margin = (base - r.at) / this.pace(r) - this.throwTime(ball.by, s.x, s.y, base).time;
        if (margin <= 0.03) continue;
        // A comfortable out nearer home beats a certain one further back.
        const better = !choice || (margin > 0.3 && (choice.margin <= 0.3 || base > choice.base)) || (choice.margin <= 0.3 && margin > choice.margin);
        if (better) choice = { base, margin };
      }
    }
    if (choice) return this.moveBall(ball, choice.base);
    const lead = this.runners.filter((r) => !r.out && !r.home && r.at !== r.target).sort((a, b) => b.at - a.at)[0];
    if (lead && ball.base !== lead.target) this.moveBall(ball, lead.target);
  }
  private moveBall(ball: Extract<Ball, { mode: 'held' }>, to: number) {
    const s = this.spots[ball.by];
    const { time, carried } = this.throwTime(ball.by, s.x, s.y, to);
    const wild = !carried && this.setup.rng.next() < bySkill(field.skill.wildChance, this.setup.fielders[ball.by].skills.throwing);
    this.quick = carried ? null : this.arm(ball.by, to).by;
    this.ball = { mode: 'moving', by: carried ? ball.by : this.covers[to], from: ball.by, to, fromX: s.x, fromY: s.y, start: this.t, arrive: this.t + time, carried, wild };
  }
  /** Whoever helped the last throw along. */
  private quick: string | null = null;
  private receive(b: Extract<Ball, { mode: 'moving' }>) {
    const [x, y] = baseSpot(b.to);
    this.spots[b.by] = { x, y };
    const delay = b.wild ? field.wildDelay : field.release;
    this.ball = { mode: 'held', by: b.by, readyAt: this.t + delay, since: this.t, base: b.wild ? 0 : b.to };
  }

  /** The ball at a base puts out whoever is still on the way there, forced or not, wherever they mean to go after it. */
  private checkOuts() {
    if (this.ball.mode !== 'held' || this.ball.base === 0 || this.caught) return;
    const base = this.ball.base;
    for (const r of [...this.runners].sort((a, b) => b.at - a.at)) {
      if (this.over || r.out || r.home || this.ahead(r)[0] !== base) continue;
      this.putOut(r, base, this.isForced(r) && base === r.start + 1 ? 'forceOut' : 'runOut');
    }
  }
  private putOut(r: Runner, base: number, how: Out['how']) {
    const sticky = has(r.player.id, 'safeChanceBonus') * traitTuning.safeAtThird;
    if (sticky && base === 3 && how !== 'caught' && this.setup.rng.next() < sticky) {
      r.at = r.target = r.touched = 3;
      r.stoppedAt = this.t;
      this.fired.add(r.player.id);
      return;
    }
    if (how !== 'caught' && this.quick) this.fired.add(this.quick);
    r.out = true;
    this.outs.push({ player: r.player.id, base, how });
    if (this.setup.outs + this.outs.length >= 3) {
      // No run counts if the third out is a catch, a force, or the batter short of first.
      this.runsVoid = how !== 'runOut' || (r.start === 0 && r.touched === 0);
      this.over = true;
    }
  }

  private checkOver() {
    if (this.over) return;
    const dead = this.caught || this.foul;
    const settled = dead || this.runners.every((r) => r.out || r.home || r.at === r.target);
    this.settledFor = settled && this.ball.mode === 'held' ? this.settledFor + STEP : 0;
    const allDone = !dead && this.runners.every((r) => r.out || r.home);
    if ((allDone && this.ball.mode !== 'hit') || this.settledFor >= field.settle || this.t > 60) this.over = true;
  }

  // Results

  summary(): PlaySummary {
    const bases: (string | null)[] = [null, null, null];
    if (this.caught) for (const r of this.runners) r.target = r.start;
    for (const r of this.runners) if (!r.out && !r.home) bases[Math.max(1, Math.round(r.target)) - 1] = r.player.id;
    return {
      batter: this.batterResult(),
      outs: this.outs,
      runs: this.runsVoid ? [] : this.runs.map((r) => r.player),
      bases,
      fielder: this.setup.fielders[this.chaser].id,
      carry: this.path.carry,
      traits: [...this.fired.list],
      ...(this.foul && { foul: true as const }),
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
