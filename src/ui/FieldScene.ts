import Phaser from 'phaser';
import type { AtBat, BatterAction, PitchOutcome } from '../sim/atBat';
import { answer } from '../sim/computer';
import { groundAt, matchTuning, POSITIONS, rules, tuning, type Alignment, type Player, type Position } from '../sim/config';
import { aimRadius, hintFor, rate, timingWindow, type Aim, type BattedBall, type Hint, type Rating } from '../sim/contact';
import { goldBand, overPlate, pitchPosition, whyBall, type Pitch, type Target } from '../sim/pitch';
import { baseSpot, type Fielders, type LivePlay } from '../sim/play';
import { traitTuning } from '../sim/traits';
import { costumeKit, type Variety } from '../sim/prep';
import { kitOf, kitsFor, mascotOf } from '../sim/edition';
import { us } from '../state/team';
import { isCalm } from '../state/settings';
import { faced, facing, lightFrom, WAYS } from './art/figure';
import { parkArt } from './art/parks';
import type { ParkOrder, ParkPicture } from './art/parkWorker';
import ParkWorker from './art/parkWorker?worker';
import { BATTER_BOX, BATTER_POSES, FILM, lookKey, lookOf, PERSON_BOX, POSES, RUN_FRAMES, type BatterPose, type Kit, type PersonPose } from './art/people';
import { BURST, drawBurst } from './contactBurst';
import { CATCH, type Choice, type ControlMode } from './Controls';
import { Effects } from './Effects';
import { Figures, When } from './Figures';
import { Motion, Pace, type Mover } from './motion';
import { ParkLife } from './ParkLife';
import { Shouts } from './Shouts';
import { sound } from './Sound';
import { Follow } from './camera';
import { BATTING, CLOSE, feetPerPixel, FIELDING, look, PAINTED, project, stage, type Camera } from './view';
import { put } from './seasonWords';
import { text, type Role } from './words';

export type Side = 'us' | 'them';
/** Who a figure belongs to. */
type Wearer = Side | 'umpire';
const UMPIRE = 'umpire';
/** One at bat, as the scene needs to know it. */
export interface AtBatView {
  /** 'bat': the person bats. 'pitch': the person pitches and fields. */
  role: Role;
  batting: Side;
  batter: Player;
  /** Whoever is next, so they can be drawn before they are needed. */
  onDeck?: Player;
  /** Teammates waiting by the bags. */
  bench?: Player[];
  atBat: AtBat;
  /** Who is in the field and on base, so they can be drawn. */
  fielders: Fielders;
  on: (Player | null)[];
  /** Where the fielders stand. The usual places if this is left out. */
  positions?: Alignment;
  /** Training: nobody runs, and each ball is over once it has been hit or caught. */
  nets?: boolean;
  /** The computer plays both sides. Used for testing. */
  auto?: boolean;
  startPlay(ball: BattedBall): LivePlay;
  /** A foul that somebody can get under, or null. */
  foulChance?(ball: BattedBall): LivePlay | null;
  /** That foul was not caught, so it is only a strike. */
  foulFell?(play: LivePlay): void;
  /** Somebody has caught it, and play is dead. */
  onCatch?(play: LivePlay): void;
  onPitch(outcome: PitchOutcome, why: string): void;
  /** Called once the ball has been dealt with. Returns after showing the result. */
  onEnd(end: { result: 'walk' | 'strikeout' } | { result: 'play'; play: LivePlay; rating?: Rating }): void;
  /** The person has swung: how well it was struck, or null for a miss. */
  onSwing?(rating: Rating | null): void;
}
export interface SceneOutput {
  controls(mode: ControlMode): void;
  clearCall(): void;
  /** How well the person's swing was struck, next to the ball. Null takes it away. */
  rated(what: { rating: Rating; hint: Hint | null; x: number; y: number } | null): void;
  /** The view has moved away from the batter. */
  cut(): void;
  /** Whether there is a pitch or a ball in play to watch, so nothing should get in the way. */
  live(what: 'pitch' | 'play' | null): void;
  /** Where everyone running is around the bases, from 0 to 4, and which are being thrown to. Null when nothing is in play. */
  bases(runners: number[] | null): void;
  /** Someone's trait has just done something. */
  trait(id: string): void;
}

type Phase = 'idle' | 'ready' | 'flight' | 'afterPitch' | 'play';
type Graphics = Phaser.GameObjects.Graphics;
const flow = matchTuning.flow;
const meter = tuning.pitch.meter;
const WIND_UP = 0.45;
const { moments, life } = flow;
/** Everyone hops this many times a second when they are pleased. */
const HOPS = 2.6;
/** Seconds of the batting view after contact, before cutting to the fielding view. */
const CUT = 0.22;
const MIDDLE: Aim = { x: 0, h: (tuning.strikeZone.knee + tuning.strikeZone.shoulder) / 2 };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const INFIELD: Position[] = ['P', 'C', '1B', '2B', '3B', 'SS'];
/** Each size of figure is drawn once. Sizes go up in steps this big. */
const SIZE_STEP = 1.08;
/** Everyone is drawn a little larger than life, and more so the further off they are, so they can be seen on a phone. */
const SMALLEST = 2.35;
const grown = (scale: number) => 2.15 + scale * 0.42;
/** A picture this near the right size is shown as it was painted, which is sharpest. */
const NEAR = 0.05;
/** Seconds the batter takes to get ready to swing, to finish one, and to drop into a bunt. */
const SWING = { load: 0.3, before: 0.12, through: 0.62, bunt: 0.16, sway: 2.2 };
/** How far down each view looks on people. */
const TIP = { bat: 0.1, field: 0.4 };
const hex = (colour: string) => parseInt(colour.slice(1), 16);
/** Whichever pose goes with this long since something began, or null once it is finished. */
const during = <P extends PersonPose>(since: number, steps: readonly (readonly [number, P])[]): P | null => steps.find(([until]) => since < until)?.[1] ?? null;

/** Draws the match and runs the clock. Rules live in src/sim; this only asks them what happened. */
export class FieldScene extends Phaser.Scene {
  output!: SceneOutput;
  paused = false;
  /** How far through the match it is, from 0 to 1. Shadows lengthen and the light fades. */
  progress = 0;
  /** The pitcher holds on to the ball, while something is being explained. */
  hold = false;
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
  /** How long the pitcher has waited for the batter to be drawn. */
  private heldUp = 0;
  private bunting = false;
  private tapTime: number | null = null;
  private meterStart: number | null = null;
  private outcome: PitchOutcome | null = null;
  /** How well the person struck this one, and how long ago. */
  private struck: { rating: Rating; at: { x: number; y: number }; age: number } | null = null;
  /** Seconds left of holding still on a perfect hit. */
  private freeze = 0;
  /** A pitch seen before it is thrown. */
  private glimpse: Pitch | null = null;
  private shown = new Set<string>();
  private play: LivePlay | null = null;
  /** What to do if the foul that is in the air comes to nothing. */
  private afterFoul: (() => void) | null = null;
  private timers: { left: number; run: () => void }[] = [];

