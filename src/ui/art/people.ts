import looks from '../../../data/looks.json';
import { realPeople } from '../../sim/edition';
import { hash, mix, ramp, rgb, type Brush, type Pattern } from './paint';

export interface Kit {
  body: string;
  pinstripe: string;
  sleeves: string;
  shoulders: string;
  /** Broad stripes, as umpires wear. */
  stripes?: boolean;
}
export interface Look {
  skin: keyof typeof looks.skin;
  hair: keyof typeof looks.hair;
  style: string;
  /** 1 is average. */
  build: number;
  height: number;
  cap?: boolean;
  beard?: boolean;
  glasses?: boolean;
  shorts?: boolean;
}
const usual = looks.default as Look;
/** As written in basemakers.json. Anything null or missing has not been described yet. */
type Described = { hair: string | null; accessories: string[]; skin?: string; style?: string; build?: number; height?: number };
const described = new Map(realPeople.map((p) => [p.id, p.look as Described]));
const has = (d: Described, what: string) => d.accessories.includes(what);
function fromDescription(d: Described): Look {
  const { skin, style, build, height } = { ...usual, ...d } as Look;
  // Until someone describes their hair, a cap keeps it neutral.
  return { skin, style, build, height, hair: (d.hair ?? usual.hair) as Look['hair'], cap: d.hair === null || has(d, 'cap'), beard: has(d, 'beard'), glasses: has(d, 'glasses'), shorts: !has(d, 'trousers') };
}

/** Real players look the way they have described themselves, or neutral until they do. Made-up ones are varied. */
export function lookOf(id: string): Look {
  const own = described.get(id);
  if (own) return fromDescription(own);
  const n = [...id].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0), 7);
  const pick = <T,>(list: T[], salt: number) => list[Math.floor(hash(n, salt) * list.length)];
  return {
    skin: pick(Object.keys(looks.skin), 1) as Look['skin'],
    hair: pick(Object.keys(looks.hair), 2) as Look['hair'],
    style: pick(looks.styles, 3),
    build: 0.92 + hash(n, 4) * 0.2,
    height: 0.95 + hash(n, 5) * 0.1,
    cap: hash(n, 6) > 0.45,
    beard: hash(n, 7) > 0.8,
    glasses: hash(n, 8) > 0.85,
    shorts: hash(n, 9) > 0.18,
  };
}
export const lookKey = (l: Look) => [l.skin, l.hair, l.style, l.build.toFixed(2), l.height.toFixed(2), +!!l.cap, +!!l.beard, +!!l.glasses, +!!l.shorts].join('.');

/** Feet from the spot on the ground between the player's feet: across, then up. */
type Pt = [number, number];
export interface Pose {
  view: 'back' | 'front' | 'side';
  hip: Pt;
  neck: Pt;
  head: Pt;
  /** [elbow, hand], further arm first. */
  arms: [[Pt, Pt], [Pt, Pt]];
  /** [knee, foot], further leg first. */
  legs: [[Pt, Pt], [Pt, Pt]];
  bat?: Pt;
  glove?: boolean;
}

