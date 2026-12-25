import { Brush, clamp, hash, mix, noise, rgb, step, type Rgb } from './paint';
import { evening } from './group';
import { drawArty, drawPerson, POSES, type Kit, type Look, type Pose } from './people';
import { between } from './pose';
import type { Size } from './shopfront';

/** Who is outside tonight. Whoever is singing comes first among ours. */
export interface Crowd { ours: { kit: Kit; looks: Look[] }; theirs: { kit: Kit; looks: Look[] }; mascot: boolean }
/** A picture to lay over the pub, at a place in art pixels. */
export interface Cut { x: number; y: number; w: number; h: number; data: Uint8ClampedArray<ArrayBuffer> }
/** Someone who moves: one picture for each part of a round of beats. */
export interface Mover {
  beats: number;
  frames: Cut[];
  /** For a turn at the microphone, the crowd has more in it the better it goes: nodding, clapping, then arms in the air. */
  levels?: Cut[][];
  /** How the singer ends. */
  finish?: Cut;
}
/** Somebody has the microphone. arty is the mascot, and anyone else comes first among ours. */
export interface OnStage { arty: boolean }
export interface Karaoke {
  /** From the back to the front. */
  movers: Mover[];
  /** The speakers, and whatever else stands in front of everybody. */
  front: Cut;
  /** The light of the rings, to be laid on as brightly as the music wants. */
  rings: { top: Cut; bottom: Cut }[];
}

const INK = rgb('#1B1B1E');
const BLUE = rgb('#0EC0F0');
const PURPLE = rgb('#B91EEC');
const SPEAKER = { wide: 30, high: 45 };
/** Where the equipment goes, in game pixels: always bottom left, as the buttons are bottom right. */
export function speakerSpots({ width: W, height: H }: Size) {
  const middle = 54 + Math.max(0, W - 320) * 0.12;
  const foot = H - 7;
  return {
    middle,
    foot,
    speakers: [-42, 12].map((dx) => ({ left: middle + dx, top: foot - SPEAKER.high, width: SPEAKER.wide, height: SPEAKER.high })),
    singer: { left: middle - 11, top: foot - 82, width: 22, height: 75 },
    /** The part of the picture that moves, right up to the last note. */
    moving: { left: 0, top: H - 148, width: middle + 132, height: 148 },
  };
}

const cut = (b: Brush, x: number, y: number): Cut => ({ x, y, w: b.w, h: b.h, data: b.data as Uint8ClampedArray<ArrayBuffer> });

const LOOSE: Pose = { ...POSES.stand, glove: false, mood: 'grin' };
const LIME = '#A6E22E';
/** One hand on the microphone and the other in the air. */
const SING: Pose = {
  ...LOOSE, mood: 'laugh', holds: ['mic', undefined], does: [undefined, 'point'],
  hip: [0, 0, 3.1], nod: -0.12, cock: 0.05,
  hands: [[0.34, 0.86, 4.86], [-1.2, 0.3, 6.5]], elbows: [[1, -0.1, -0.7], [-1, 0.1, -0.3]],
  feet: [[0.52, 0.1, 0.29], [-0.5, 0, 0.29]],
};
const SINGING: Pose[] = [
  SING,
  { ...SING, hip: [0.12, -0.12, 2.86], tilt: 0.1, nod: 0.02, chest: 0.12, hands: [[0.44, 0.86, 4.6], [-1.25, 0.5, 5.7]] },
  { ...SING, hip: [-0.06, 0, 3.1], tilt: -0.05, chest: -0.12, cock: -0.08, hands: [[0.28, 0.86, 4.88], [-0.75, 0.4, 6.75]] },
  { ...SING, hip: [-0.14, -0.12, 2.86], tilt: -0.12, nod: 0.04, hands: [[0.24, 0.86, 4.6], [-1.45, 0.55, 5.5]] },
];
const HANDS_UP: Pose[] = [
  { ...POSES.cheer, mood: 'laugh' },
  { ...POSES.cheer, mood: 'laugh', hip: [0.12, -0.1, 2.9], tilt: 0.09, hands: [[1.5, 0.4, 5.9], [-0.9, 0.4, 6.1]] },
  { ...POSES.cheer, mood: 'laugh' },
  { ...POSES.cheer, mood: 'laugh', hip: [-0.12, -0.1, 2.9], tilt: -0.09, hands: [[0.9, 0.4, 6.1], [-1.5, 0.4, 5.9]] },
];
const CLAP: Pose[] = [
  { ...LOOSE, mood: 'laugh', hands: [[0.12, 1.0, 4.7], [-0.12, 1.0, 4.7]], elbows: [[1, -0.2, -0.5], [-1, -0.2, -0.5]], fingers: [[-0.1, 0.5, 1], [0.1, 0.5, 1]] },
  { ...LOOSE, mood: 'laugh', hip: [0, -0.08, 2.95], tilt: 0.05, hands: [[0.6, 0.9, 4.5], [-0.6, 0.9, 4.5]], elbows: [[1, -0.2, -0.5], [-1, -0.2, -0.5]], fingers: [[-0.1, 0.5, 1], [0.1, 0.5, 1]] },
];
/** Standing about, facing a bit to one side. A pint only ever goes to someone made up. */
const chat = (turn: number, o: Partial<Pose> = {}): Pose => ({ ...LOOSE, face: turn, ...o });
const PINT: Partial<Pose> = { holds: ['pint', undefined], hands: [[0.62, 0.85, 4.2], [-0.8, 0.2, 3]], elbows: [[0.8, -0.8, -0.3], [-0.5, -1, 0]] };
const RAISED: Partial<Pose> = { holds: ['pint', undefined], mood: 'laugh', hands: [[0.95, 0.7, 5.7], [-0.62, 0.12, 3.35]], elbows: [[1, 0.1, -0.5], [-1, -0.55, 0.1]] };
const WAVING: Partial<Pose> = { does: ['wave', undefined], mood: 'laugh', hands: [[1.2, 0.35, 5.9], [-0.8, 0.2, 3]], elbows: [[1, 0.1, -0.5], [-0.5, -1, 0]] };