  private park!: Phaser.GameObjects.Image;
  private batter!: Phaser.GameObjects.Image;
  private fielders = {} as Record<Position, Phaser.GameObjects.Image>;
  private runners: Phaser.GameObjects.Image[] = [];
  /** Shadows go under everyone, and the evening light, effects and markers over the top. */
  private shade!: Graphics;
  private dusk!: Phaser.GameObjects.Rectangle;
  private shapes!: Graphics;
  private effects = new Effects();
  /** The umpire, what they are signalling, and for how much longer. */
  private umpire!: Phaser.GameObjects.Image;
  private signal: { pose: 'signalOut' | 'signalSafe'; left: number } | null = null;
  private shouts!: Shouts;
  private around!: ParkLife;
  /** Teammates by the bags, and how much longer they are cheering for. */
  private bench: Phaser.GameObjects.Image[] = [];
  private glad = 0;
  /** Seconds since each runner in this play got home or was put out, and since the play ended. */
  private gone: number[] = [];
  private ended: number | null = null;
  /** Both teams together once a match is over. */
  private together: { won: Side | null; people: { side: Side; id: string }[]; age: number } | null = null;
  private cam: Camera = BATTING;
  private side: Side = 'us';
  /** What the person's team came as, or null for the usual kit. */
  costume: string | null = null;
  /** What came for the cool box, standing on the grass beside it. */
  snack: Variety | null = null;
  /** Who we are up against, or null in practice. */
  them: string | null = null;
  private kitFor(side: Wearer): Kit {
    if (side === UMPIRE) return moments.umpireKit;
    const ours = costumeKit(this.costume) ?? kitOf(us());
    const key = [this.them, ...Object.values(ours)].join();
    if (this.dressed?.key !== key) this.dressed = { key, kits: kitsFor(ours, this.them) };
    return this.dressed.kits[side === 'us' ? 0 : 1];
  }
  /** Worked out once for each pair of sides, as it is asked for with every figure. */
  private dressed: { key: string; kits: [Kit, Kit] } | null = null;
  private wears = (side: Wearer) => Object.values(this.kitFor(side)).join('');
  private names = Object.fromEntries(POSITIONS.map((p) => [p, `fielder-${p}`])) as Record<Position, string>;
  /** How fast the live play is running, and everyone in it as drawn. */
  private pace = new Pace(1);
  private motion: Motion | null = null;
  /** The camera while the ball is in play, once the close picture of the park is ready. */
  private watching: Follow | null = null;
  private trail: { x: number; y: number; z: number }[] = [];
  private landed = false;
  private stepTimer = 0;
  private people!: Figures;
  /** How far down into a bunt, from 0 to 1. */
  private squared = 0;
  /** Which way each person was last seen facing, so nobody flickers between two. */
  private ways = new Map<Phaser.GameObjects.Image, number>();

  private venue = tuning.venue;
  private ground?: string;
  private worker = new ParkWorker();
  /** Everyone waiting for a park. If it is asked for again, such as when a phone is turned, they wait for that one instead. */
  private arriving: (() => void)[] = [];
  private order = 0;
  private painted: { key: string; ready: Promise<void> } | null = null;

  constructor() {
    super('field');
  }

  create() {
    this.people = new Figures(this.textures, () => new Set([this.batter, this.umpire, ...this.bench, ...this.runners, ...Object.values(this.fielders)].map((i) => i.texture.key)));
    this.park = this.add.image(0, 0, '__DEFAULT').setOrigin(0).setVisible(false);
    this.shade = this.add.graphics().setDepth(1);
    for (const pos of POSITIONS) this.fielders[pos] = this.add.image(0, 0, '__DEFAULT').setVisible(false);
    for (let i = 0; i < 4; i++) this.runners.push(this.add.image(0, 0, '__DEFAULT').setVisible(false));
    this.batter = this.add.image(0, 0, '__DEFAULT').setDepth(1000).setVisible(false);
    this.umpire = this.add.image(0, 0, '__DEFAULT').setVisible(false);
    this.bench = life.benchAt.map(() => this.add.image(0, 0, '__DEFAULT').setVisible(false));
    this.shouts = new Shouts(this);
    this.around = new ParkLife(this);
    this.dusk = this.add.rectangle(0, 0, 1, 1, 0xffffff).setOrigin(0).setDepth(1500).setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.shapes = this.add.graphics().setDepth(2000);
    this.fitStage();
  }
  private fitStage() {
    this.shade.setScale(stage.detail);
    this.shapes.setScale(stage.detail);
    this.around.resize();
    this.dusk.setSize(this.scale.width, this.scale.height);
  }
  /** Call after the stage changes size, such as when a phone is turned. */
  resize() {
    if (!this.park) return;
    this.scale.resize(Math.round(stage.width * stage.detail), Math.round(stage.height * stage.detail));
    this.fitStage();
    if (this.painted) void this.setPark(this.venue, this.ground);
    if (this.view) this.paintBatter(this.view.batter.id, When.Now);
  }
  /** Paints a park in the background. Ready once there is enough to play on. */
  setPark(venue: string, ground?: string): Promise<void> {
    const key = [venue, ground, stage.width, stage.height, stage.detail].join();
    if (this.painted?.key === key) return this.painted.ready;
    this.venue = venue;
    this.ground = ground;
    const id = ++this.order;
    const ready = new Promise<void>((done) => {
      this.arriving.push(done);
      this.worker.onmessage = ({ data: p }: MessageEvent<ParkPicture>) => {
        if (p.id !== this.order) return;
        this.addTexture(`park-${p.view}`, p.w, p.h, (c) => c.putImageData(new ImageData(p.data, p.w, p.h), 0, 0));
        // Stretched a little as the camera moves in and out, which would sparkle if it were done by the nearest pixel.
        if (p.view === 'close') this.textures.get('park-close').setFilter(Phaser.Textures.FilterMode.LINEAR);
        if (p.view === 'field') {
          this.park.setVisible(true);
          this.setView(this.cam === CLOSE ? FIELDING : this.cam);
          this.arriving.splice(0).forEach((go) => go());
        }
      };
    });
    // Never show one park's close view on another.
    if (this.textures.exists('park-close') && this.cam !== CLOSE) this.textures.remove('park-close');
    this.worker.postMessage({ id, size: { ...stage }, venue, ground: groundAt(venue, ground), mascot: mascotOf(us()) } satisfies ParkOrder);
    this.painted = { key, ready };
    return ready;
  }
  private addTexture(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
    if (this.textures.exists(key)) this.textures.remove(key);
    const tex = this.textures.createCanvas(key, w, h)!;
    draw(tex.getContext());
    tex.refresh();
    // Anything already showing the old picture has to be handed the new one before the next frame.
    for (const image of [this.park, this.batter]) if (image.texture.key === key) image.setTexture(key);
  }

  // Figures. Each picture is asked for the first time it is needed, or a little before, then kept.

  private look(id: string) {
    const look = lookOf(id);
    return { look, key: lookKey(look) };
  }
  private person(pose: PersonPose, way: number, step: number, side: Wearer, id: string, when: When, rehearsing = false) {
    const { look, key: like } = this.look(id);
    const sun = parkArt(this.venue).sun.x;
    const tip = rehearsing || this.cam !== BATTING ? TIP.field : TIP.bat;
    const key = `${this.wears(side)}:${like}:${sun}:${tip}:${pose}:${way}:${step}`;
    const ready = this.people.want(key, when, () => ({ key, size: SIZE_STEP ** step, box: PERSON_BOX, pose: faced(POSES[pose], way), kit: this.kitFor(side), look, light: lightFrom(sun), tip }));
    return ready ? key : null;
  }
  private stepAt = (scale: number) => Math.round(Math.log(scale * stage.detail) / Math.log(SIZE_STEP));
  /** The size someone is painted at from above. While the ball is in play the view is closer. */
  private stepFrom(y: number, close = this.textures.exists('park-close')) {
    return this.stepAt(grown(project(0, y, 0, FIELDING).scale) * (close ? PAINTED : 1));
  }
  private showPerson(image: Phaser.GameObjects.Image, x: number, y: number, pose: PersonPose, way: number, side: Wearer, id: string, fade = 1, when = When.Now) {
    const p = project(x, y, 0, this.cam);
    // While the camera is moving, one picture is stretched instead of drawing a new one for every frame.
    const { zoom } = this.cam;
    const tall = this.cam === BATTING ? Math.max(p.scale, SMALLEST) : grown(p.scale / zoom) * zoom;
    const step = this.cam === BATTING ? this.stepAt(tall) : this.stepFrom(y, this.cam === CLOSE);
    this.ways.set(image, way);
    let key = this.person(pose, way, step, side, id, when);
    let size = SIZE_STEP ** step;
    if (!key) {
      // Nobody misses someone who is only watching, so they wait until they can be seen properly.
      if (when !== When.Now) return void image.setVisible(false);
      // Until it is drawn, whatever they were last seen doing will do, or anything else they have done.
      const like = `${this.wears(side)}:${this.look(id).key}:`;
      const last = image.texture.key;
      key = image.visible && last.startsWith(like) && this.people.has(last) ? last : this.people.like(like);
      if (!key) return void image.setVisible(false);
      size = SIZE_STEP ** Number(key.split(':').at(-1));
    }
    this.shadow(x, y, 5.5);
    const d = stage.detail;
    const stretch = (tall * d) / size;
    image.setTexture(key).setDisplayOrigin(Math.round(PERSON_BOX.left * size), Math.round(PERSON_BOX.up * size)).setScale(Math.abs(stretch - 1) < NEAR ? 1 : stretch);
    image.setPosition(Math.round(p.x * d), Math.round(p.y * d)).setDepth(p.y + 2).setAlpha(fade).setVisible(true);
  }
  /** Has a run drawn before it is needed. */
  private rehearseRun([x, y]: readonly [number, number], [tx, ty]: readonly [number, number], side: Side, id: string, when: When) {
    if (Math.hypot(tx - x, ty - y) < 4) return;
    const way = facing(tx - x, ty - y);
    const steps = new Set([0, 0.5, 1].map((t) => this.stepFrom(y + (ty - y) * t)));
    for (const step of steps) for (let i = 0; i < RUN_FRAMES; i++) this.person(`run${i}` as PersonPose, way, step, side, id, when, true);
  }
  /** Has everyone's next few steps drawn while the ball is still on the bat. */
  private rehearse(play: LivePlay) {
    const spot = play.path.at(play.meetTime);
    const { chaser } = play;
    const from = play.spots[chaser];
    this.rehearseRun([from.x, from.y], [spot.x, spot.y], this.fieldingSide, this.names[chaser], When.Soon);
    for (const r of play.runners) this.rehearseRun(baseSpot(r.at), baseSpot(Math.min(4, r.at + 1)), this.side, r.player.id, When.Soon);
    const way = facing(-spot.x, -spot.y);
    const step = this.stepFrom(spot.y);
    const handles = play.catchable ? (['raise', 'reach', 'hop', 'cheer'] as const) : (['stoop', 'gather', 'lift', 'rise', 'wind', 'cock', 'whip', 'throw', 'follow', 'ease'] as const);
    for (const pose of handles) this.person(pose, way, step, this.fieldingSide, this.names[chaser], When.Later, true);
  }

