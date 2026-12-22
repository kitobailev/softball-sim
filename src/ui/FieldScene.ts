import Phaser from 'phaser';
import squad from '../../data/basemakers.json';
import venues from '../../data/venues.json';
import { AtBat, type BatterAction, type PitchOutcome } from '../sim/atBat';
import { ground, tuning, type Skills } from '../sim/config';
import { aimRadius, timingWindow, type Aim } from '../sim/contact';
import { runnerPosition, type Position } from '../sim/fielding';
import { ballFlagTime, pitchPosition, type Pitch } from '../sim/pitch';
import { BATTER, BATTING, drawBatter, drawFielder, drawPark, feetPerPixel, FIELDING, HEIGHT, POSES, project, WIDTH, type Camera, type Pose } from './view';

type Phase = 'idle' | 'ready' | 'flight' | 'after' | 'done';
export interface SceneEvents {
  pitchStart(): void;
  stance(bunting: boolean): void;
  outcome(o: PitchOutcome, action: BatterAction, pitch: Pitch): void;
  /** The ball has been dealt with, so it is time to say what happened. */
  settled(o: PitchOutcome): void;
}

const READY_TIME = 1.7;
const WIND_UP = 0.45;
/** Seconds of the batting view after contact, before cutting to the fielding view. */
const CUT = 0.22;
const LONGEST_WAIT = 4.5;
const MIDDLE: Aim = { x: 0, h: (tuning.strikeZone.knee + tuning.strikeZone.shoulder) / 2 };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class FieldScene extends Phaser.Scene {
  events2!: SceneEvents;
  private phase: Phase = 'idle';
  private clock = 0;
  private lastFrame = 0;
  private atBat!: AtBat;
  private skills!: Skills;
  private pitch: Pitch | null = null;
  private aim: Aim = { ...MIDDLE };
  private held = false;
  private bunting = false;
  private tapTime: number | null = null;
  private sinceSwing = 0;
  private outcome: PitchOutcome | null = null;
  private settledAt = 0;
  private settled = false;

  private batter!: Phaser.GameObjects.Image;
  private pitcher!: Phaser.GameObjects.Image;
  private fielders = new Map<Position, Phaser.GameObjects.Image>();
  private park!: Phaser.GameObjects.Image;
  private runner!: Phaser.GameObjects.Image;
  private cam: Camera = BATTING;
  private shapes!: Phaser.GameObjects.Graphics;

  constructor() {
    super('field');
  }

  create() {
    const paint = (key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
      const tex = this.textures.createCanvas(key, w, h)!;
      draw(tex.getContext());
      tex.refresh();
    };
    const palette = venues.venues.find((v) => v.id === tuning.venue)!.palette as unknown as Record<string, string>;
    for (const [key, cam] of [['park', BATTING], ['park-high', FIELDING]] as const)
      paint(key, WIDTH, HEIGHT, (c) => drawPark(c, { grey: palette.greySky, sunset: palette.sunset }, ground.color, cam));
    for (const pose of POSES) paint(`batter-${pose}`, BATTER.width, BATTER.height, (c) => drawBatter(c, pose, squad.kit.home));

    this.park = this.add.image(0, 0, 'park').setOrigin(0);
    for (const [pos, [x, y]] of Object.entries(tuning.fielding.positions) as [Position, number[]][]) {
      for (const [view, cam] of [['low', BATTING], ['high', FIELDING]] as const) {
        const h = Math.max(view === 'low' ? 8 : 10, Math.round(5.7 * project(x, Math.max(0, y), 0, cam).scale));
        paint(`${pos}-${view}`, h, h + 2, (c) => drawFielder(c, h));
        paint(`${pos}-${view}-up`, h, h + 2, (c) => drawFielder(c, h, true));
      }
      const image = this.add.image(0, 0, `${pos}-low`).setOrigin(0.5, 1).setDepth(100 - y / 10);
      this.fielders.set(pos, image);
      if (pos === 'P') this.pitcher = image;
    }
    paint('runner', 12, 14, (c) => drawFielder(c, 12, false, squad.kit.home.sleeves, squad.kit.home.shoulders));
    this.runner = this.add.image(0, 0, 'runner').setOrigin(0.5, 1).setDepth(210);
    const foot = project(-3.1, 0.2, 0);
    this.batter = this.add.image(Math.round(foot.x), Math.round(foot.y), 'batter-ready').setOrigin(BATTER.footX / BATTER.width, 105 / BATTER.height).setDepth(200);
    this.shapes = this.add.graphics().setDepth(300);
    this.setView(BATTING);
  }

  /** Cuts between the batting and fielding views and puts everyone back in position. */
  private setView(cam: Camera) {
    this.cam = cam;
    const high = cam === FIELDING;
    this.park.setTexture(high ? 'park-high' : 'park');
    this.batter.setVisible(!high);
    this.runner.setVisible(high);
    for (const [pos, image] of this.fielders) {
      const [x, y] = tuning.fielding.positions[pos];
      const p = project(x, y, 0, cam);
      // In the batting view the catcher would be standing on the camera.
      image.setPosition(Math.round(p.x), Math.round(p.y)).setTexture(`${pos}-${high ? 'high' : 'low'}`).setVisible(high || pos !== 'C');
    }
  }

  begin(skills: Skills, pitching: number, seed: number) {
    this.skills = skills;
    this.atBat = new AtBat(skills, pitching, seed);
    this.nextPitch();
  }

  /** Movement of the finger, in canvas pixels. */
  moveAim(dx: number, dy: number) {
    if (this.tapTime !== null) return; // Too late, the bat is already moving.
    const limit = tuning.swing.aimLimit;
    this.aim.x = clamp(this.aim.x + dx * feetPerPixel, -limit.x, limit.x);
    this.aim.h = clamp(this.aim.h - dy * feetPerPixel, limit.low, limit.high);
  }

  /** eventTime is on the same clock as animation frames, so taps between frames are judged fairly. */
  press(eventTime: number) {
    this.held = true;
    if (this.phase === 'ready') this.setBunting(true);
    else if (this.phase === 'flight' && this.tapTime === null && !this.bunting) {
      this.tapTime = this.clock + clamp((eventTime - this.lastFrame) / 1000, 0, 0.05);
      this.sinceSwing = 0;
    }
  }

  release() {
    this.held = false;
    if (this.bunting && (this.phase === 'ready' || this.phase === 'flight')) this.setBunting(false);
  }

  stop() {
    this.phase = 'idle';
    this.setBunting(false);
  }

  private setBunting(on: boolean) {
    this.bunting = on;
    this.events2.stance(on);
  }

  private nextPitch() {
    this.phase = 'ready';
    this.clock = 0;
    this.pitch = null;
    this.outcome = null;
    this.tapTime = null;
    this.settled = false;
    this.aim = { ...MIDDLE };
    this.setBunting(this.held);
    this.setView(BATTING);
    this.events2.pitchStart();
  }

  update(time: number) {
    // Long gaps, such as switching apps, pause the pitch instead of skipping it.
    const dt = clamp((time - this.lastFrame) / 1000, 0, 0.1);
    this.lastFrame = time;
    if (this.phase === 'idle' || !this.atBat) {
      this.shapes.clear();
      this.setPose('ready');
      if (this.cam !== BATTING) this.setView(BATTING);
      return;
    }
    this.clock += dt;
    this.sinceSwing += dt;

    if (this.phase === 'ready') {
      this.pitcher.setTexture(this.clock > READY_TIME - WIND_UP ? 'P-low-up' : 'P-low');
      if (this.clock >= READY_TIME) {
        this.pitch = this.atBat.nextPitch();
        this.phase = 'flight';
        this.clock = 0;
        this.pitcher.setTexture('P-low');
      }
    } else if (this.phase === 'flight') this.judge(this.pitch!);
    else if (this.phase === 'after') this.playOut();
    this.draw();
  }

  private judge(pitch: Pitch) {
    const late = pitch.duration + timingWindow(this.skills.contact);
    let action: BatterAction | null = null;
    if (this.tapTime !== null) {
      const contact = this.tapTime + tuning.swing.delay;
      if (this.clock >= Math.max(contact, pitch.duration)) action = { type: 'swing', tapTime: this.tapTime, aim: { ...this.aim } };
    } else if (this.bunting) {
      if (this.clock >= pitch.duration) action = { type: 'bunt', aim: { ...this.aim } };
    } else if (this.clock >= late) action = { type: 'leave' };
    if (!action) return;

    const o = this.atBat.respond(action);
    this.outcome = o;
    this.phase = 'after';
    this.clock = 0;
    this.settledAt = o.play ? (o.play.result === 'caught' ? o.play.time + 0.1 : Math.min(o.play.time + 0.7, LONGEST_WAIT)) : o.path ? 0.8 : 0;
    this.events2.outcome(o, action, pitch);
  }

  private playOut() {
    const o = this.outcome!;
    if (o.play && this.clock >= CUT) {
      if (this.cam !== FIELDING) this.setView(FIELDING);
      const r = runnerPosition(this.clock, o.play, this.skills);
      const at = project(r.x, r.y, 0, FIELDING);
      this.runner.setPosition(Math.round(at.x), Math.round(at.y) - (Math.floor(this.clock * 8) % 2));
      const image = this.fielders.get(o.play.fielder);
      const [x, y] = tuning.fielding.positions[o.play.fielder];
      const share = clamp((this.clock - 0.3) / Math.max(0.1, o.play.time - 0.3), 0, 1);
      const p = project(x + (o.play.spot.x - x) * share, y + (o.play.spot.y - y) * share, 0, FIELDING);
      image?.setPosition(Math.round(p.x), Math.round(p.y));
      if (o.play.result === 'caught' && share === 1) image?.setTexture(`${o.play.fielder}-high-up`);
    }
    if (!this.settled && this.clock >= this.settledAt) {
      this.settled = true;
      this.events2.settled(o);
    }
    if (this.settled && this.clock > this.settledAt + 1.5) {
      if (o.result) this.phase = 'done';
      else this.nextPitch();
    }
  }

  private setPose(pose: Pose) {
    this.batter.setTexture(`batter-${pose}`);
  }

  private draw() {
    const g = this.shapes.clear();
    const swung = this.tapTime !== null;
    if (this.bunting) this.setPose('bunt');
    else if (swung) this.setPose(this.sinceSwing < 0.05 ? 'load' : this.sinceSwing < 0.18 ? 'contact' : 'follow');
    else this.setPose(this.phase === 'flight' ? 'load' : 'ready');

    if (this.phase === 'ready' || this.phase === 'flight') this.drawAim(g);
    if (this.phase === 'flight' && this.pitch) {
      const pos = pitchPosition(this.pitch, Math.min(this.clock, this.pitch.duration));
      this.drawBall(g, pos.x, pos.y, pos.z);
    }
    const o = this.outcome;
    if (this.phase === 'after' && o?.path) {
      const p = o.path.at(o.play ? Math.min(this.clock, o.play.time) : this.clock);
      if (p.y > -8) this.drawBall(g, p.x, p.y, p.z);
    }
  }

  private drawAim(g: Phaser.GameObjects.Graphics) {
    const z = tuning.strikeZone;
    const tl = project(-z.halfWidth, 0, z.shoulder);
    const br = project(z.halfWidth, 0, z.knee);
    g.lineStyle(1, 0xffffff, 0.45).strokeRect(Math.round(tl.x) + 0.5, Math.round(tl.y) + 0.5, Math.round(br.x - tl.x), Math.round(br.y - tl.y));

    const a = project(this.aim.x, 0, this.aim.h);
    const r = Math.round(aimRadius(this.skills.contact) * a.scale * 0.62);
    g.lineStyle(3, 0x20242f, 0.7).strokeCircle(a.x, a.y, r);
    g.lineStyle(1, 0xffd75e, 1).strokeCircle(a.x, a.y, r);
    g.fillStyle(0xffd75e, 1).fillRect(Math.round(a.x) - 1, Math.round(a.y) - 1, 2, 2);

    const pitch = this.pitch;
    if (this.phase !== 'flight' || !pitch) return;
    const flagged = !pitch.strike && this.clock >= ballFlagTime(pitch, this.skills.discipline);
    if (this.clock < pitch.readAt && !flagged) return;
    const m = project(pitch.x, 0, pitch.h);
    if (flagged) {
      // A cross, so it reads without colour.
      for (const [w, col] of [[5, 0x20242f], [2, 0x8fd0ff]]) {
        g.lineStyle(w, col, 1).lineBetween(m.x - 6, m.y - 6, m.x + 6, m.y + 6).lineBetween(m.x + 6, m.y - 6, m.x - 6, m.y + 6);
      }
      return;
    }
    const left = clamp((pitch.duration - tuning.swing.delay - this.clock) / pitch.duration, 0, 1);
    g.lineStyle(1, 0xffffff, 1).strokeCircle(m.x, m.y, 5);
    g.lineStyle(3, 0x20242f, 0.6).strokeCircle(m.x, m.y, 5 + left * 42);
    g.lineStyle(1, 0xffffff, 1).strokeCircle(m.x, m.y, 5 + left * 42);
  }

  private drawBall(g: Phaser.GameObjects.Graphics, x: number, y: number, z: number) {
    const shadow = project(x, y, 0, this.cam);
    const p = project(x, y, z, this.cam);
    const r = Math.max(2, 0.3 * p.scale);
    g.fillStyle(0x20242f, 0.35).fillEllipse(shadow.x, shadow.y, r * 2.4, Math.max(1, r * 0.8));
    g.fillStyle(0x20242f, 1).fillCircle(p.x, p.y, r + 1);
    g.fillStyle(0xf4f06a, 1).fillCircle(p.x, p.y, r);
  }
}