const FINISH: Pose = { ...SING, mood: 'laugh', hip: [0, -0.1, 3], chest: 0.1, tilt: -0.12, nod: -0.25, hands: [[1.15, 0.5, 6.1], [-1.5, 0.35, 6.2]], feet: [[0.8, 0.1, 0.29], [-0.8, 0, 0.29]] };
/** What someone in the crowd does, two pictures to a beat, for each of the three levels. */
function livelier(pose: Pose, seated: boolean): Pose[][] {
  const { face } = pose;
  const pint = pose.holds?.[0] === 'pint';
  const nod: Pose[] = [pose, { ...pose, nod: 0.22, ...(seated ? {} : { hip: [0, -0.05, 3.02] as const }) }];
  const up = [HANDS_UP[1], HANDS_UP[3]].map((p) => ({ ...p, face }));
  const both = { ...LOOSE, face };
  if (pint) return [nod, [{ ...both, ...PINT }, { ...both, ...RAISED }], up.map((p) => ({ ...p, does: undefined, holds: ['pint', undefined] as const }))];
  const clap = seated ? CLAP.map((p) => ({ ...pose, mood: p.mood, hands: p.hands.map(([r, f, u]) => [r, f, u - 1.7]) as unknown as Pose['hands'], elbows: p.elbows, fingers: p.fingers })) : CLAP.map((p) => ({ ...p, face }));
  return [nod, clap, up];
}

const LIGHT = evening(0.9);
const TIP = 0.12;

/** Soft shade on the paving where somebody stands. */
function footing(b: Brush, x: number, y: number, s: number) {
  for (const [w, a] of [[1.5, 0.22], [1.0, 0.3]]) b.shape(rgb('#2A2133'), Array.from({ length: 18 }, (_, i): [number, number] => [x - 0.35 * s + Math.cos(i / 2.865) * w * s, y + Math.sin(i / 2.865) * w * 0.24 * s]), undefined, a);
}