const batting = (hands: Pt, bat: Pt, elbows: [Pt, Pt], o: { lean?: number; dip?: number; front?: [Pt, Pt]; far?: Pt } = {}): Pose => {
  const lean = o.lean ?? 0;
  const dip = o.dip ?? 0;
  return {
    view: 'back', bat,
    hip: [lean * 0.5, 2.85 - dip], neck: [lean, 4.85 - dip], head: [lean + 0.12, 5.62 - dip],
    arms: [[elbows[1], o.far ?? hands], [elbows[0], hands]],
    legs: [o.front ?? [[1.12, 1.6], [1.02, 0.3]], [[-0.92 + lean * 0.3, 1.55], [-0.98, 0.3]]],
  };
};
/** From behind, right-handed. The pitcher is straight ahead and the plate is to the right. */
export const BATTER_POSES = {
  ready: batting([0.72, 4.35], [-0.75, 7.1], [[-1.1, 3.75], [1.3, 3.8]]),
  waggle: batting([0.7, 4.28], [-0.45, 7.15], [[-1.1, 3.65], [1.3, 3.72]], { dip: 0.07 }),
  load: batting([0.25, 4.5], [-1.7, 6.4], [[-1.35, 3.95], [1.05, 3.95]], { lean: -0.2, front: [[0.85, 1.85], [0.8, 0.75]] }),
  start: batting([1.05, 3.75], [-1.3, 4.3], [[-0.15, 3.35], [1.4, 3.4]], { lean: 0.05, front: [[1.2, 1.6], [1.3, 0.3]] }),
  contact: batting([1.75, 3.5], [4.35, 3.15], [[0.65, 3.35], [1.6, 3.75]], { lean: 0.18, front: [[1.3, 1.6], [1.4, 0.3]] }),
  through: batting([1.35, 4.55], [2.9, 6.6], [[0.35, 3.85], [1.5, 4.0]], { lean: 0.15, front: [[1.3, 1.6], [1.4, 0.3]] }),
  follow: batting([-0.35, 4.75], [-2.35, 3.6], [[-1.15, 4.1], [0.75, 4.45]], { lean: 0.1, front: [[1.25, 1.6], [1.4, 0.3]] }),
  bunt: batting([0.95, 3.35], [3.2, 3.6], [[-0.2, 3.0], [1.35, 3.1]], { dip: 0.35, far: [1.95, 3.45] }),
} satisfies Record<string, Pose>;
export type BatterPose = keyof typeof BATTER_POSES;

