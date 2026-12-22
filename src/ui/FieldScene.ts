import Phaser from 'phaser';
import squad from '../../data/basemakers.json';
import venues from '../../data/venues.json';
import type { AtBat, BatterAction, PitchOutcome } from '../sim/atBat';
import { chooseAction } from '../sim/computer';
import { ground, matchTuning, POSITIONS, tuning, type Player, type Position } from '../sim/config';
import { aimRadius, timingWindow, type Aim, type BattedBall } from '../sim/contact';
import { ballFlagTime, pitchPosition, type Pitch } from '../sim/pitch';
import { baseSpot, type LivePlay, type Runner } from '../sim/play';
import type { Choice, ControlMode } from './Controls';
import { BATTER, BATTING, drawBatter, drawFielder, drawPark, feetPerPixel, FIELDING, POSES, project, stage, type Camera, type Kit, type Pose } from './view';
import { text, type Role } from './words';

export type Side = 'us' | 'them';
/** One at bat, as the scene needs to know it. */
export interface AtBatView {
  /** 'bat': the person bats. 'pitch': the person pitches and fields. */
  role: Role;
  batting: Side;
  batter: Player;
  atBat: AtBat;
  /** The computer plays both sides. Used for testing. */
  auto?: boolean;
  startPlay(ball: BattedBall): LivePlay;
  onPitch(outcome: PitchOutcome, why: string): void;
  /** Called once the ball has been dealt with. Returns after showing the result. */
  onEnd(end: { result: 'walk' | 'strikeout' } | { result: 'play'; play: LivePlay }): void;
}
export interface SceneOutput {
  controls(mode: ControlMode): void;
  clearCall(): void;
}

type Phase = 'idle' | 'ready' | 'flight' | 'afterPitch' | 'play';
type Graphics = Phaser.GameObjects.Graphics;
const flow = matchTuning.flow;
const meter = tuning.pitch.meter;
const WIND_UP = 0.45;
/** Seconds of the batting view after contact, before cutting to the fielding view. */
const CUT = 0.22;
const MIDDLE: Aim = { x: 0, h: (tuning.strikeZone.knee + tuning.strikeZone.shoulder) / 2 };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const KITS: Record<Side, Kit> = { us: squad.kit.home, them: matchTuning.opponentKit };
const SIDES: Side[] = ['us', 'them'];

/** Draws the match and runs the clock. Rules live in src/sim; this only asks them what happened. */
export class FieldScene extends Phaser.Scene {
  output!: SceneOutput;
  paused = false;
  /** Runs faster than real time. Used for testing. */
  speed = 1;

  private phase: Phase = 'idle';
  private clock = 0;
  private lastFrame = 0;
  private view: AtBatView | null = null;
  private pitch: Pitch | null = null;
  private plan: BatterAction | null = null;
  private aim: Aim = { ...MIDDLE };
  private held = false;
  private bunting = false;
  private tapTime: number | null = null;
  private meterStart: number | null = null;
  private outcome: PitchOutcome | null = null;
  private play: LivePlay | null = null;
  private timers: { left: number; run: () => void }[] = [];

  private park!: Phaser.GameObjects.Image;
  private batter!: Phaser.GameObjects.Image;
  private fielders = {} as Record<Position, Phaser.GameObjects.Image>;
  private runners: Phaser.GameObjects.Image[] = [];
  private shapes!: Graphics;
  private cam: Camera = BATTING;
  private side: Side = 'us';

  constructor() {
    super('field');
  }