/** Puts everybody outside the pub who stays where they are straight on to the picture, and gives back everyone and everything that moves. */
export function karaoke(b: Brush, size: Size, { ours, theirs, mascot }: Crowd, stage?: OnStage): Karaoke {
  const { d } = b;
  const { width: W, height: H } = size;
  const k = W / 320;
  const { middle, foot, speakers } = speakerSpots(size);
  type Place = { from: 'ours' | 'theirs'; n: number; x: number; y: number; s: number; pose: Pose };
  const seat = middle + 56;
  const still: Place[] = [
    // On a crate under the window
    { from: 'ours', n: 3, x: seat, y: H - 27, s: 9.6, pose: { ...POSES.sit, face: -0.35, mood: 'grin', hip: [0, -0.4, 1.2], hands: [[0.7, 0.75, 1.75], [-0.7, 0.75, 1.75]] } },
    { from: 'theirs', n: 0, x: 158 * k + 3, y: H - 21, s: 9.8, pose: chat(-0.75, { ...RAISED }) },
    // With their back to us
    { from: 'ours', n: 4, x: 190 * k, y: H - 9, s: 10.8, pose: chat(2.75, WAVING) },
    { from: 'theirs', n: 1, x: 207 * k, y: H - 24, s: 9.7, pose: chat(-0.5, PINT) },
    { from: 'ours', n: 5, x: 222 * k, y: H - 21, s: 9.8, pose: chat(-0.95, { mood: 'laugh' }) },
    { from: 'theirs', n: 2, x: 240 * k, y: H - 23, s: 9.7, pose: chat(0.7, { ...PINT, mood: 'laugh' }) },
    { from: 'ours', n: 6, x: 255 * k, y: H - 20, s: 9.9, pose: chat(-0.8, { does: ['fist', 'fist'], hands: POSES.rest.hands, elbows: POSES.rest.elbows }) },
    { from: 'theirs', n: 3, x: 287 * k, y: H - 22, s: 9.7, pose: chat(-0.6, WAVING) },
  ];
  const near = middle + 73 + (W - 320) * 0.05;
  const dancers: (Place & { poses: Pose[]; beats: number })[] = [
    { from: 'ours', n: 1, x: near, y: H - 15, s: 10.4, pose: LOOSE, poses: HANDS_UP.map((p) => ({ ...p, face: -0.55 })), beats: 4 },
    { from: 'ours', n: 2, x: near + 23, y: H - 11, s: 10.6, pose: LOOSE, poses: CLAP.map((p) => ({ ...p, face: -0.75 })), beats: 2 },
  ];
  const side = { ours, theirs };
  const lookOf = ({ from, n }: Place) => side[from].looks[n];
  const singer = { x: middle, y: foot - 7, s: 12.4 };
  if (stage?.arty) box(b, middle, foot - 6, 21, 27);
  else footing(b, singer.x, singer.y, singer.s);
  for (const p of [...still, ...dancers]) if (lookOf(p)) footing(b, p.x, p.y, p.s);
  if (ours.looks[3]) crate(b, seat, H - 25);
  still.sort((p, q) => p.y - q.y);
  if (!stage) for (const p of still) if (lookOf(p)) drawPerson(b, p.x, p.y, p.s, p.pose, side[p.from].kit, lookOf(p), { light: LIGHT, tip: TIP });

  const film = (x: number, y: number, s: number, poses: Pose[], beats: number, kit: Kit, look: Look): Mover => {
    // Two pictures to a beat, and one on the way between them
    const frames = poses.flatMap((p, i) => [p, between(p, poses[(i + 1) % poses.length], 0.5)]);
    const [left, up] = [Math.round((x - 2.2 * s) * d), Math.round((y - 7.4 * s) * d)];
    return { beats, frames: frames.map((pose) => {
      const own = new Brush(4.4 * s, 7.9 * s, d);
      drawPerson(own, (Math.round(x * d) - left) / d, (Math.round(y * d) - up) / d, s, pose, kit, look, { light: LIGHT, tip: TIP });
      return cut(own, left, up);
    }) };
  };
  const shot = (x: number, y: number, s: number, pose: Pose, kit: Kit, look: Look) => {
    const [left, up] = [Math.round((x - 2.2 * s) * d), Math.round((y - 7.4 * s) * d)];
    const own = new Brush(4.4 * s, 7.9 * s, d);
    drawPerson(own, (Math.round(x * d) - left) / d, (Math.round(y * d) - up) / d, s, pose, kit, look, { light: LIGHT, tip: TIP });
    return cut(own, left, up);
  };
  const lively = (p: Place): Mover => ({ beats: 2, frames: [], levels: livelier(p.pose, p.y === H - 27).map((poses) => poses.map((pose) => shot(p.x, p.y, p.s, pose, side[p.from].kit, lookOf(p)))) });
  const movers: Mover[] = stage ? [
    stage.arty ? artySings(middle, foot - 33, d) : { ...film(singer.x, singer.y, singer.s, SINGING, 4, ours.kit, { ...ours.looks[0], shades: LIME }), finish: shot(singer.x, singer.y, singer.s, FINISH, ours.kit, { ...ours.looks[0], shades: LIME }) },
    ...[...still, ...dancers.map((p) => ({ ...p, pose: { ...LOOSE, face: p.poses[0].face } }))].filter(lookOf).map(lively),
  ] : [
    film(singer.x, singer.y, singer.s, SINGING, 4, ours.kit, { ...ours.looks[0], shades: LIME }),
    ...dancers.filter((p) => lookOf(p)).map((p) => film(p.x, p.y, p.s, p.poses, p.beats, side[p.from].kit, lookOf(p))),
  ];

  // Everything in front goes in a picture of its own, so that nobody dances over it.
  const [left, up, wide] = [Math.floor(speakers[0].left - 6), Math.floor(speakers[0].top - 12), 124];
  const own = new Brush(wide, H - up, d);
  speakers.forEach((s, i) => speaker(own, s.left - left, s.top - up, i));
  cable(own, speakers[0].left + SPEAKER.wide - left, speakers[1].left - left, foot - up);
  if (mascot && !stage?.arty) drawArty(own, speakers[1].left + SPEAKER.wide + 12 - left, foot + 3 - up, 7.4);
  const rings = speakers.map((s) => ({ top: ring(s.left + SPEAKER.wide / 2, s.top + 12.6, 7.6, BLUE, d), bottom: ring(s.left + SPEAKER.wide / 2, s.top + 31.8, 9.8, PURPLE, d) }));
  return { movers, front: cut(own, left * d, up * d), rings };
}