const front = (dip: number, arms: Pose['arms'], glove = true): Pose => ({
  view: 'front', glove, hip: [0, 2.8 - dip], neck: [0, 4.8 - dip], head: [0, 5.55 - dip], arms,
  legs: [[[0.55 + dip * 0.6, 1.5 - dip * 0.3], [0.6 + dip * 0.5, 0.22]], [[-0.55 - dip * 0.6, 1.5 - dip * 0.3], [-0.6 - dip * 0.5, 0.22]]],
});
/** One moment of a run, facing right. phase goes from 0 to 1 over two strides. */
const running = (phase: number): Pose => {
  const leg = (at: number): { knee: Pt; foot: Pt } => {
    const turn = at * Math.PI * 2;
    // The foot drives back along the ground, then folds up behind on its way through.
    const thigh = 0.22 + 0.72 * Math.cos(turn);
    const bend = 0.28 + 1.45 * Math.max(0, -Math.sin(turn - 0.35)) ** 1.3;
    const knee: Pt = [Math.sin(thigh) * 1.3, -Math.cos(thigh) * 1.3];
    return { knee, foot: [knee[0] + Math.sin(thigh - bend) * 1.35, knee[1] - Math.cos(thigh - bend) * 1.35] };
  };
  const [far, near] = [leg(phase + 0.5), leg(phase)];
  // Whichever foot is lower is on the ground, with a little spring between strides.
  const spring = 0.12 * Math.abs(Math.sin(phase * Math.PI * 2 + 0.6));
  const hip: Pt = [0, 0.22 + spring - Math.min(far.foot[1], near.foot[1])];
  const from = ([x, y]: Pt): Pt => [x + hip[0], y + hip[1]];
  const neck: Pt = [0.5, hip[1] + 1.92];
  const arm = (at: number): [Pt, Pt] => {
    const swing = Math.cos(at * Math.PI * 2);
    const upper = 0.1 + swing * 0.85;
    const elbow: Pt = [neck[0] + Math.sin(upper) * 0.98, neck[1] - 0.38 - Math.cos(upper) * 0.98];
    const fore = upper + 1.55 + swing * 0.2;
    return [elbow, [elbow[0] + Math.sin(fore) * 0.9, elbow[1] - Math.cos(fore) * 0.9]];
  };
  return { view: 'side', hip, neck, head: [neck[0] + 0.25, neck[1] + 0.75], arms: [arm(phase), arm(phase + 0.5)], legs: [[from(far.knee), from(far.foot)], [from(near.knee), from(near.foot)]] };
};
/** How many pictures make up a run. */
export const RUN_FRAMES = 10;
type RunPose = 'run0' | 'run1' | 'run2' | 'run3' | 'run4' | 'run5' | 'run6' | 'run7' | 'run8' | 'run9';
const RUN = Object.fromEntries(Array.from({ length: RUN_FRAMES }, (_, i) => [`run${i}`, running(i / RUN_FRAMES)])) as Record<RunPose, Pose>;
/** Everyone else. Side views face right and are flipped to face left. */
export const POSES = {
  stand: front(0.1, [[[1.15, 3.6], [0.95, 2.7]], [[-1.15, 3.6], [-0.95, 2.7]]]),
  umpire: front(0.25, [[[1.2, 3.4], [0.5, 2.75]], [[-1.2, 3.4], [-0.5, 2.75]]], false),
  crouch: front(0.7, [[[1.1, 2.9], [0.75, 1.9]], [[-1.1, 2.9], [-0.7, 1.9]]]),
  reach: front(0, [[[1.05, 5.1], [0.7, 6.5]], [[-1.05, 5.0], [-0.45, 6.3]]]),
  cheer: front(-0.15, [[[1.3, 5.2], [1.5, 6.5]], [[-1.3, 5.2], [-1.5, 6.5]]], false),
  windup: front(0.05, [[[1.15, 3.7], [0.8, 2.9]], [[-1.4, 4.3], [-1.9, 5.3]]]),
  release: front(0.2, [[[1.15, 3.6], [1.0, 2.8]], [[-0.75, 3.6], [-0.35, 4.5]]]),
  gather: { view: 'side', glove: true, hip: [-0.3, 1.95], neck: [0.75, 3.35], head: [1.15, 3.95], arms: [[[1.3, 2.2], [1.5, 0.85]], [[1.05, 2.1], [1.2, 0.95]]], legs: [[[0.75, 1.5], [0.85, 0.22]], [[-0.55, 0.95], [-1.25, 0.25]]] },
  rise: { view: 'side', glove: true, hip: [-0.1, 2.5], neck: [0.3, 4.4], head: [0.55, 5.1], arms: [[[0.95, 3.4], [0.75, 3.5]], [[-0.3, 3.3], [0.6, 3.6]]], legs: [[[0.6, 1.6], [0.6, 0.25]], [[-0.4, 1.35], [-0.95, 0.25]]] },
  cock: { view: 'side', glove: true, hip: [-0.1, 2.72], neck: [-0.35, 4.68], head: [-0.05, 5.42], arms: [[[0.6, 4.5], [1.4, 4.7]], [[-1.25, 4.45], [-1.75, 5.3]]], legs: [[[0.85, 1.95], [1.25, 0.75]], [[-0.3, 1.4], [-0.75, 0.25]]] },
  follow: { view: 'side', glove: true, hip: [0.35, 2.6], neck: [1.0, 4.35], head: [1.45, 4.95], arms: [[[0.6, 3.5], [0.25, 3.0]], [[1.6, 3.6], [1.75, 2.7]]], legs: [[[0.95, 1.5], [1.35, 0.25]], [[-0.45, 1.5], [-1.25, 0.6]]] },
  receive: front(0.12, [[[1.0, 3.9], [0.55, 4.3]], [[-1.05, 3.6], [-0.4, 3.9]]]),
  throw: { view: 'side', glove: true, hip: [0, 2.75], neck: [-0.1, 4.75], head: [0.1, 5.5], arms: [[[0.9, 4.6], [1.7, 4.7]], [[-0.9, 4.7], [-0.8, 5.8]]], legs: [[[0.8, 1.6], [1.4, 0.25]], [[-0.4, 1.4], [-1.0, 0.25]]] },
  ...RUN,
  sit: { view: 'front', hip: [0, 0.5], neck: [0, 2.5], head: [0, 3.25], arms: [[[0.95, 1.6], [0.6, 0.9]], [[-0.95, 1.6], [-0.6, 0.9]]], legs: [[[0.9, 0.9], [0.3, 0.2]], [[-0.9, 0.9], [-0.3, 0.2]]] },
} satisfies Record<string, Pose>;
export type PersonPose = keyof typeof POSES;