  create() {
    const paint = this.paint.bind(this);
    this.paintPark();
    this.park = this.add.image(0, 0, 'park').setOrigin(0);

    const positions = matchTuning.alignments[0].positions;
    for (const side of SIDES) {
      const kit = KITS[side];
      const shirt = side === 'us' ? kit.sleeves : kit.body;
      for (const pose of POSES) paint(`batter-${side}-${pose}`, BATTER.width, BATTER.height, (c) => drawBatter(c, pose, kit));
      paint(`runner-${side}`, 12, 14, (c) => drawFielder(c, 12, false, shirt, kit.shoulders));
      for (const pos of POSITIONS) {
        const [x, y] = positions[pos];
        for (const [name, cam] of [['low', BATTING], ['high', FIELDING]] as const) {
          const size = Math.max(name === 'low' ? 8 : 10, Math.round(5.7 * project(x, Math.max(0, y), 0, cam).scale));
          paint(`${side}-${pos}-${name}`, size, size + 2, (c) => drawFielder(c, size, false, shirt, kit.shoulders));
          paint(`${side}-${pos}-${name}-up`, size, size + 2, (c) => drawFielder(c, size, true, shirt, kit.shoulders));
        }
      }
    }
    for (const pos of POSITIONS) this.fielders[pos] = this.add.image(0, 0, `them-${pos}-low`).setOrigin(0.5, 1);
    for (let i = 0; i < 4; i++) this.runners.push(this.add.image(0, 0, 'runner-us').setOrigin(0.5, 1).setVisible(false));
    this.batter = this.add.image(0, 0, 'batter-us-ready').setOrigin(BATTER.footX / BATTER.width, 105 / BATTER.height).setDepth(1000);
    this.shapes = this.add.graphics().setDepth(2000);
    this.setView(BATTING);
  }
  private paint(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
    if (this.textures.exists(key)) this.textures.remove(key);
    const tex = this.textures.createCanvas(key, w, h)!;
    draw(tex.getContext());
    tex.refresh();
  }
  private paintPark() {
    const palette = venues.venues.find((v) => v.id === tuning.venue)!.palette as unknown as Record<string, string>;
    const sky = { grey: palette.greySky, sunset: palette.sunset };
    this.paint('park', stage.width, stage.height, (c) => drawPark(c, sky, ground.color, BATTING));
    this.paint('park-high', stage.width, stage.height, (c) => drawPark(c, sky, ground.color, FIELDING));
  }
  /** Call after the stage changes size, such as when a phone is turned. */
  resize() {
    if (!this.park) return;
    this.scale.resize(stage.width, stage.height);
    this.paintPark();
    this.setView(this.cam);
  }

  // Called by the game flow

  playAtBat(view: AtBatView) {
    this.view = view;
    this.side = view.batting;
    this.nextPitch();
  }
  /** Starts from the moment of contact, for a ball the computer has already hit. */
  playBall(view: AtBatView, play: LivePlay) {
    this.view = view;
    this.side = view.batting;
    this.tapTime = this.meterStart = null;
    this.bunting = false;
    this.startPlay(play);
    this.setView(FIELDING);
  }
  /** Runs something after a delay in game time, so it waits while paused. */
  after(seconds: number, run: () => void) {
    this.timers.push({ left: seconds, run });
  }
  /** Shows an empty field from above. */
  rest(batting: Side) {
    this.phase = 'idle';
    this.play = null;
    this.side = batting;
    this.setView(FIELDING);
  }
  stop() {
    this.phase = 'idle';
    this.play = null;
    this.view = null;
    this.timers = [];
    this.paused = false;
    this.bunting = this.held = false;
    this.setView(BATTING);
  }

  // Called by the controls

  drag(dx: number, dy: number) {
    if (this.tapTime !== null || this.view?.role !== 'bat' || this.paused) return;
    const limit = tuning.swing.aimLimit;
    this.aim.x = clamp(this.aim.x + dx * feetPerPixel, -limit.x, limit.x);
    this.aim.h = clamp(this.aim.h - dy * feetPerPixel, limit.low, limit.high);
  }
  /** eventTime is on the same clock as animation frames, so taps between frames are judged fairly. */
  press(eventTime: number) {
    if (this.paused) return;
    this.held = true;
    if (this.phase === 'play') return this.play?.tapCatch();
    if (this.view?.role === 'pitch') {
      if (this.phase === 'ready' && this.meterStart === null) this.meterStart = this.clock;
    } else if (this.phase === 'ready') this.bunting = true;
    else if (this.phase === 'flight' && this.tapTime === null && !this.bunting) {
      this.tapTime = this.clock + clamp((eventTime - this.lastFrame) / 1000, 0, 0.05);
    }
  }
  release() {
    this.held = false;
    if (this.phase === 'ready' && this.meterStart !== null) this.throwBall(this.meterApex());
    else if (this.phase === 'ready' || this.phase === 'flight') this.bunting = false;
  }
  choose(key: string) {
    if (this.paused || !this.play) return;
    if (this.view?.role === 'pitch') this.play.throwTo(Number(key));
    else {
      const runner = this.play.runners.find((r) => r.player.id === key);
      if (runner) this.play.send(runner);
    }
  }