/** A chunky black speaker with a mixer on top. x and y are its top left corner. */
function speaker(b: Brush, x: number, y: number, n: number) {
  const { d } = b;
  const { wide, high } = SPEAKER;
  const tones = [mix(INK, [0, 0, 0], 0.4), INK, rgb('#2A2A31'), rgb('#3C3C46')];
  // The side of the box, then the front
  b.shape(tones[0], [[x + wide, y + 1.4], [x + wide + 3, y - 0.4], [x + wide + 3, y + high - 2.4], [x + wide, y + high]]);
  b.shape(tones[3], [[x, y + 1], [x + 3, y - 1], [x + wide + 3, y - 1], [x + wide, y + 1]]);
  for (let py = Math.round(y * d); py < Math.round((y + high) * d); py++) for (let px = Math.round(x * d); px < Math.round((x + wide) * d); px++) {
    const [u, v] = [px / d - x, py / d - y];
    const edge = u < 1.1 || v < 1.1 || u > wide - 1.1 || v > high - 1.1;
    const mesh = (px + py) % 3 === 0 ? 0.5 : 0;
    b.dot(px, py, edge ? tones[v < 1.1 || u > wide - 1.1 ? 3 : 2] : step(tones, 0.7 + mesh + noise(u / 4, v / 6) * 0.6, px, py));
  }
  // Two cones, each inside its ring
  for (const [cy, r, glow] of [[y + 12.6, 7.6, BLUE], [y + 31.8, 9.8, PURPLE]] as const) {
    const cx = x + wide / 2;
    for (let py = Math.floor((cy - r - 1) * d); py < (cy + r + 1) * d; py++) for (let px = Math.floor((cx - r - 1) * d); px < (cx + r + 1) * d; px++) {
      const [dx, dy] = [(px + 0.5) / d - cx, (py + 0.5) / d - cy];
      const at = Math.hypot(dx, dy) / r;
      if (at > 1.05) continue;
      const lit = (-dx - dy) / r;
      if (at > 0.83) b.dot(px, py, mix(glow, INK, 0.45));
      else if (at > 0.36) b.dot(px, py, step([tones[0], INK, rgb('#34343D'), rgb('#4C4C58')], 1.1 + lit * (at - 0.3) * 1.9, px, py));
      else b.dot(px, py, step([INK, rgb('#3A3A44'), rgb('#676774'), rgb('#9A9AA8')], 1.2 + (dx * 0.2 - dy) * 0.45, px, py));
    }
  }
  for (const [dx, dy] of [[2.6, 2.6], [wide - 2.6, 2.6], [2.6, high - 2.6], [wide - 2.6, high - 2.6]]) b.rect(rgb('#6C6C78'), x + dx - 0.5, y + dy - 0.5, 1, 1);
  for (const dx of [3, wide - 5]) b.rect(tones[0], x + dx, y + high, 2.6, 1.4);
  // The mixer, sloping towards whoever is in charge of it
  const [mx, my] = [x + 6, y - 1];
  b.shape(rgb('#23242B'), [[mx, my], [mx + 1.6, my - 6.4], [mx + 19, my - 6.4], [mx + 20.4, my]]);
  b.shape(rgb('#4A4D59'), [[mx + 1.2, my - 0.8], [mx + 2.4, my - 5.6], [mx + 18.2, my - 5.6], [mx + 19.2, my - 0.8]]);
  for (let i = 0; i < 6; i++) {
    const c = mx + 4 + i * 2.5;
    b.rect(rgb(['#E8564F', '#F2C94C', '#6FCF7A', '#E9E4D8'][Math.floor(hash(i, n + 4) * 4)]), c - 0.5, my - 5, 1, 1);
    b.rect(INK, c - 0.2, my - 3.6, 0.5, 2.6);
    b.rect(rgb('#F6F2E8'), c - 0.6, my - 3.4 + hash(i, n + 9) * 1.7, 1.3, 0.7);
  }
}
/** The mascot with the microphone, up on a crate so that everyone can see. */
function artySings(x: number, y: number, d: number): Mover {
  const s = 15;
  const [wide, high] = [44, 48];
  const [left, up] = [Math.round((x - wide / 2) * d), Math.round((y - high + 3) * d)];
  const one = (dx: number, hop: number, tall = 0) => {
    const b = new Brush(wide, high, d);
    const [cx, cy] = [wide / 2 + dx, high - 3 - hop];
    drawArty(b, cx, cy, s + tall);
    // The shutter shades, on whoever sings
    const lime = rgb(LIME);
    for (const a of [-0.31, 0.31]) {
      const [l, t] = [cx + (a - 0.29) * s, cy - 1.5 * s];
      b.rect(rgb('#20242F'), l, t, 0.58 * s, 0.5 * s);
      for (let i = 0; i < 3; i++) b.rect(lime, l, t + i * 0.19 * s, 0.58 * s, 0.11 * s);
      b.rect(lime, l, t, 0.08 * s, 0.5 * s);
      b.rect(lime, l + 0.5 * s, t, 0.08 * s, 0.5 * s);
    }
    // A stand, as there are no hands
    b.line(rgb('#3A3D49'), wide / 2 + 9, high - 3, wide / 2 + 6, cy - 0.72 * s, 0.9);
    b.line(rgb('#3A3D49'), wide / 2 + 6, cy - 0.72 * s, wide / 2 + 2, cy - 0.8 * s, 1.1);
    b.limb(['#2A2A31', '#4C4C58', '#8A8A98'].map(rgb), wide / 2 + 1, cy - 0.82 * s, 1.7, wide / 2 + 1, cy - 0.82 * s, 1.7);
    return cut(b, left, up);
  };
  return { beats: 4, frames: [one(0, 0), one(1.5, 2.4), one(0, 0), one(-1.5, 2.4)], finish: one(0, 5, 1) };
}
/** Something low to sit on. */
const crate = (b: Brush, x: number, y: number) => box(b, x, y, 15, 11);
function box(b: Brush, x: number, y: number, wide: number, high: number) {
  const wood = ['#5C3A28', '#8A5A38', '#AB7748'].map(rgb);
  b.rect(wood[0], x - wide / 2, y - high, wide, high);
  for (let up = 3.6; up <= high; up += 3.6) {
    b.rect(wood[1], x - wide / 2, y - up, wide, 2.8);
    b.rect(wood[2], x - wide / 2, y - up, wide, 0.7);
  }
}
/** The lead from one to the other, lying on the paving. */
function cable(b: Brush, x0: number, x1: number, y: number) {
  const at = (t: number): [number, number] => [x0 + 2 + (x1 - x0 - 2) * t, y - 0.6 + Math.sin(t * Math.PI) * 2.4 + Math.sin(t * 9) * 0.5];
  for (let i = 0; i < 24; i++) b.line(INK, ...at(i / 24), ...at((i + 1) / 24), 0.8);
}
/** The light a ring gives off at its brightest, clear everywhere else. */
function ring(cx: number, cy: number, r: number, colour: Rgb, d: number): Cut {
  const reach = r * 1.75;
  const [left, up] = [Math.floor((cx - reach) * d), Math.floor((cy - reach) * d)];
  const w = Math.ceil(reach * 2 * d) + 1;
  const data = new Uint8ClampedArray(w * w * 4);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const at = Math.hypot((x + left + 0.5) / d - cx, (y + up + 0.5) / d - cy) / r;
    const line = clamp(1 - Math.abs(at - 0.93) / 0.12, 0, 1);
    const spread = at > 0.93 ? clamp((1.75 - at) / 0.82, 0, 1) ** 2 * 0.55 : clamp((at - 0.3) / 0.63, 0, 1) ** 2 * 0.4;
    const c = mix(colour, [255, 255, 255], line * 0.45);
    data.set([c[0], c[1], c[2], Math.max(line, spread) * 255], (y * w + x) * 4);
  }
  return { x: left, y: up, w, h: w, data };
}