/** The box a figure fits in, in feet either side of its feet. */
export const BATTER_BOX = { left: 3.2, right: 4.9, up: 7.9, down: 0.5 };
export const PERSON_BOX = { left: 2.6, right: 2.6, up: 7.6, down: 0.5 };

const TROUSERS = '#33384E';
const SHOES = '#EDEAE2';
/** Draws someone with their feet at x, y. s is game pixels to the foot. */
export function drawPerson(b: Brush, x: number, y: number, s: number, pose: Pose, kit: Kit, look: Look) {
  const tall = look.height;
  const wide = look.build;
  const fine = s * b.d;
  const at = ([a, z]: Pt): Pt => [x + a * s, y - z * s * tall];
  const limb = (hex: string, p: Pt, pr: number, q: Pt, qr: number, pattern?: Pattern) => {
    const [px, py] = at(p);
    const [qx, qy] = at(q);
    b.limb(ramp(hex), px, py, pr * s, qx, qy, qr * s, pattern);
  };
  const part = (p: Pt, q: Pt, t: number): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const skin = looks.skin[look.skin];
  const hair = looks.hair[look.hair];
  const side = pose.view === 'side';
  const { hip, neck, head } = pose;

  const leg = ([knee, foot]: [Pt, Pt], off: number) => {
    const top: Pt = [hip[0] + off, hip[1]];
    const ankle: Pt = [foot[0], foot[1] + 0.15];
    if (look.shorts) {
      limb(skin, part(top, knee, 0.7), 0.31 * wide, knee, 0.25);
      limb(skin, knee, 0.26, part(knee, ankle, 0.45), 0.25);
      limb(skin, part(knee, ankle, 0.45), 0.25, ankle, 0.15);
      limb(SHOES, part(knee, ankle, 0.9), 0.18, ankle, 0.18);
      limb(TROUSERS, top, 0.47 * wide, part(top, knee, 0.74), 0.43 * wide);
    } else {
      limb(TROUSERS, top, 0.47 * wide, knee, 0.36 * wide);
      limb(TROUSERS, knee, 0.36 * wide, ankle, 0.25);
    }
    const toe = side ? 0.5 : off * 0.5;
    limb(SHOES, [foot[0] - 0.08, foot[1]], 0.21, [foot[0] + toe, foot[1] - 0.05], 0.19);
    if (fine > 14) limb(kit.sleeves, [foot[0] - 0.14, foot[1] - 0.2], 0.06, [foot[0] + toe + 0.06, foot[1] - 0.21], 0.06);
  };
  const arm = ([elbow, hand]: [Pt, Pt], off: number) => {
    const shoulder: Pt = [neck[0] + off, neck[1] - 0.38];
    limb(skin, part(shoulder, elbow, 0.6), 0.22, elbow, 0.2);
    limb(skin, elbow, 0.2, hand, 0.15);
    const band = ramp(kit.shoulders);
    limb(kit.sleeves, shoulder, 0.36 * wide, part(shoulder, elbow, 0.72), 0.29, (_, v, tone) => (fine > 11 && v > 0.76 && v < 0.88 ? band[tone] : null));
  };
  const w = side ? 0.12 : 0.78 * wide;
  leg(pose.legs[0], side ? 0.05 : 0.36);
  leg(pose.legs[1], side ? -0.05 : -0.36);
  arm(pose.arms[0], w);
  if (pose.glove) limb('#8A5228', pose.arms[0][1], 0.36, part(pose.arms[0][0], pose.arms[0][1], 1.25), 0.3);

  // Shirt, with pinstripes that bend round the body and a dark yoke
  const stripe = mix(rgb(kit.pinstripe), rgb(kit.body), 0.35);
  const yoke = ramp(kit.shoulders);
  const shirt: Pattern = (u, v, tone) => {
    if (kit.stripes) return Math.floor((Math.asin(u) + 1.6) * 2.9) % 2 ? yoke[tone] : null;
    if (v < 0.17 + (1 - Math.abs(u)) * 0.05) return yoke[tone];
    // Navy sides, and stripes round the hem
    if (fine >= 11 && v > 0.8) return v > 0.93 ? ramp(kit.sleeves)[tone] : v > 0.87 ? null : yoke[tone];
    if (fine >= 11 && Math.abs(u) > 0.86) return yoke[tone];
    if (fine < 11 || kit.pinstripe === kit.body) return null;
    return Math.abs((((Math.asin(u) * 4.6 + 50) % 1) + 1) % 1 - 0.5) < 0.1 ? stripe : null;
  };
  const chest = side ? 0.62 : 0.98;
  const waist = side ? 0.52 : 0.74;
  const corners: Pt[] = [
    [neck[0] - 0.42 * wide, neck[1] + 0.12], [neck[0] + 0.42 * wide, neck[1] + 0.12], [neck[0] + chest * wide, neck[1] - 0.2],
    [part(neck, hip, 0.5)[0] + (chest - 0.1) * wide, part(neck, hip, 0.5)[1]], [hip[0] + waist * wide, hip[1] - 0.1],
    [hip[0] - waist * wide, hip[1] - 0.1], [part(neck, hip, 0.5)[0] - (chest - 0.1) * wide, part(neck, hip, 0.5)[1]], [neck[0] - chest * wide, neck[1] - 0.2],
  ];
  b.shape(ramp(kit.body), corners.map(at), shirt);
  if (fine > 9 && fine < 11) limb('#23263A', [hip[0] - waist * wide + 0.1, hip[1] - 0.05], 0.1, [hip[0] + waist * wide - 0.1, hip[1] - 0.05], 0.1);

  if (pose.bat) {
    const hands = pose.arms[1][1];
    const barrel = part(hands, pose.bat, 0.4);
    limb('#2B2D3D', part(hands, pose.bat, -0.08), 0.1, part(hands, pose.bat, 0.18), 0.09);
    limb('#D9A95C', part(hands, pose.bat, 0.16), 0.08, barrel, 0.14);
    limb('#D9A95C', barrel, 0.14, pose.bat, 0.22);
  }
  // Head
  const back = pose.view === 'back';
  limb(skin, [neck[0], neck[1] + 0.35], 0.23, neck, 0.25);
  if (look.style === 'long' || look.style === 'ponytail') if (!back) limb(hair, [head[0] - (side ? 0.25 : 0), head[1] - 0.05], 0.45, [head[0] - (side ? 0.45 : 0), head[1] - 0.6], 0.38);
  limb(skin, [head[0], head[1] + 0.06], 0.44, [head[0] + (side ? 0.05 : 0.02), head[1] - 0.16], 0.37);
  if (look.style !== 'bald') {
    const r = look.style === 'curly' ? 0.5 : 0.45;
    if (back) limb(hair, [head[0] - 0.04, head[1] + 0.12], r, [head[0] - 0.1, head[1] - 0.12], look.style === 'short' ? 0.33 : 0.42);
    else limb(hair, [head[0] - (side ? 0.12 : 0.08), head[1] + 0.27], r * 0.78, [head[0] + (side ? 0 : 0.08), head[1] + 0.27], r * 0.78);
    if (back && look.style === 'long') limb(hair, [head[0] - 0.08, head[1] - 0.1], 0.44, [head[0] - 0.12, head[1] - 0.95], 0.36);
    if (look.style === 'ponytail' && (back || side)) limb(hair, [head[0] - 0.32, head[1]], 0.17, [head[0] - 0.5, head[1] - 1], 0.09);
  }
  if (look.beard && !back) limb(hair, [head[0] - 0.1 + (side ? 0.2 : 0), head[1] - 0.3], 0.24, [head[0] + 0.12 + (side ? 0.1 : 0), head[1] - 0.3], 0.24);
  if (look.cap) {
    const cap = kit.sleeves;
    limb(cap, [head[0] - 0.06, head[1] + 0.27], 0.44, [head[0] + 0.06, head[1] + 0.27], 0.44, (_, __, tone) => ramp(cap)[tone]);
    if (back) limb(cap, [head[0] + 0.3, head[1] + 0.08], 0.09, [head[0] + 0.85, head[1] + 0.03], 0.07);
    else if (side) limb(cap, [head[0] + 0.25, head[1] + 0.12], 0.1, [head[0] + 0.82, head[1] + 0.07], 0.07);
    else limb(cap, [head[0] - 0.38, head[1] + 0.1], 0.1, [head[0] + 0.38, head[1] + 0.1], 0.1);
  }
  if (!back && fine > 5) {
    const dark = rgb('#2A2230');
    const e = 0.1;
    for (const ex of side ? [0.24] : [-0.19, 0.12]) {
      const [px, py] = at([head[0] + ex, head[1] - 0.02]);
      if (look.glasses) b.rect(dark, px - 0.08 * s, py - 0.05 * s, 0.26 * s, 0.22 * s);
      b.rect(look.glasses ? rgb('#BFD4DE') : dark, px, py, e * s, (look.glasses ? 0.1 : 0.14) * s);
    }
  }
  arm(pose.arms[1], -w);
  if (pose.bat) {
    // Batting gloves
    limb('#2B2D3D', pose.arms[1][1], 0.2, part(pose.arms[1][1], pose.arms[1][0], 0.12), 0.19);
    if (pose.arms[0][1] !== pose.arms[1][1]) limb('#2B2D3D', pose.arms[0][1], 0.19, pose.arms[0][1], 0.19);
  }
}