  // The clock

  update(time: number) {
    // Long gaps, such as switching apps, pause the pitch instead of skipping it.
    const dt = this.paused ? 0 : clamp((time - this.lastFrame) / 1000, 0, 0.1);
    this.lastFrame = time;
    for (let left = dt * this.speed; left > 0; left -= 0.1) this.tick(Math.min(left, 0.1));
    this.draw();
    this.output.controls(this.controlMode());
  }
  private tick(dt: number) {
    this.clock += dt;
    if (this.phase === 'ready') this.waitForPitch();
    else if (this.phase === 'flight') this.judge(this.pitch!);
    else if (this.phase === 'play') this.runPlay(dt);
    for (const t of this.timers) t.left -= dt;
    const due = this.timers.filter((t) => t.left <= 0);
    this.timers = this.timers.filter((t) => t.left > 0);
    for (const t of due) t.run();
  }

  private nextPitch() {
    this.phase = 'ready';
    this.clock = 0;
    this.pitch = this.plan = this.outcome = this.play = null;
    this.tapTime = this.meterStart = null;
    this.aim = { ...MIDDLE };
    this.bunting = this.held && this.view!.role === 'bat';
    this.setView(BATTING);
    this.output.clearCall();
  }
  private waitForPitch() {
    const v = this.view!;
    if (v.role === 'bat' || v.auto) {
      if (this.clock >= flow.readyTime) this.throwBall();
    }
  }
  private throwBall(apex?: number) {
    const v = this.view!;
    this.pitch = v.atBat.nextPitch(apex);
    this.plan = v.role === 'pitch' || v.auto ? chooseAction(this.pitch, v.batter.skills, v.atBat.rng) : null;
    this.phase = 'flight';
    this.clock = 0;
    this.meterStart = null;
  }
  private meterApex() {
    const share = ((this.clock - (this.meterStart ?? this.clock)) / meter.period) % 2;
    const [lo, hi] = meter.apex;
    return lo + (hi - lo) * (share <= 1 ? share : 2 - share);
  }

  /** Decides what the batter did, once it is too late to change it. */
  private judge(pitch: Pitch) {
    const v = this.view!;
    if (this.plan?.type === 'swing' && this.tapTime === null && this.clock >= this.plan.tapTime) this.tapTime = this.plan.tapTime;
    const last = pitch.duration + timingWindow(v.batter.skills.contact, v.atBat.timingScale);
    let action: BatterAction | null = null;
    if (this.tapTime !== null) {
      const aim = this.plan?.type === 'swing' ? this.plan.aim : { ...this.aim };
      if (this.clock >= Math.max(this.tapTime + tuning.swing.delay, pitch.duration)) action = { type: 'swing', tapTime: this.tapTime, aim };
    } else if (this.bunting) {
      if (this.clock >= pitch.duration) action = { type: 'bunt', aim: { ...this.aim } };
    } else if (this.clock >= last) action = { type: 'leave' };
    if (!action) return;

    const o = v.atBat.respond(action);
    this.outcome = o;
    this.phase = 'afterPitch';
    this.clock = 0;
    if (o.result === 'inPlay') return this.startPlay(v.startPlay(o.ball!));
    this.after(o.path ? 0.5 : 0, () => {
      v.onPitch(o, this.explain(o, action, pitch));
      if (o.result) v.onEnd({ result: o.result as 'walk' | 'strikeout' });
      else this.after(flow.afterPitch, () => this.nextPitch());
    });
  }
  private explain(o: PitchOutcome, action: BatterAction, pitch: Pitch) {
    if (o.call !== 'swingingStrike' || this.view!.role === 'pitch') return '';
    if (action.type !== 'swing') return text.missed.bunt;
    const off = action.tapTime + tuning.swing.delay - pitch.duration;
    if (Math.abs(off) <= timingWindow(this.view!.batter.skills.contact, this.view!.atBat.timingScale)) return text.missed.aim;
    return off < 0 ? text.missed.early : text.missed.late;
  }

