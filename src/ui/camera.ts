import { matchTuning, POSITIONS } from '../sim/config';
import { baseSpot, type LivePlay } from '../sim/play';
import type { Motion } from './motion';
import { CLOSE, FIELDING, look, project, SCOREBOARD, stage } from './view';

const { camera } = matchTuning.flow;

/** One number that catches up with another: it gets going gently, slows down gently, and never overshoots. */
export class Glide {
  private speed = 0;
  constructor(public now: number) {}
  toward(target: number, dt: number, seconds: number) {
    if (dt <= 0) return this.now;
    // A spring with just enough damping to settle without a wobble, worked out exactly so frame rate makes no difference.
    const k = 2 / seconds;
    const gap = this.now - target;
    const push = (this.speed + k * gap) * dt;
    const fade = Math.exp(-k * dt);
    this.speed = (this.speed - k * push) * fade;
    this.now = target + (gap + push) * fade;
    return this.now;
  }
}

interface Spot { x: number; y: number }
/** Where someone on the field is on the whole picture, before going in closer. */
const on = (x: number, y: number, z = 0): Spot => project(x, y, z, FIELDING);

/** The middle of what matters now: the ball, where it is going, and anyone running. The ball always wins if they do not all fit. */
export function interest(play: LivePlay, motion: Motion, zoom: number): Spot {
  const { ball } = play.between();
  const main = [on(ball.x, ball.y, Math.min(ball.z, 30) / 2)];
  if (play.ball.mode === 'hit') {
    const land = play.path.at(play.meetTime);
    main.push(on(land.x, land.y));
  } else {
    const to = play.ball.mode === 'moving' ? play.ball.to : play.chosen;
    if (to !== null) main.push(on(...baseSpot(to)));
  }
  const all = [...main, ...play.runners.flatMap((r, i) => (!r.out && !r.home && r.at !== r.target ? [on(motion.runners[i].x, motion.runners[i].y)] : []))];
  const middle = (list: Spot[], k: 'x' | 'y') => (Math.min(...list.map((p) => p[k])) + Math.max(...list.map((p) => p[k]))) / 2;
  const settle = (k: 'x' | 'y', room: number) => {
    const [want, sure] = [middle(all, k), middle(main, k)];
    const spare = Math.max(0, room / 2 - (Math.max(...main.map((p) => p[k])) - Math.min(...main.map((p) => p[k]))) / 2);
    return Math.max(sure - spare, Math.min(sure + spare, want));
  };
  return { x: settle('x', (stage.width * 0.72) / zoom), y: settle('y', (stage.height - SCOREBOARD - 24) / zoom) };
}

/** The view of a ball in play. It eases in and follows the ball, or keeps still for anyone who has asked for less movement. */
export class Follow {
  private x: Glide;
  private y: Glide;
  private zoom: Glide;
  /** calm keeps it still. fielding is when the buttons are on the left, rather than the right. */
  constructor(play: LivePlay, motion: Motion, private readonly calm: boolean, private readonly fielding: boolean, cut: boolean) {
    const from = calm ? camera.calm : cut ? camera.start : 1;
    this.zoom = new Glide(from);
    const centre = this.within(calm ? this.whole : interest(play, motion, from), from);
    this.x = new Glide(centre.x);
    this.y = new Glide(centre.y);
    this.point();
  }
  /** The middle of everyone's usual places, with home in the picture. */
  private get whole(): Spot {
    const y = [...POSITIONS.map((p) => on(0, matchTuning.alignments[0].positions[p][1]).y), on(0, 0).y];
    return { x: stage.width / 2, y: (Math.min(...y) + Math.max(...y)) / 2 };
  }
  private point() {
    CLOSE.zoom = this.zoom.now;
    look(CLOSE, this.x.now, this.y.now, this.aside);
  }
  private get aside() {
    return this.fielding ? camera.aside : -camera.aside;
  }
  /** As near as the camera can point without the edge of the picture showing, so it slows down for an edge instead of hitting it. */
  private within({ x, y }: Spot, zoom: number): Spot {
    const [left, top] = [(stage.width / 2 + this.aside) / zoom, (stage.height + SCOREBOARD) / 2 / zoom];
    const keep = (v: number, before: number, room: number) => Math.max(before, Math.min(room - room / zoom + before, v));
    return { x: keep(x, left, stage.width), y: keep(y, top, stage.height) };
  }
  /** high is whether somebody is under a high ball. */
  advance(play: LivePlay, motion: Motion, high: boolean, dt: number) {
    if (!this.calm) {
      const zoom = high ? camera.high : camera.play;
      const to = this.within(interest(play, motion, zoom), zoom);
      this.zoom.toward(zoom, dt, camera.ease * 1.6);
      this.x.toward(to.x, dt, camera.ease);
      this.y.toward(to.y, dt, camera.ease);
    }
    this.point();
  }
}