  private batterSize = () => project(0, 0.2, 0).scale * stage.detail;
  private swing(id: string, pose: BatterPose, when: When, side = this.side) {
    const { look, key: like } = this.look(id);
    const size = this.batterSize();
    const sun = parkArt(this.venue).sun.x;
    const key = `bat:${this.wears(side)}:${like}:${sun}:${size.toFixed(2)}:${pose}`;
    return this.people.want(key, when, () => ({ key, size, box: BATTER_BOX, pose: BATTER_POSES[pose], kit: this.kitFor(side), look, light: lightFrom(sun), tip: TIP.bat })) ? key : null;
  }
  /** Asks for the stance first, then the rest of the swing, well before the pitch arrives. */
  private paintBatter(id: string, when: When, side = this.side) {
    (Object.keys(BATTER_POSES) as BatterPose[]).forEach((pose, i) => this.swing(id, pose, i ? Math.max(when, pose.startsWith('bunt') ? When.Later : When.Soon) : when, side));
    this.rehearseRun(baseSpot(0), baseSpot(1), side, id, When.Later);
  }
  /** Whether every part of a swing has been drawn, so nothing is missing when it counts. */
  private canSwing(id: string) {
    return (Object.keys(BATTER_POSES) as BatterPose[]).every((pose) => pose.startsWith('bunt') || this.swing(id, pose, When.Soon));
  }
  /** Has everyone drawn as they will look from above, for the moment the ball is hit. */
  private rehearseField() {
    const view = this.view!;
    for (const pos of POSITIONS) {
      const [x, y] = (view.positions ?? matchTuning.alignments[0].positions)[pos];
      this.person(INFIELD.includes(pos) && pos !== 'P' ? 'crouch' : 'stand', this.toPlate(x, y), this.stepFrom(y), this.fieldingSide, this.names[pos], When.Later, true);
    }
    if (view.onDeck) this.paintBatter(view.onDeck.id, When.Later);
  }
  /** Long evening shadows, falling away from the sun. */
  private shadow(x: number, y: number, tall: number) {
    const sun = parkArt(this.venue).sun.x;
    const long = tall * (0.75 + this.progress * 0.75);
    const a = project(x, y, 0, this.cam);
    const e = project(x - (sun - 0.5) * 6 * long, y - 0.3 * long, 0, this.cam);
    // As much larger than life as whoever is casting it
    const more = this.cam === BATTING ? 1 : grown(a.scale / this.cam.zoom) / (a.scale / this.cam.zoom);
    const [w, v] = [0.7 * a.scale * more, 0.35 * e.scale * more];
    if (more > 1) Object.assign(e, { x: a.x + (e.x - a.x) * more, y: a.y + (e.y - a.y) * more });
    this.shade.fillStyle(0x181a2c, 0.38).fillPoints([{ x: a.x + w, y: a.y }, { x: a.x - w, y: a.y }, { x: e.x - v * 2, y: e.y }, { x: e.x + v * 2, y: e.y }] as Phaser.Math.Vector2[], true);
  }

  // Called by the game flow

  playAtBat(view: AtBatView) {
    this.meet(view);
    this.squared = 0;
    // Whatever the last batter still had to come would only hold this one up.
    this.people.forget(When.Soon);
    this.paintBatter(view.batter.id, When.Now);
    this.rehearseField();
    this.nextPitch();
  }
  /** Starts from the moment of contact, for a ball the computer has already hit. */
  playBall(view: AtBatView, play: LivePlay, afterFoul: (() => void) | null = null) {
    this.meet(view);
    this.tapTime = this.meterStart = this.struck = null;
    this.output.rated(null);
    this.bunting = false;
    this.startPlay(play);
    this.afterFoul = afterFoul;
    this.setView(FIELDING);
  }
  private meet(view: AtBatView) {
    this.view = view;
    this.shown.clear();
    this.side = view.batting;
    for (const pos of POSITIONS) this.names[pos] = view.fielders[pos].id;
  }
  /** For a beamer. */
  celebrate() {
    const { body, sleeves, shoulders } = kitOf(us());
    this.effects.party([hex(body), hex(sleeves), hex(shoulders), 0xffd75e]);
    if (!isCalm()) this.cameras.main.shake(260, 0.006);
  }
  /** Everyone meets in the middle at the end: whoever won jumping about, and both teams shaking hands if it was not us. */
  gather(won: Side | null, ours: string[], theirs: string[]) {
    this.rest(this.side, this.view?.fielders ?? null);
    const people = won === 'us' ? ours.map((id) => ({ side: 'us' as const, id })) : [...ours.slice(0, 6).map((id) => ({ side: 'us' as const, id })), ...theirs.slice(0, 6).map((id) => ({ side: 'them' as const, id }))];
    this.together = { won, people: people.slice(0, 12), age: 0 };
    if (this.textures.exists('park-close')) {
      this.showView(CLOSE);
      CLOSE.zoom = flow.camera.high;
      const p = project(0, 44, 3, FIELDING);
      look(CLOSE, p.x, p.y);
    }
  }
  /** Runs something after a delay in game time, so it waits while paused. */
  after(seconds: number, run: () => void) {
    this.timers.push({ left: seconds, run });
  }
  /** Shows an empty field from above. */
  rest(batting: Side, fielders: Fielders | null, batter?: Player) {
    if (fielders) for (const pos of POSITIONS) this.names[pos] = fielders[pos].id;
    this.together = null;
    this.phase = 'idle';
    this.play = null;
    this.side = batting;
    this.setView(FIELDING);
    if (batter) this.expect(batting, batter);
  }
  /** Has a batter drawn before they walk out. */
  expect(batting: Side, batter: Player) {
    this.paintBatter(batter.id, When.Soon, batting);
  }
  /** What the person can see and has done, for whoever is teaching them. */
  get lesson() {
    const { view, play } = this;
    if (!view || view.auto || view.nets) return null;
    return { role: view.role, phase: this.phase, aimed: this.aim.x !== MIDDLE.x || this.aim.h !== MIDDLE.h, swung: this.tapTime !== null || this.bunting, holding: this.meterStart !== null, catching: !!play?.canCatch(), chosen: play?.chosen ?? null, sent: !!play?.sentOn };
  }
  /** The time of this frame, in milliseconds. */
  get now() {
    return this.lastFrame;
  }
  /** Whether the pitcher still has the ball. */
  get waiting() {
    return this.phase === 'ready';
  }
  stop() {
    this.phase = 'idle';
    this.play = null;
    this.view = null;
    this.timers = [];
    this.paused = this.hold = false;
    this.bunting = this.held = false;
    this.progress = 0;
    this.effects.clear();
    this.struck = null;
    this.freeze = 0;
    this.output.rated(null);
    this.together = null;
    this.setView(BATTING);
  }