  private startPlay(play: LivePlay) {
    this.play = play;
    this.phase = 'play';
    this.clock = 0;
    this.pitch = null;
    this.output.clearCall();
  }
  private runPlay(dt: number) {
    const play = this.play!;
    if (play.over) return;
    if (this.clock >= CUT && this.cam !== FIELDING) this.setView(FIELDING);
    const waiting = this.view!.role === 'pitch' && !this.view!.auto;
    const slow = waiting ? flow.pace.fielding : flow.pace.running;
    play.advance(dt * (play.t > flow.pace.fastAfter && !play.awaitingThrow() ? flow.pace.fast : slow));
    if (play.over) this.view!.onEnd({ result: 'play', play });
  }

  // What the thumb can do right now

  private controlMode(): ControlMode {
    const v = this.view;
    if (!v || v.auto || this.phase === 'idle') return { kind: 'none' };
    if (this.phase === 'play') return this.playControls(this.play!, v.role);
    if (v.role === 'pitch') {
      if (this.phase !== 'ready') return { kind: 'none' };
      return { kind: 'button', look: 'pitch', label: 'PITCH', note: this.meterStart === null ? 'Hold, then let go' : 'Let go!' };
    }
    return this.bunting
      ? { kind: 'button', look: 'bunt', label: 'BUNT', note: 'Drag to aim' }
      : { kind: 'button', look: 'swing', label: 'SWING', note: 'Hold early to bunt' };
  }
  private playControls(play: LivePlay, role: Role): ControlMode {
    if (play.over || this.cam !== FIELDING) return { kind: 'none' };
    if (role === 'pitch') {
      if (play.canCatch()) return { kind: 'button', look: 'catch', label: 'CATCH', note: 'As the ring closes' };
      const heading = new Set(play.runners.filter((r) => !r.out && !r.home && r.at !== r.target).map((r) => r.target));
      const choices = [2, 3, 1, 4].map((base): Choice => ({
        key: String(base),
        label: `${heading.has(base) ? '* ' : ''}${text.bases[base]}`,
        note: '',
        tone: heading.has(base) ? 'target' : 'plain',
      }));
      return { kind: 'choices', layout: 'bases', choices };
    }
    if (play.t < 0.4) return { kind: 'none' };
    const choices = play.runners
      .filter((r) => play.nextBase(r) !== null)
      .sort((a, b) => b.start - a.start)
      .map((r): Choice => {
        const risk = play.risk(r);
        return { key: r.player.id, label: r.player.name, note: `${text.bases[play.nextBase(r)!]}: ${text.risk[risk]}`, tone: risk };
      });
    return choices.length ? { kind: 'choices', layout: 'runners', choices } : { kind: 'none' };
  }

  // Drawing

  /** Cuts between the batting and fielding views and puts everyone back in position. */
  private setView(cam: Camera) {
    this.cam = cam;
    const high = cam === FIELDING;
    const fielding = this.side === 'us' ? 'them' : 'us';
    this.park.setTexture(high ? 'park-high' : 'park');
    const foot = project(-3.1, 0.2, 0);
    this.batter.setVisible(!high).setPosition(Math.round(foot.x), Math.round(foot.y));
    for (const r of this.runners) r.setVisible(false).setTexture(`runner-${this.side}`);
    for (const pos of POSITIONS) {
      const [x, y] = matchTuning.alignments[0].positions[pos];
      const p = project(x, y, 0, cam);
      // In the batting view the catcher would be standing on the camera.
      this.fielders[pos].setTexture(`${fielding}-${pos}-${high ? 'high' : 'low'}`).setPosition(Math.round(p.x), Math.round(p.y)).setDepth(p.y).setVisible(high || pos !== 'C');
    }
  }
  private setPose(pose: Pose) {
    this.batter.setTexture(`batter-${this.side}-${pose}`);
  }