/** Arty the knitted heart, sitting with its point at x, y. s is game pixels to the foot; Arty is about 2 feet tall. */
export function drawArty(b: Brush, x: number, y: number, s: number) {
  const { look } = { look: { heart: '#C52F2F', teal: '#58B8B0', pink: '#EF9FB0' } };
  const at = (a: number, z: number): [number, number] => [x + a * s, y - z * s];
  const ball = (hex: string, a: number, z: number, r: number, pattern?: Pattern) => b.limb(ramp(hex), ...at(a, z), r * s, ...at(a, z), r * s, pattern);
  b.limb(ramp(look.teal), ...at(-0.28, 1.9), 0.17 * s, ...at(-0.36, 2.35), 0.15 * s);
  b.limb(ramp(look.pink), ...at(0.24, 1.9), 0.17 * s, ...at(0.36, 2.3), 0.15 * s);
  const red = ramp(look.heart);
  const knit: Pattern = (u, v, tone) => (s * b.d > 12 && (Math.floor(u * 7 + 20) + Math.floor(v * 9)) % 2 ? red[Math.max(0, tone - 1)] : null);
  b.shape(red, [at(-0.98, 1.3), at(0.98, 1.3), at(0.55, 0.55), at(0, 0), at(-0.55, 0.55)], knit);
  ball(look.heart, -0.47, 1.42, 0.53);
  ball(look.heart, 0.47, 1.42, 0.53);
  if (s * b.d < 5) return;
  for (const [a, look] of [[-0.3, 0.05], [0.32, -0.06]]) {
    ball('#F6F4EE', a, 1.25, 0.25);
    ball('#1D1C26', a + look, 1.18, 0.11);
  }
}