  // Called by the controls

  drag(dx: number, dy: number) {
    if (this.paused || !this.view) return;
    if (this.view.role === 'pitch') {
      const { limit, slide } = meter.aim;
      if (this.phase === 'ready') this.aim.x = clamp(this.aim.x + dx * feetPerPixel * slide, -limit, limit);
      return;
    }
    if (this.tapTime !== null) return;
    const limit = tuning.swing.aimLimit;
    this.aim.x = clamp(this.aim.x + dx * feetPerPixel, -limit.x, limit.x);
    this.aim.h = clamp(this.aim.h - dy * feetPerPixel, limit.low, limit.high);
  }
  /** Where a pitch is aimed, in feet right of the middle. A thumb is never quite still, so a tiny slide counts as none. */
  private get target() {
    return Math.abs(this.aim.x) < meter.aim.still ? 0 : this.aim.x;
  }
  /** The gold band for whoever is pitching. */
  private get gold() {
    return goldBand(this.view!.atBat.pitching);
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
    if (this.phase === 'ready' && this.meterStart !== null) this.throwBall({ apex: this.meterApex(), x: this.target });
    else if (this.phase === 'ready' || this.phase === 'flight') this.bunting = false;
  }
  choose(key: string) {
    if (this.paused || !this.play) return;
    if (this.view?.role === 'pitch') {
      if (this.play.worthThrowing(Number(key))) this.play.throwTo(Number(key));
    }
    else {
      const runner = this.play.runners.find((r) => r.player.id === key);
      if (runner) {
        this.play.sentOn = true;
        this.play.send(runner);
      }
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
    const playing = this.phase === 'play' && !this.play!.foul && !this.play!.over && this.cam !== BATTING;
    this.output.live(this.phase === 'flight' ? 'pitch' : this.phase === 'play' && !this.play!.over ? 'play' : null);
    this.output.bases(playing ? this.play!.runners.filter((r) => !r.out && !r.home).map((r) => r.at) : null);
    for (const id of [...(this.view?.atBat.fired.list ?? []), ...(this.play?.fired.list ?? [])]) if (!this.shown.has(id)) {
      this.shown.add(id);
      this.output.trait(id);
    }
  }
  private tick(dt: number) {
    if (this.struck) this.struck.age += dt;
    if (this.freeze > 0) {
      this.freeze -= dt;
      return;
    }
    // One pitch that hangs in the air
    this.clock += dt * (this.phase === 'flight' && this.view?.atBat.slow ? traitTuning.slowMotion.pitchPace : 1);
    this.effects.advance(dt);
    this.shouts.advance(dt);
    this.around.advance(dt);
    this.glad = Math.max(0, this.glad - dt);
    if (this.signal && (this.signal.left -= dt) <= 0) this.signal = null;
    if (this.ended !== null) this.ended += dt;
    if (this.together) this.together.age += dt;
    this.gone = this.gone.map((age) => age + dt);
    this.squared = clamp(this.squared + (this.bunting ? dt : -dt) / SWING.bunt, 0, 1);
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
    this.heldUp = 0;
    this.pitch = this.plan = this.outcome = this.play = this.glimpse = this.struck = null;
    if (this.view!.role === 'bat' && this.view!.atBat.foresees) this.glimpse = this.view!.atBat.nextPitch();
    this.tapTime = this.meterStart = null;
    this.aim = { ...MIDDLE };
    this.bunting = this.held && this.view!.role === 'bat';
    this.setView(BATTING);
    this.output.clearCall();
    this.output.rated(null);
  }
  private waitForPitch() {
    const v = this.view!;
    if (v.role === 'bat' || v.auto) {
      // On a slow phone the pitcher waits for the batter to be drawn, but not for ever.
      if (!v.auto && this.clock >= flow.readyTime - WIND_UP && this.heldUp < flow.holdForBatter && !this.canSwing(v.batter.id)) {
        this.heldUp += this.clock - (flow.readyTime - WIND_UP);
        this.clock = flow.readyTime - WIND_UP;
      }
      if (this.hold && !v.auto) this.clock = Math.min(this.clock, flow.readyTime - WIND_UP);
      if (this.clock >= flow.readyTime) this.throwBall();
    }
  }
  private throwBall(target?: Target) {
    const v = this.view!;
    this.pitch = this.glimpse ?? v.atBat.nextPitch(target);
    this.glimpse = null;
    this.plan = v.role === 'pitch' || v.auto ? answer(v.atBat, this.pitch) : null;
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
    const last = pitch.duration + timingWindow(v.atBat.batter.contact, v.atBat.timingScale);
    let action: BatterAction | null = null;
    if (this.tapTime !== null) {
      const aim = this.plan?.type === 'swing' ? this.plan.aim : { ...this.aim };
      if (this.clock >= Math.max(this.tapTime + tuning.swing.delay, pitch.duration)) action = { type: 'swing', tapTime: this.tapTime, aim, byHand: !this.plan };
    } else if (this.bunting) {
      if (this.clock >= pitch.duration) action = { type: 'bunt', aim: { ...this.aim } };
    } else if (this.clock >= last) action = { type: 'leave' };
    if (!action) return;

    const o = v.atBat.respond(action);
    this.outcome = o;
    if (!o.ball) this.showRating(o, action);
    if (!o.ball) sound.play(o.call === 'ball' ? 'ball' : o.call === 'calledStrike' ? 'strike' : 'miss');
    else if (!this.showRating(o, action)) sound.play(o.ball.bunted ? 'bunt' : 'bat', clamp(o.ball.speed / 80, 0.5, 1.2));
    if (o.call === 'calledStrike' || o.result === 'strikeout') this.signals('signalOut');
    this.phase = 'afterPitch';
    this.clock = 0;
    if (o.result === 'inPlay' && !v.nets) {
      if (o.ball!.speed > 82 && this.struck?.rating !== 'perfect' && !isCalm()) this.cameras.main.shake(110, 0.004);
      return this.startPlay(v.startPlay(o.ball!));
    }
    const carryOn = (why: string) => {
      v.onPitch(o, why);
      if (v.nets) return;
      if (o.result) v.onEnd({ result: o.result as 'walk' | 'strikeout' });
      else this.after(flow.afterPitch, () => this.nextPitch());
    };
    const foul = o.call === 'foul' && !v.nets ? (v.foulChance?.(o.ball!) ?? null) : null;
    if (foul) {
      this.startPlay(foul);
      this.afterFoul = () => {
        v.foulFell?.(foul);
        carryOn(text.calls.foulDropped);
      };
      return;
    }
    this.after(o.path ? 0.5 : 0, () => carryOn(this.explain(o, action, pitch)));
  }
  /** Rates a swing the person made. Returns whether there was one that connected. */
  private showRating({ ball, path }: PitchOutcome, action: BatterAction) {
    const v = this.view!;
    if (v.role !== 'bat' || v.auto || action.type !== 'swing') return false;
    const rating = ball ? rate(ball.quality!) : null;
    v.onSwing?.(rating);
    if (!rating) return false;
    const at = path!.at(0);
    const p = project(at.x, at.y, at.z);
    this.struck = { rating, at: p, age: 0 };
    this.output.rated({ rating, hint: hintFor(ball!), ...p });
    sound.play(({ ok: 'batOk', good: 'bat', excellent: 'batExcellent', perfect: 'batPerfect' } as const)[rating], clamp(ball!.speed / 80, 0.5, 1.2));
    if (rating === 'perfect' || rating === 'excellent') this.glad = life.glad;
    if (rating === 'perfect' && !isCalm()) {
      this.freeze = tuning.ratings.freeze;
      this.cameras.main.shake(140, 0.005);
    }
    return true;
  }
  private explain(o: PitchOutcome, action: BatterAction, pitch: Pitch) {
    if (this.view!.role === 'pitch') {
      const why = o.call === 'ball' ? whyBall(pitch) : null;
      const { min, max } = rules.pitch.arcFeet;
      return why ? put(text.missedPlate[why], { min: `${min}`, max: `${max}` }) : '';
    }
    if (o.call !== 'swingingStrike') return '';
    if (action.type !== 'swing') return text.missed.bunt;
    const off = action.tapTime + tuning.swing.delay - pitch.duration;
    if (Math.abs(off) <= timingWindow(this.view!.atBat.batter.contact, this.view!.atBat.timingScale)) return text.missed.aim;
    return off < 0 ? text.missed.early : text.missed.late;
  }

  private startPlay(play: LivePlay) {
    this.play = play;
    this.phase = 'play';
    this.clock = 0;
    this.pitch = null;
    this.landed = false;
    this.trail = [];
    this.motion = new Motion(play);
    this.gone = [];
    this.ended = null;
    this.signal = null;
    // Nobody needs the poses from before the hit any more.
    this.people.forget(When.Later);
    this.rehearse(play);
    const { onDeck } = this.view!;
    if (onDeck) this.paintBatter(onDeck.id, When.Later);
    const { role, auto } = this.view!;
    this.pace = new Pace(role === 'pitch' && !auto ? flow.pace.fielding : flow.pace.running);
    this.output.clearCall();
  }
  private runPlay(dt: number) {
    const play = this.play!;
    if (this.clock >= CUT) this.chooseCamera(play, dt);
    if (play.over && !play.goingBack) {
      // The ball comes back in while the result is up
      const left = dt * this.pace.toward(flow.pace.running, dt);
      if (play.unwind(left)) this.motion!.advance(left);
      return;
    }
    const { role, auto } = this.view!;
    const waiting = role === 'pitch' && !auto;
    const drifting = waiting && play.slow && play.ball.mode === 'hit' && play.meetTime - play.t < traitTuning.slowMotion.lead;
    const slow = drifting ? traitTuning.slowMotion.playPace : waiting ? flow.pace.fielding : flow.pace.running;
    const [outs, dropped, over, caught] = [play.outs.length, play.dropped, play.over, play.caught];
    const were = play.runners.map((r) => ({ touched: r.touched, home: r.home, out: r.out }));
    // Only ever sped up when there is nothing left to decide, and never to hurry a foul or people going back after a catch.
    const dead = auto ? play.t > flow.pace.fastAfter : !play.undecided && !play.caught && !play.foul;
    const passed = dt * this.pace.toward(dead ? flow.pace.fast : slow, dt);
    play.advance(passed);
    this.motion!.advance(passed);
    if (play.resting) play.wrapUp();
    if (play.outs.length > outs) sound.play(play.outs.at(-1)!.how === 'caught' ? 'catch' : 'out');
    this.callIt(play, were);
    if (play.over && !over) this.ended = 0;
    if (play.dropped && !dropped) sound.play('drop');
    this.kickUpDust(play, dt);
    if (over) return;
    if (play.caught && !caught) this.view!.onCatch?.(play);
    const settled = this.view!.nets && (play.caught || play.dropped || play.t > play.meetTime + 0.35);
    if (settled) this.phase = 'idle';
    if (!play.over && !settled) return;
    if (play.foul && !play.caught) this.afterFoul!();
    else this.view!.onEnd({ result: 'play', play, rating: this.struck?.rating });
  }
  private signals(pose: 'signalOut' | 'signalSafe') {
    this.signal = { pose, left: moments.umpire };
  }
  /** Says what has just happened, where it happened, the moment it does. */
  private callIt(play: LivePlay, were: { touched: number; home: boolean; out: boolean }[]) {
    if (this.view!.nets) return;
    play.runners.forEach((r, i) => {
      const was = were[i];
      const out = r.out && !was.out ? play.outs.find((o) => o.player === r.player.id) : null;
      if (out) {
        this.gone[i] = 0;
        this.signals('signalOut');
        // A catch stops play, and is called in full at once.
        if (out.how === 'caught') return;
        const [x, y] = baseSpot(out.base);
        this.shouts.add(text.shout.out, x, y, 'out');
        this.effects.puff(x, y, hex(parkArt(this.venue).dirt[3]), 7, 1.1);
        return;
      }
      if (r.home && !was.home) {
        this.gone[i] = 0;
        this.glad = life.glad;
        this.shouts.add(text.shout.home, 0, 0, 'safe');
        sound.play('home');
        return;
      }
      // Only worth shouting if the ball was nearly there
      const { ball } = play;
      if (r.touched > was.touched && !play.caught && ball.mode === 'moving' && ball.to === r.touched && ball.arrive - play.t < moments.close) {
        const [x, y] = baseSpot(r.touched);
        this.shouts.add(text.shout.safe, x, y, 'safe');
        this.signals('signalSafe');
        this.glad = life.glad;
        sound.play('safe');
      }
    });
  }
  /** Cuts to the field, then follows the ball and whoever is running. */
  private chooseCamera(play: LivePlay, dt: number) {
    const cut = this.cam === BATTING;
    if (cut) {
      this.output.cut();
      this.setView(FIELDING);
    }
    if (!this.watching) {
      if (!this.textures.exists('park-close')) return;
      const { role, auto } = this.view!;
      this.watching = new Follow(play, this.motion!, isCalm(), role === 'pitch' && !auto, cut);
      this.showView(CLOSE);
    }
    const high = this.view!.role === 'pitch' && !this.view!.auto && play.path.hang > 1.4;
    this.watching.advance(play, this.motion!, high && (play.canCatch() || (play.caught && play.t < play.meetTime + 0.45)), dt);
  }
  private kickUpDust(play: LivePlay, dt: number) {
    const earth = hex(parkArt(this.venue).dirt[3]);
    if (!this.landed && play.t >= play.path.hang && play.ball.mode === 'hit') {
      this.landed = true;
      const p = play.path.at(play.path.hang);
      this.effects.puff(p.x, p.y, earth, 9, 1.4);
      sound.play('bounce', 0.6);
    }
    this.stepTimer += dt;
    if (this.stepTimer < 0.11) return;
    this.stepTimer = 0;
    for (const r of play.runners) if (!r.out && !r.home && r.at !== r.target) {
      const p = this.motion!.runners[play.runners.indexOf(r)];
      this.effects.puff(p.x, p.y, earth);
    }
  }

  // What the thumb can do right now

  private controlMode(): ControlMode {
    const v = this.view;
    if (!v || v.auto || this.phase === 'idle') return { kind: 'none' };
    if (this.phase === 'play') return this.playControls(this.play!, v.role);
    if (v.role === 'pitch') {
      if (this.phase !== 'ready') return { kind: 'none' };
      return { kind: 'button', look: 'pitch', label: 'PITCH', note: !overPlate(this.target) ? text.pitching.off : this.meterStart === null ? text.pitching.hold : text.pitching.letGo };
    }
    return this.bunting
      ? { kind: 'button', look: 'bunt', label: 'BUNT', note: 'Drag to aim' }
      : { kind: 'button', look: 'swing', label: 'SWING', note: 'Hold early to bunt' };
  }
  private playControls(play: LivePlay, role: Role): ControlMode {
    if (play.over || this.cam === BATTING) return { kind: 'none' };
    if (role === 'pitch') {
      if (this.view!.nets) return play.canCatch() ? CATCH : { kind: 'none' };
      if (!play.undecided) return { kind: 'none' };
      // Nobody can be thrown out on a foul, so all there is to do is catch it.
      if (play.foul) return play.canCatch() ? CATCH : { kind: 'none' };
      const heading = play.headedFor;
      const choices = [2, 3, 1, 4].map((base): Choice => ({
        key: String(base),
        label: `${heading.has(base) ? '* ' : ''}${text.bases[base]}`,
        note: play.chosen === base && play.worthThrowing(base) ? 'Next' : '',
        tone: heading.has(base) ? 'target' : play.worthThrowing(base) ? 'plain' : 'off',
        chosen: play.chosen === base && play.worthThrowing(base),
      }));
      return { kind: 'choices', layout: 'bases', choices, catching: play.canCatch() };
    }
    if (play.t < 0.4 || play.foul || !play.undecided) return { kind: 'none' };
    const choices = play.runners
      .filter((r) => !r.out && !r.home)
      .sort((a, b) => b.start - a.start)
      .map((r): Choice => {
        const stay = play.staying(r);
        if (stay) return { key: r.player.id, label: r.player.name, note: text.staying[stay], tone: 'off' };
        const risk = play.risk(r);
        const spare = play.advice(r);
        const words = spare === null ? text.risk[risk] : text.advice[spare < 0 ? 'out' : 'in'].replace('{n}', Math.min(9.9, Math.abs(spare)).toFixed(1));
        return { key: r.player.id, label: r.player.name, note: `${text.bases[play.nextBase(r)!]}: ${words}`, tone: risk };
      });
    return choices.some((c) => c.tone !== 'off') ? { kind: 'choices', layout: 'runners', choices } : { kind: 'none' };
  }

  // Drawing

  private showView(cam: Camera) {
    this.cam = cam;
    const key = cam === BATTING ? 'park-bat' : cam === CLOSE ? 'park-close' : 'park-field';
    if (this.textures.exists(key)) this.park.setTexture(key);
  }
  /** Cuts between views and puts everyone back in position. */
  private setView(cam: Camera) {
    this.showView(cam);
    this.watching = null;
    this.trail = [];
    this.effects.clear();
    this.shouts.clear();
    this.batter.setVisible(false);
    for (const r of this.runners) r.setVisible(false);
  }

  private draw() {
    const g = this.shapes.clear();
    this.shade.clear();
    const { cam } = this;
    // Stretched only for the moment between turning the phone and the new picture arriving
    const full = [this.scale.width * cam.zoom, this.scale.height * cam.zoom];
    this.park.setPosition(-Math.round(cam.panX * cam.zoom * stage.detail), -Math.round(cam.panY * cam.zoom * stage.detail));
    if (Math.abs(this.park.width - full[0]) > 3 || Math.abs(this.park.height - full[1]) > 3) this.park.setDisplaySize(full[0], full[1]);
    else this.park.setScale(1);
    const fade = (from: number, to: number) => Math.round(from + (to - from) * this.progress);
    this.dusk.setFillStyle((fade(255, 196) << 16) | (fade(255, 186) << 8) | fade(255, 226));

    if (cam !== BATTING) {
      if (this.play) this.drawPlay(g, this.play);
      else if (this.together) this.drawTogether(this.together);
      else this.standAround();
    } else this.drawAtBat(g);
    this.drawUmpire();
    this.drawBench();
    this.drawSnack(cam);
    this.around.draw(cam, this.venue, this.park.visible, this.phase === 'flight' || this.phase === 'play');
    this.effects.draw(g, cam);
    this.shouts.draw(cam);
  }
  private drawUmpire() {
    const [x, y] = moments.umpireAt;
    if (this.together || this.view?.nets || !this.park.visible) return void this.umpire.setVisible(false);
    // Side on to the plate, so a signal shows from the front as well as behind
    this.showPerson(this.umpire, x, y, this.signal?.pose ?? (this.phase === 'idle' ? 'rest' : 'umpire'), 0, UMPIRE, UMPIRE, 1, When.Soon);
  }
  /** Small, but the right colours, on our side of the cool box. */
  private drawSnack(cam: Camera) {
    if (!this.snack || !this.park.visible || this.together || this.view?.nets) return;
    const { pack: [body, band], cans } = this.snack;
    const { x, y, scale: k } = project(-10.9, 2.7, 0, cam);
    const g = this.shade;
    const ink = (hex: string, dim = 1) => {
      const c = Phaser.Display.Color.HexStringToColor(hex);
      return Phaser.Display.Color.GetColor(c.red * dim, c.green * dim, c.blue * dim);
    };
    const box = (left: number, up: number, w: number, h: number, colour: number) => g.fillStyle(colour).fillRect(x + left * k, y - (up + h) * k, w * k, h * k);
    g.fillStyle(0x181a2c, 0.38).fillRect(x - 1.2 * k, y - 0.1 * k, 1.9 * k, 0.25 * k);
    if (cans) for (const [i, at] of [-0.75, -0.15, 0.45].entries()) {
      box(at, 0, 0.48, 0.85, ink(i === 1 ? band : body));
      box(at + 0.36, 0, 0.12, 0.85, ink(i === 1 ? band : body, 0.7));
      box(at + 0.05, 0.85, 0.38, 0.08, ink('#C5CADB'));
    } else for (const at of [-0.95, -0.1]) {
      box(at, 0, 0.78, 1.15, ink(body));
      box(at + 0.62, 0, 0.16, 1.15, ink(body, 0.72));
      box(at, 0.4, 0.78, 0.36, ink(band));
      box(at, 1.08, 0.78, 0.1, ink(body, 0.6));
    }
  }
  /** Whoever is batting soon, by the bags. They are drawn last of all, so they never hold up anyone in the game. */
  private drawBench() {
    const { view } = this;
    this.bench.forEach((image, i) => {
      const who = this.together || view?.nets ? null : view?.bench?.[i];
      if (!who) return void image.setVisible(false);
      const [x, y] = life.benchAt[i];
      this.showPerson(image, x, y, this.glad > 0 ? this.pleased(i, this.glad) : i % 2 ? 'stand' : 'rest', facing(-x, 30 - y), this.side, who.id, 1, When.Later);
    });
  }
  /** Jumping about in the middle, or two lines shaking hands. */
  private drawTogether({ won, people, age }: NonNullable<FieldScene['together']>) {
    const everyone = [...Object.values(this.fielders), ...this.runners];
    everyone.forEach((image, i) => {
      const who = people[i];
      if (!who) return void image.setVisible(false);
      const settle = isCalm() ? 1 : 1 - (1 - clamp(age / 0.7, 0, 1)) ** 2;
      if (won === 'us') {
        // A loose bunch, two deep, closing in
        const back = i % 2;
        const across = (i - (people.length - 1) / 2) * 4.3;
        const x = across * (1.5 - settle * 0.5);
        this.showPerson(image, x, 42 + back * 6 + Math.abs(across) * 0.12, this.pleased(i, age), 0, who.side, who.id);
        return;
      }
      const ours = who.side === 'us';
      const n = people.filter((p) => p.side === who.side).indexOf(who);
      // Our side faces us, across from theirs
      const pose = settle < 1 ? 'stand' : (n + Math.floor(age * 1.6)) % 3 ? 'stand' : 'offer';
      this.showPerson(image, (n - 2.5) * 7, ours ? 47 + (1 - settle) * 5 : 38 - (1 - settle) * 5, pose, ours ? 0 : WAYS / 2, who.side, who.id);
    });
  }
  /** Up and down, everyone in their own time. With less movement, arms stay up. */
  private pleased(who: number, age: number): PersonPose {
    return isCalm() || ((age + who * 0.137) * HOPS) % 1 < 0.55 ? 'cheer' : 'hop';
  }
  /** Facing the plate, or the pitcher for anyone at it. */
  private toPlate = (x: number, y: number) => (y < 3 ? WAYS / 2 : facing(-x, -y));
  private get fieldingSide(): Side {
    return this.side === 'us' ? 'them' : 'us';
  }
  /** Everyone in position, as they are before a pitch. */
  private standAround() {
    for (const pos of POSITIONS) {
      const [x, y] = (this.view?.positions ?? matchTuning.alignments[0].positions)[pos];
      // In the batting view the catcher would be standing on the camera.
      if (this.cam === BATTING && pos === 'C') this.fielders.C.setVisible(false);
      else this.showPerson(this.fielders[pos], x, y, this.phase !== 'idle' && INFIELD.includes(pos) && pos !== 'P' ? 'crouch' : 'stand', this.toPlate(x, y), this.fieldingSide, this.names[pos]);
    }
  }
  private drawAtBat(g: Graphics) {
    this.standAround();
    if (!this.view) return;
    this.poseBatter();
    this.posePitcher();
    if (!this.play) this.view.on.forEach((who, i) => {
      const [x, y] = baseSpot(i + 1);
      if (who) this.showPerson(this.runners[i], x, y, 'stand', this.toPlate(x, y), this.side, who.id);
    });
    const { role, auto } = this.view;
    const live = this.phase === 'ready' || this.phase === 'flight';
    if (role === 'bat' && !auto && live) this.drawAim(g);
    else if (live) this.drawZone(g);
    if (live && role === 'pitch' && !auto) this.drawTarget(g);
    if (this.phase === 'ready' && role === 'pitch' && !auto) this.drawMeter(g);
    if (this.phase === 'flight' && this.pitch) this.drawBall(g, pitchPosition(this.pitch, Math.min(this.clock, this.pitch.duration)));
    const path = this.play?.path ?? (this.phase === 'afterPitch' ? this.outcome?.path : null);
    if (path) {
      const p = path.at(this.clock);
      if (p.y > -8) this.drawBall(g, p);
      if (this.struck) {
        const { at, rating, age } = this.struck;
        if (isCalm() || age < BURST) drawBurst(g, at.x, at.y, rating, age, isCalm());
      } else if (this.clock < 0.09) this.drawFlash(g, path.at(0));
    }
  }
  private drawFlash(g: Graphics, at: { x: number; y: number; z: number }) {
    const p = project(at.x, at.y, at.z);
    const r = 7 + this.clock * 170;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      g.lineStyle(i % 2 ? 1 : 2, i % 2 ? 0xffd75e : 0xffffff, 1).lineBetween(p.x + Math.cos(a) * r * 0.4, p.y + Math.sin(a) * r * 0.4, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
    }
  }
  /** Which picture of the batter goes with this moment. */
  private batterPose(): BatterPose {
    const { delay } = tuning.swing;
    const at = <F extends keyof typeof FILM>(film: F, share: number) => `${film as string}${Math.round(clamp(share, 0, 1) * (FILM[film] - 1))}` as BatterPose;
    if (this.squared > 0) return at('bunt', this.squared);
    if (this.tapTime !== null) {
      const since = this.phase === 'flight' ? this.clock - this.tapTime - delay : this.clock;
      return since < 0 ? at('hit', 1 + since / delay) : at('through', since / SWING.through);
    }
    // Weight goes back as the ball comes down.
    const left = this.phase === 'flight' && this.pitch ? this.pitch.duration - this.clock : Infinity;
    if (left < SWING.load + SWING.before) return at('load', (SWING.load + SWING.before - left) / SWING.load);
    if (this.phase === 'afterPitch') return at('load', 1 - this.clock / SWING.load);
    return at('ready', isCalm() ? 0 : 0.5 - 0.5 * Math.cos((this.clock / SWING.sway) * Math.PI * 2));
  }
  private poseBatter() {
    const { id } = this.view!.batter;
    const pose = this.batterPose();
    let key = this.swing(id, pose, When.Now);
    // Until it is drawn, the nearest moment of the same movement will do.
    const [film, n] = [pose.slice(0, -1) as keyof typeof FILM, Number(pose.at(-1))];
    for (let off = 1; !key && off < FILM[film]; off++) for (const i of [n - off, n + off]) if (!key && i >= 0 && i < FILM[film]) key = this.swing(id, `${film}${i}` as BatterPose, When.Soon);
    key ??= this.swing(id, 'ready0', When.Now);
    this.shadow(-3.1, 0.2, 5.8);
    if (!key) return void this.batter.setVisible(false);
    const size = this.batterSize();
    const foot = project(-3.1, 0.2, 0);
    this.batter.setTexture(key).setDisplayOrigin(Math.round(BATTER_BOX.left * size), Math.round(BATTER_BOX.up * size)).setVisible(true);
    this.batter.setPosition(Math.round(foot.x * stage.detail), Math.round(foot.y * stage.detail));
  }
  private posePitcher() {
    const byHand = this.meterStart !== null;
    const since = byHand ? this.clock - this.meterStart! : this.view?.role === 'bat' ? this.clock - (flow.readyTime - WIND_UP) : -1;
    const pose = this.phase === 'ready' && since >= 0 ? (since < 0.12 ? 'draw' : 'windup')
      : this.phase === 'flight' ? during(this.clock, [[0.07, 'sling'], [0.34, 'release'], [0.52, 'recover']] as const) : null;
    const [x, y] = matchTuning.alignments[0].positions.P;
    if (pose) this.showPerson(this.fielders.P, x, y, pose, 0, this.fieldingSide, this.names.P);
  }

  private drawZone(g: Graphics) {
    const z = tuning.strikeZone;
    const tl = project(-z.halfWidth, 0, z.shoulder);
    const br = project(z.halfWidth, 0, z.knee);
    g.lineStyle(0.6, 0xffffff, 0.55).strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
  }
  private ring(g: Graphics, x: number, y: number, r: number, colour = 0xffffff) {
    g.lineStyle(2.4, 0x20242f, 0.55).strokeCircle(x, y, r);
    g.lineStyle(1.1, colour, 1).strokeCircle(x, y, r);
  }
  private drawAim(g: Graphics) {
    const { atBat } = this.view!;
    this.drawZone(g);
    const pitch = this.phase === 'flight' ? this.pitch : null;
    const flagged = pitch && !pitch.strike && this.clock >= atBat.flagTime(pitch);
    const readable = pitch && (flagged || this.clock >= pitch.readAt);
    if (this.bunting) this.drawBuntLine(g, readable ? pitch : null);

    const a = project(this.aim.x, 0, this.aim.h);
    this.ring(g, a.x, a.y, Math.round(aimRadius(atBat.batter.contact) * a.scale * 0.62), 0xffd75e);
    g.fillStyle(0xffd75e, 1).fillRect(Math.round(a.x) - 1, Math.round(a.y) - 1, 2, 2);
    if (this.glimpse) {
      const m = project(this.glimpse.x, 0, this.glimpse.h);
      g.lineStyle(1, 0xffffff, 0.75).strokeCircle(m.x, m.y, 5);
    }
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
  /** Where the pitch is aimed. Over the plate it is a whole ring; off the plate it breaks up around a cross. */
  private drawTarget(g: Graphics) {
    const p = project(this.target, 0, MIDDLE.h);
    const foot = project(this.target, 0, 0);
    const over = overPlate(this.target);
    const colour = over ? 0xffd75e : 0x8fd0ff;
    for (const [w, col] of [[3.4, 0x20242f], [1.6, colour]]) {
      g.lineStyle(w, col, 1);
      if (over) g.strokeCircle(p.x, p.y, 7);
      else {
        for (let i = 0; i < 4; i++) g.beginPath().arc(p.x, p.y, 8, (i * Math.PI) / 2 - 0.4, (i * Math.PI) / 2 + 0.4).strokePath();
        g.lineBetween(p.x - 3.5, p.y - 3.5, p.x + 3.5, p.y + 3.5).lineBetween(p.x + 3.5, p.y - 3.5, p.x - 3.5, p.y + 3.5);
      }
    }
    if (over) g.fillStyle(colour, 1).fillRect(p.x - 1, p.y - 1, 2, 2);
    // An arrow by the plate, so the side is clear at a glance.
    for (const [r, col] of [[5, 0x20242f], [3.4, colour]]) g.fillStyle(col, 1).fillTriangle(foot.x - r, foot.y + 9, foot.x + r, foot.y + 9, foot.x, foot.y + 9 - r * 1.4);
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
    const { min, max } = rules.pitch.arcFeet;
    const [from, to] = this.gold;
    g.fillStyle(0x20242f, 1).fillRect(x - 2, top - 2, width + 4, height + 4);
    g.fillStyle(0x5a6178, 1).fillRect(x, top, width, height);
    g.fillStyle(0xd9dcea, 1).fillRect(x, y(max), width, y(min) - y(max));
    g.fillStyle(0xffb52e, 1).fillRect(x, y(to), width, y(from) - y(to));
    // Notches mark the gold band without relying on colour.
    for (const edge of [from, to]) g.fillStyle(0x20242f, 1).fillRect(x - 5, y(edge), width + 10, 1);
    const at = y(this.meterApex());
    g.fillStyle(0x20242f, 1).fillRect(x - 5, at - 2, width + 10, 5);
    g.fillStyle(0xffffff, 1).fillRect(x - 4, at - 1, width + 8, 3);
  }

  /** Which picture of a run, from how far they have gone, or null if they are as good as standing still. */
  private stride(m: Mover): PersonPose | null {
    if (m.speed < 1.2) return null;
    if (m.speed < 4.5) return 'setoff';
    return `run${Math.floor((m.run / flow.motion.strideFeet) * RUN_FRAMES) % RUN_FRAMES}` as PersonPose;
  }
  /** Picking it up, standing, stepping and letting it go. */
  private handling(play: LivePlay, pos: Position): PersonPose | null {
    const { ball } = play;
    if (play.caught && pos === play.chaser && play.t < play.meetTime + 0.35) return 'reach';
    if (ball.mode === 'moving' && !ball.carried) {
      if (ball.from === pos) return during(play.t - ball.start, [[0.04, 'whip'], [0.13, 'throw'], [0.32, 'follow'], [0.44, 'ease']] as const);
      const left = ball.arrive - play.t;
      return ball.by !== pos || left > 0.42 ? null : left > 0.3 ? 'offer' : 'receive';
    }
    if (ball.mode === 'held' && ball.by === pos) {
      const left = ball.readyAt - play.t;
      if (ball.base === 0 && !play.caught) {
        if (left > 0.26) return 'gather';
        if (left > 0.18) return 'lift';
      }
      if (left > 0.1) return ball.base ? 'receive' : 'rise';
      if (left > 0.04) return ball.base ? 'offer' : 'wind';
      return play.over ? null : play.chosen !== null || left > 0 ? 'cock' : 'rise';
    }
    if (ball.mode !== 'hit' || pos !== play.chaser) return null;
    // Down to it as it arrives, or up for it
    const until = play.meetTime - play.t;
    return play.catchable ? (until < 0.12 ? 'reach' : until < 0.26 ? 'raise' : null) : until < 0.14 ? 'gather' : until < 0.24 ? 'stoop' : null;
  }
  /** The nearest of the eight ways to face, staying with the last one until it is clearly wrong. */
  private turning(image: Phaser.GameObjects.Image, dx: number, dy: number) {
    const last = this.ways.get(image);
    const way = facing(dx, dy);
    if (last === undefined || last === way) return way;
    const turn = (Math.atan2(dx, -dy) / (Math.PI * 2)) * WAYS - last;
    return Math.abs(turn - Math.round(turn / WAYS) * WAYS) < 0.65 ? last : way;
  }
  /** Where a fielder is looking: at their throw, along their run, or at the ball. */
  private wayOf(play: LivePlay, pos: Position, m: Mover, doing: PersonPose | null, running: boolean) {
    const { ball } = play;
    const image = this.fielders[pos];
    const to = ball.mode === 'moving' && !ball.carried && ball.from === pos ? ball.to : ball.mode === 'held' && ball.by === pos ? play.chosen : null;
    if (doing && to !== null) {
      const [x, y] = baseSpot(to);
      if (Math.hypot(x - m.x, y - m.y) > 2) return this.turning(image, x - m.x, y - m.y);
    }
    if (running && !doing) return this.turning(image, m.vx, m.vy);
    const at = play.between().ball;
    if (ball.mode === 'held' && ball.by === pos) return this.ways.get(image) ?? 0;
    return Math.hypot(at.x - m.x, at.y - m.y) > 3 ? this.turning(image, at.x - m.x, at.y - m.y) : (this.ways.get(image) ?? 0);
  }
  private drawPlay(g: Graphics, play: LivePlay) {
    const motion = this.motion!;
    for (const pos of POSITIONS) {
      const m = motion.fielders[pos];
      const doing = this.handling(play, pos) ?? (this.isPleased(play, pos) ? this.pleased(POSITIONS.indexOf(pos), this.ended!) : null);
      const stride = this.stride(m);
      const pose = doing ?? stride ?? (play.t < 0.5 && INFIELD.includes(pos) ? 'crouch' : 'stand');
      this.showPerson(this.fielders[pos], m.x, m.y, pose, this.wayOf(play, pos, m, doing, !!stride), this.fieldingSide, this.names[pos]);
    }
    this.runners.forEach((image, i) => {
      const r = play.runners[i];
      // While a high ball could still be caught, anyone who has got home may have to go back.
      const waiting = play.catchable && play.ball.mode === 'hit';
      if (!r) return void image.setVisible(false);
      const age = this.gone[i] ?? 0;
      if (r.out || (r.home && !waiting && !play.caught)) return this.drawLeaving(image, i, r.out, age, r.player.id);
      const m = motion.runners[i];
      const stride = this.stride(m);
      this.showPerson(image, m.x, m.y, stride ?? 'stand', stride ? this.turning(image, m.vx, m.vy) : this.toPlate(m.x, m.y), this.side, r.player.id);
    });
    if (play.chosen !== null && play.undecided && play.worthThrowing(play.chosen)) this.markBase(g, play.chosen);
    this.drawBall(g, play.between().ball);
    if (play.canCatch() && !this.view!.auto) {
      const spot = play.path.at(play.meetTime);
      const p = project(spot.x, spot.y, spot.z, this.cam);
      this.ring(g, p.x, p.y, 6 * this.cam.zoom, 0xffd75e);
      this.ring(g, p.x, p.y, 6 * this.cam.zoom + clamp(play.meetTime - play.t, 0, 3) * 26);
    }
  }
  /** Whoever got an out, and whoever is near them, for as long as it is still sinking in. */
  private isPleased(play: LivePlay, pos: Position) {
    if (this.ended === null || !play.outs.length || !this.motion) return false;
    const by = play.caught ? play.chaser : play.ball.mode === 'held' ? play.ball.by : null;
    if (!by) return false;
    const [a, b] = [this.motion.fielders[pos], this.motion.fielders[by]];
    return Math.hypot(a.x - b.x, a.y - b.y) < 62;
  }
  /** Out, and walking off, or home, and off to the bags with their arms up. */
  private drawLeaving(image: Phaser.GameObjects.Image, i: number, out: boolean, age: number, id: string) {
    const m = this.motion!.runners[i];
    if (out) {
      const fade = 1 - clamp((age - moments.leave * 0.5) / (moments.leave * 0.5), 0, 1);
      if (!fade) return void image.setVisible(false);
      return this.showPerson(image, m.x, m.y, 'rest', this.ways.get(image) ?? 0, this.side, id, fade);
    }
    const there = isCalm() ? 1 : clamp(age / moments.leave, 0, 1);
    const x = -(5.5 + i * 2.6) * there;
    const pose = there < 1 ? (`run${Math.floor(((age * 14) / flow.motion.strideFeet) * RUN_FRAMES) % RUN_FRAMES}` as PersonPose) : this.pleased(i, age);
    this.showPerson(image, x, 0.8 * there, pose, there < 1 ? facing(-1, 0) : 0, this.side, id);
  }
  /** An arrow over the base the next throw is going to. */
  private markBase(g: Graphics, base: number) {
    const [x, y] = baseSpot(base);
    const p = project(x, y, 0, this.cam);
    const top = p.y - 10 * p.scale - (isCalm() ? 0 : Math.abs(Math.sin(this.clock * 5)) * 3);
    for (const [size, col] of [[7, 0x20242f], [5, 0xffd75e]]) g.fillStyle(col, 1).fillTriangle(p.x - size, top - size, p.x + size, top - size, p.x, top + size);
    this.ring(g, p.x, p.y, 7, 0xffd75e);
  }
  private drawBall(g: Graphics, at: { x: number; y: number; z: number }) {
    const shadow = project(at.x, at.y, 0, this.cam);
    const p = project(at.x, at.y, at.z, this.cam);
    const r = Math.max(this.cam === BATTING ? 1.8 : 1.7 * this.cam.zoom, 0.27 * p.scale);
    if (p.y < -r) {
      // Above the top of the screen: an arrow keeps track of it.
      for (const [size, col] of [[6, 0x20242f], [4, 0xf4f06a]]) g.fillStyle(col, 1).fillTriangle(p.x, 6 - size, p.x - size, 6 + size, p.x + size, 6 + size);
      return;
    }
    if (!this.paused) this.trail = [...this.trail.slice(-6), at];
    this.trail.forEach((t, i) => {
      const q = project(t.x, t.y, t.z, this.cam);
      g.fillStyle(0xfff6b0, 0.07 + i * 0.05).fillCircle(q.x, q.y, r * (0.4 + i * 0.09));
    });
    g.fillStyle(0x181a2c, 0.6).fillEllipse(shadow.x, shadow.y, r * 2.8, Math.max(1.6, r));
    // A soft dark edge, then a hard one, so it stands out on pale clay as well as grass.
    g.fillStyle(0x181a2c, 0.35).fillCircle(p.x, p.y, r + 2);
    g.fillStyle(0x23240f, 1).fillCircle(p.x, p.y, r + 1);
    g.fillStyle(0xdde03a, 1).fillCircle(p.x, p.y, r);
    g.fillStyle(0xfbf59a, 1).fillCircle(p.x + r * 0.25, p.y - r * 0.25, r * 0.6);
    if (r > 3) for (let i = -2; i <= 2; i++) g.fillStyle(0xc52f2f, 1).fillRect(p.x - r * 0.5 + Math.abs(i) * r * 0.12, p.y + i * r * 0.28, 0.6, 0.6);
  }
}