  private draw() {
    const g = this.shapes.clear();
    if (this.phase === 'play' && this.cam === FIELDING) return this.drawPlay(g, this.play!);
    if (this.cam !== BATTING) return;
    this.poseBatter();
    this.posePitcher();
    if (this.view?.role === 'bat' && !this.view.auto && (this.phase === 'ready' || this.phase === 'flight')) this.drawAim(g, this.view.batter);
    else if (this.phase === 'ready' || this.phase === 'flight') this.drawZone(g);
    if (this.phase === 'ready' && this.view?.role === 'pitch' && !this.view.auto) this.drawMeter(g);
    if (this.phase === 'flight' && this.pitch) {
      const pos = pitchPosition(this.pitch, Math.min(this.clock, this.pitch.duration));
      this.drawBall(g, pos.x, pos.y, pos.z);
    }
    const path = this.play?.path ?? (this.phase === 'afterPitch' ? this.outcome?.path : null);
    if (path) {
      const p = path.at(this.clock);
      if (p.y > -8) this.drawBall(g, p.x, p.y, p.z);
    }
  }
  private poseBatter() {
    const since = this.tapTime === null ? 0 : this.phase === 'flight' ? this.clock - this.tapTime : this.clock + tuning.swing.delay;
    if (this.bunting) this.setPose('bunt');
    else if (this.tapTime !== null) this.setPose(since < 0.05 ? 'load' : since < 0.2 ? 'contact' : 'follow');
    else this.setPose(this.phase === 'flight' ? 'load' : 'ready');
  }
  private posePitcher() {
    const winding = this.phase === 'ready' && (this.meterStart !== null || (this.view?.role === 'bat' && this.clock > flow.readyTime - WIND_UP));
    this.fielders.P.setTexture(`${this.side === 'us' ? 'them' : 'us'}-P-low${winding ? '-up' : ''}`);
  }

  private drawZone(g: Graphics) {
    const z = tuning.strikeZone;
    const tl = project(-z.halfWidth, 0, z.shoulder);
    const br = project(z.halfWidth, 0, z.knee);
    g.lineStyle(1, 0xffffff, 0.45).strokeRect(Math.round(tl.x) + 0.5, Math.round(tl.y) + 0.5, Math.round(br.x - tl.x), Math.round(br.y - tl.y));
  }
  private ring(g: Graphics, x: number, y: number, r: number, colour = 0xffffff) {
    g.lineStyle(3, 0x20242f, 0.65).strokeCircle(x, y, r);
    g.lineStyle(1, colour, 1).strokeCircle(x, y, r);
  }
  private drawAim(g: Graphics, batter: Player) {
    this.drawZone(g);
    const pitch = this.phase === 'flight' ? this.pitch : null;
    const flagged = pitch && !pitch.strike && this.clock >= ballFlagTime(pitch, batter.skills.discipline);
    const readable = pitch && (flagged || this.clock >= pitch.readAt);
    if (this.bunting) this.drawBuntLine(g, readable ? pitch : null);

    const a = project(this.aim.x, 0, this.aim.h);
    this.ring(g, a.x, a.y, Math.round(aimRadius(batter.skills.contact) * a.scale * 0.62), 0xffd75e);
    g.fillStyle(0xffd75e, 1).fillRect(Math.round(a.x) - 1, Math.round(a.y) - 1, 2, 2);
    if (!pitch || !readable) return;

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
    if (!this.bunting) this.ring(g, m.x, m.y, 5 + left * 42);
  }
  /** Dots along the ground showing where the bunt would roll. */
  private drawBuntLine(g: Graphics, pitch: Pitch | null) {
    const spray = ((this.aim.x - (pitch?.x ?? 0)) * tuning.bunt.sprayPerFoot * Math.PI) / 180;
    const fair = Math.abs(spray) <= Math.PI / 4;
    for (let d = 3; d < 26; d += 3) {
      const p = project(d * Math.sin(spray), d * Math.cos(spray), 0);
      g.fillStyle(0x20242f, 0.6).fillRect(Math.round(p.x) - 2, Math.round(p.y) - 1, 4, 3);
      // A foul line breaks up as well as changing colour.
      if (fair || d % 2) g.fillStyle(fair ? 0xffd75e : 0xff6b5e, pitch ? 1 : 0.6).fillRect(Math.round(p.x) - 1, Math.round(p.y), 2, 1);
    }
  }
  private drawMeter(g: Graphics) {
    const [lo, hi] = meter.apex;
    const [top, height, x, width] = [BATTING.horizon - 14, 106, Math.round(stage.width / 2) + 42, 10];
    const y = (apex: number) => Math.round(top + height - ((apex - lo) / (hi - lo)) * height);
    const { min, max } = { min: 6, max: 12 };
    g.fillStyle(0x20242f, 1).fillRect(x - 2, top - 2, width + 4, height + 4);
    g.fillStyle(0x5a6178, 1).fillRect(x, top, width, height);
    g.fillStyle(0xd9dcea, 1).fillRect(x, y(max), width, y(min) - y(max));
    g.fillStyle(0xffb52e, 1).fillRect(x, y(meter.good[1]), width, y(meter.good[0]) - y(meter.good[1]));
    // Notches mark the gold band without relying on colour.
    for (const edge of meter.good) g.fillStyle(0x20242f, 1).fillRect(x - 5, y(edge), width + 10, 1);
    const at = y(this.meterApex());
    g.fillStyle(0x20242f, 1).fillRect(x - 5, at - 2, width + 10, 5);
    g.fillStyle(0xffffff, 1).fillRect(x - 4, at - 1, width + 8, 3);
  }

  private drawPlay(g: Graphics, play: LivePlay) {
    const fielding = this.side === 'us' ? 'them' : 'us';
    for (const pos of POSITIONS) {
      const s = play.spots[pos];
      const p = project(s.x, s.y, 0, FIELDING);
      const up = play.caught && pos === play.chaser && play.ball.mode === 'held';
      this.fielders[pos].setPosition(Math.round(p.x), Math.round(p.y)).setDepth(p.y).setTexture(`${fielding}-${pos}-high${up ? '-up' : ''}`);
    }
    this.runners.forEach((image, i) => {
      const r = play.runners[i];
      image.setVisible(!!r && !r.out && !r.home);
      if (!r) return;
      const at = this.runnerSpot(r);
      const p = project(at.x, at.y, 0, FIELDING);
      const bob = r.at !== r.target ? Math.floor(play.t * 8) % 2 : 0;
      image.setPosition(Math.round(p.x), Math.round(p.y) - bob).setDepth(p.y + 1);
    });
    const ball = this.ballSpot(play);
    this.drawBall(g, ball.x, ball.y, ball.z);
    if (play.canCatch() && !this.view!.auto) {
      const spot = play.path.at(play.meetTime);
      const p = project(spot.x, spot.y, spot.z, FIELDING);
      this.ring(g, p.x, p.y, 6, 0xffd75e);
      this.ring(g, p.x, p.y, 6 + clamp(play.meetTime - play.t, 0, 3) * 22);
    }
  }
  private runnerSpot(r: Runner) {
    const leg = Math.min(3, Math.floor(r.at));
    const [ax, ay] = baseSpot(leg);
    const [bx, by] = baseSpot(leg + 1);
    const share = r.at - leg;
    return { x: ax + (bx - ax) * share, y: ay + (by - ay) * share };
  }
  private ballSpot(play: LivePlay) {
    const b = play.ball;
    if (b.mode === 'hit') return play.path.at(Math.min(play.t, play.meetTime));
    const s = play.spots[b.by];
    if (b.mode === 'held' || b.carried) return { x: s.x + 2, y: s.y, z: play.dropped && b.mode === 'held' && play.t < b.readyAt ? 0 : 4 };
    const share = clamp((play.t - b.start) / Math.max(0.01, b.arrive - b.start), 0, 1);
    const [tx, ty] = baseSpot(b.to);
    return { x: b.fromX + (tx - b.fromX) * share, y: b.fromY + (ty - b.fromY) * share, z: 5 + 10 * share * (1 - share) };
  }
  private drawBall(g: Graphics, x: number, y: number, z: number) {
    const shadow = project(x, y, 0, this.cam);
    const p = project(x, y, z, this.cam);
    const r = Math.max(2, 0.3 * p.scale);
    const high = p.y < -r;
    g.fillStyle(0x20242f, 0.35).fillEllipse(shadow.x, shadow.y, r * 2.4, Math.max(1, r * 0.8));
    if (high) {
      // Above the top of the screen: an arrow keeps track of it.
      for (const [size, col] of [[6, 0x20242f], [4, 0xf4f06a]]) g.fillStyle(col, 1).fillTriangle(p.x, 6 - size, p.x - size, 6 + size, p.x + size, 6 + size);
      return;
    }
    g.fillStyle(0x20242f, 1).fillCircle(p.x, p.y, r + 1);
    g.fillStyle(0xf4f06a, 1).fillCircle(p.x, p.y, r);
  }
}
