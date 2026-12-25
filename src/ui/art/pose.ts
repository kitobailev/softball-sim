/** How a body is held. Nothing here is drawn: people.ts puts the flesh and the kit on. */
import { add, joint, lerp, scale, square, unit, type Vec } from './body';

/** Feet to the person's right, forwards and up, from the ground between their feet. */
export type Spot = readonly [number, number, number];
export type Hand = 'fist' | 'wave' | 'cap' | 'glove' | 'point';
export type Prop = 'mic' | 'pint';
export interface Pose {
  /** Radians. 0 faces the viewer, a quarter turn faces right across the picture, and a half turn faces away. */
  face: number;
  hip: Spot;
  /** Turning to their left, from above. */
  hips: number;
  chest: number;
  /** Bending forwards, and to their right. */
  lean: number;
  tilt: number;
  /** The head, from the way the whole person faces: turning to their left, and nodding down. */
  look: number;
  nod: number;
  /** Right, then left. */
  hands: readonly [Spot, Spot];
  /** Which way each elbow points. */
  elbows: readonly [Spot, Spot];
  /** Each ankle. */
  feet: readonly [Spot, Spot];
  /** Which way each toe points: turned to their left, and tipped down. */
  toes: readonly [readonly [number, number], readonly [number, number]];
  knees: readonly [Spot, Spot];
  /** Which way the bat points, from the hands. */
  bat?: Spot;
  glove?: boolean;
  mood?: 'smile' | 'grin' | 'laugh';
  /** What each hand is doing, right then left. Left out, it hangs open. */
  does?: readonly [Hand | undefined, Hand | undefined];
  /** What is in each hand, right then left. */
  holds?: readonly [Prop | undefined, Prop | undefined];
  /** Which way the fingers point, where that is not simply on from the arm. */
  fingers?: readonly [Spot | undefined, Spot | undefined];
  /** The head alone, tipped to their right. */
  cock?: number;
  /** The hand with a bat in it, if it is not both. */
  one?: 0 | 1;
}
/** Bones, in feet, for someone 5 feet 10. The head goes into that a little over seven times. */
export const BONE = { thigh: 1.5, shin: 1.38, spine: 1.86, upper: 1.0, fore: 0.86, shoulder: 0.63, hip: 0.31, head: 0.84 };
const ANKLE = 0.29;

const mixSpot = (a: Spot, b: Spot, t: number): Spot => lerp(a, b, t);
const mixTwo = (a: readonly [Spot, Spot], b: readonly [Spot, Spot], t: number) => [mixSpot(a[0], b[0], t), mixSpot(a[1], b[1], t)] as const;
/** Part way from one pose to another. */
export function between(a: Pose, b: Pose, t: number): Pose {
  const n = (x: number, y: number) => x + (y - x) * t;
  return {
    face: n(a.face, b.face), hip: mixSpot(a.hip, b.hip, t), hips: n(a.hips, b.hips), chest: n(a.chest, b.chest), lean: n(a.lean, b.lean), tilt: n(a.tilt, b.tilt),
    look: n(a.look, b.look), nod: n(a.nod, b.nod), hands: mixTwo(a.hands, b.hands, t), elbows: mixTwo(a.elbows, b.elbows, t), feet: mixTwo(a.feet, b.feet, t),
    toes: [0, 1].map((i) => [n(a.toes[i][0], b.toes[i][0]), n(a.toes[i][1], b.toes[i][1])] as const) as unknown as Pose['toes'],
    knees: mixTwo(a.knees, b.knees, t), bat: a.bat && b.bat ? unit(lerp(a.bat, b.bat, t)) : t < 0.5 ? a.bat : b.bat, glove: a.glove, mood: a.mood, does: a.does, holds: a.holds,
  };
}
/** The other way round, left for right. */
export function mirrored(p: Pose): Pose {
  const flip = ([r, f, u]: Spot): Spot => [-r, f, u];
  const swap = ([a, b]: readonly [Spot, Spot]) => [flip(b), flip(a)] as const;
  const other = <T,>(two?: readonly [T, T]) => two && ([two[1], two[0]] as const);
  const [r, l] = p.fingers ?? [];
  return { ...p, holds: other(p.holds), cock: p.cock && -p.cock, one: p.one === undefined ? undefined : p.one ? 0 : 1, does: other(p.does), fingers: p.fingers && [l && flip(l), r && flip(r)], hip: flip(p.hip), hips: -p.hips, chest: -p.chest, tilt: -p.tilt, look: -p.look, hands: swap(p.hands), elbows: swap(p.elbows), feet: swap(p.feet), knees: swap(p.knees), toes: [[-p.toes[1][0], p.toes[1][1]], [-p.toes[0][0], p.toes[0][1]]], bat: p.bat && flip(p.bat) };
}

/** Three directions that belong together: right, forwards and up. */
export interface Frame {
  r: Vec;
  f: Vec;
  u: Vec;
}
export function turned(k: Frame, left: number): Frame {
  const [c, s] = [Math.cos(left), Math.sin(left)];
  return { f: add(scale(k.f, c), k.r, -s), r: add(scale(k.r, c), k.f, s), u: k.u };
}
export function bent(k: Frame, forward: number, right: number): Frame {
  const u = unit(add(add(k.u, k.f, Math.tan(forward)), k.r, Math.tan(right)));
  const f = square(k.f, u);
  return { u, f, r: square(k.r, u) };
}
export const from = (o: Vec, k: Frame, [r, f, u]: Spot): Vec => add(add(add(o, k.r, r), k.f, f), k.u, u);

export interface Skeleton {
  root: Frame;
  pelvis: { at: Vec; k: Frame };
  chest: { at: Vec; k: Frame };
  head: { at: Vec; k: Frame };
  /** Right, then left. */
  arms: { shoulder: Vec; elbow: Vec; hand: Vec }[];
  legs: { hip: Vec; knee: Vec; ankle: Vec; toe: Frame }[];
  bat?: Vec;
}
/** Works out every joint, so that no bone is ever longer or shorter than it should be. */
/** wide spreads the shoulders and hips, and frame the shoulders alone. */
export function skeleton(p: Pose, wide = 1, frame = 1, stand?: Frame): Skeleton {
  const O: Vec = [0, 0, 0];
  const [c, s] = [Math.cos(p.face), Math.sin(p.face)];
  // Usually upright. A person being carried is not.
  const root: Frame = stand ? turned(stand, p.face) : { f: [s, -c, 0], r: [-c, -s, 0], u: [0, 0, 1] };
  const way = (v: Spot) => from(O, root, v);
  const hipK = turned(root, p.hips);
  const pelvis = { at: way(p.hip), k: bent(hipK, p.lean * 0.35, p.tilt * 0.3) };
  const spine = bent(turned(root, (p.hips + p.chest) / 2), p.lean, p.tilt);
  const chestK = bent(turned(root, p.chest), p.lean, p.tilt);
  const chest = { at: add(pelvis.at, spine.u, BONE.spine), k: chestK };
  const headK = bent(turned(root, p.look), p.nod, p.tilt * 0.3 + (p.cock ?? 0));
  const head = { at: add(add(chest.at, chestK.u, 0.1), add(headK.u, headK.f, 0.25), 0.05), k: headK };
  const arms = [0, 1].map((i) => {
    const side = i ? -1 : 1;
    const hand = way(p.hands[i]);
    // Reaching up lifts the shoulder with it.
    const lift = Math.max(0, Math.min(1, (hand[2] - chest.at[2] + 0.4) / 1.8)) * 0.2;
    const shoulder = from(chest.at, chestK, [side * (BONE.shoulder * wide * frame - lift * 0.35), 0.0, -0.27 + lift]);
    const { mid, end } = joint(shoulder, hand, BONE.upper, BONE.fore, way(p.elbows[i]));
    return { shoulder, elbow: mid, hand: end };
  });
  const legs = [0, 1].map((i) => {
    const side = i ? -1 : 1;
    const hip = from(pelvis.at, pelvis.k, [side * BONE.hip * wide, 0, -0.08]);
    const { mid, end } = joint(hip, way(p.feet[i]), BONE.thigh, BONE.shin, way(p.knees[i]));
    const [left, down] = p.toes[i];
    const flat = turned(root, left);
    const f = unit(add(flat.f, flat.u, -Math.tan(down)));
    return { hip, knee: mid, ankle: end, toe: { f, r: flat.r, u: square(flat.u, f) } };
  });
  return { root, pelvis, chest, head, arms, legs, bat: p.bat && unit(way(p.bat)) };
}

// The poses

const still: Pose = {
  face: 0, hip: [0, 0, 3.12], hips: 0, chest: 0, lean: 0.03, tilt: 0, look: 0, nod: 0.02,
  hands: [[0.8, 0.14, 3.0], [-0.8, 0.14, 3.0]], elbows: [[0.5, -1, 0], [-0.5, -1, 0]],
  feet: [[0.42, 0, ANKLE], [-0.42, 0, ANKLE]], toes: [[-0.3, 0], [0.3, 0]], knees: [[0.12, 1, 0], [-0.12, 1, 0]],
};
const pose = (o: Partial<Pose>, on: Pose = still): Pose => ({ ...on, ...o });

/** One moment of a run. phase goes from 0 to 1 over two strides. */
function running(phase: number): Pose {
  const leg = (at: number) => {
    const turn = at * Math.PI * 2;
    // The foot drives back along the ground, then folds up behind on its way through.
    const thigh = 0.24 + 0.74 * Math.cos(turn);
    const bend = 0.3 + 1.5 * Math.max(0, -Math.sin(turn - 0.35)) ** 1.3;
    const f = Math.sin(thigh) * BONE.thigh + Math.sin(thigh - bend) * BONE.shin;
    return { f, u: -Math.cos(thigh) * BONE.thigh - Math.cos(thigh - bend) * BONE.shin, toe: Math.max(-0.3, Math.min(1.3, bend - thigh)) };
  };
  const [right, left] = [leg(phase), leg(phase + 0.5)];
  const spring = 0.13 * Math.abs(Math.sin(phase * Math.PI * 2 + 0.6));
  const hip = ANKLE + 0.05 + spring - Math.min(right.u, left.u) + 0.08;
  const swing = Math.cos(phase * Math.PI * 2);
  const hand = (w: number, side: number): Spot => [side * (0.72 - Math.max(0, w) * 0.3), 0.5 + w * 0.75, hip + 0.75 + Math.max(0, w) * 0.65 - Math.max(0, -w) * 0.1];
  return pose({
    hip: [0, 0, hip], hips: 0.16 * swing, chest: -0.24 * swing, lean: 0.2, nod: 0.06,
    hands: [hand(-swing, 1), hand(swing, -1)], elbows: [[0.35, -1, -0.15], [-0.35, -1, -0.15]],
    feet: [[0.17, right.f, hip - 0.08 + right.u], [-0.17, left.f, hip - 0.08 + left.u]], toes: [[0, right.toe], [0, left.toe]], knees: [[0.05, 1, 0.1], [-0.05, 1, 0.1]],
  });
}
/** How many pictures make up a run. */
export const RUN_FRAMES = 10;
type RunPose = 'run0' | 'run1' | 'run2' | 'run3' | 'run4' | 'run5' | 'run6' | 'run7' | 'run8' | 'run9';
const RUN = Object.fromEntries(Array.from({ length: RUN_FRAMES }, (_, i) => [`run${i}`, running(i / RUN_FRAMES)])) as Record<RunPose, Pose>;

const set = pose({ hip: [0, -0.35, 2.3], lean: 0.62, nod: 0.12, hands: [[0.5, 1.0, 1.95], [-0.42, 1.05, 1.9]], elbows: [[1, -0.2, 0.2], [-1, -0.2, 0.2]], feet: [[0.95, 0, ANKLE], [-0.95, 0, ANKLE]], toes: [[-0.45, 0], [0.45, 0]], knees: [[0.55, 1, 0], [-0.55, 1, 0]], glove: true });
/** Everyone but the batter. All face the viewer, and are turned as they are needed. */
const KEYS = {
  ...RUN,
  stand: pose({ glove: true, hip: [0, 0, 3.1], hands: [[0.8, 0.2, 2.98], [-0.78, 0.26, 3.02]] }),
  /** Hands on hips. */
  rest: pose({ hip: [0, 0, 3.12], hands: [[0.62, 0.12, 3.35], [-0.62, 0.12, 3.35]], elbows: [[1, -0.55, 0.1], [-1, -0.55, 0.1]], feet: [[0.48, 0.05, ANKLE], [-0.44, 0, ANKLE]], does: ['fist', 'fist'] }),
  umpire: pose({ hip: [0, -0.2, 2.85], lean: 0.32, hands: [[0.55, 0.42, 1.95], [-0.55, 0.42, 1.95]], elbows: [[1, -0.3, 0.2], [-1, -0.3, 0.2]], feet: [[0.62, 0, ANKLE], [-0.62, 0, ANKLE]], knees: [[0.3, 1, 0], [-0.3, 1, 0]] }),
  /** What the umpire does with their arms: one fist up for a strike or an out, both arms wide for safe. */
  signalOut: pose({ hip: [0, 0, 3.1], chest: -0.2, does: ['fist', undefined], hands: [[0.85, 0.75, 5.6], [-0.5, 0.45, 3.2]], elbows: [[1, 0.1, -0.5], [-1, -0.4, 0]], feet: [[0.5, 0.1, ANKLE], [-0.5, -0.1, ANKLE]] }),
  signalSafe: pose({ hip: [0, 0.05, 2.9], lean: 0.2, hands: [[2.0, 0.6, 4.5], [-2.0, 0.6, 4.5]], elbows: [[0.3, -0.4, -0.5], [-0.3, -0.4, -0.5]], fingers: [[1, 0.1, 0], [-1, 0.1, 0]], feet: [[0.7, 0, ANKLE], [-0.7, 0, ANKLE]], knees: [[0.3, 1, 0], [-0.3, 1, 0]] }),
  crouch: set,
  reach: pose({ glove: true, hip: [0, 0, 3.12], lean: -0.1, nod: -0.55, hands: [[0.12, 0.62, 6.15], [-0.3, 0.6, 6.4]], elbows: [[1, 0.3, 0], [-1, 0.3, 0]], feet: [[0.5, -0.25, ANKLE], [-0.45, 0.2, ANKLE]] }),
  receive: pose({ glove: true, hip: [0, 0, 2.85], lean: 0.12, hands: [[0.1, 1.05, 4.2], [-0.22, 1.2, 4.35]], elbows: [[1, -0.2, -0.4], [-1, -0.2, -0.4]], feet: [[0.55, -0.35, ANKLE], [-0.5, 0.65, ANKLE]] }),
  gather: pose({ glove: true, hip: [0, -0.5, 1.85], lean: 0.95, nod: 0.4, hands: [[0.08, 1.35, 0.75], [-0.2, 1.4, 0.55]], elbows: [[1, 0, 0.3], [-1, 0, 0.3]], feet: [[0.85, -0.45, ANKLE], [-0.8, 0.45, ANKLE]], toes: [[-0.3, 0.25], [0.3, 0]], knees: [[0.6, 1, 0], [-0.6, 1, 0]] }),
  rise: pose({ glove: true, hip: [0, -0.1, 2.75], lean: 0.25, chest: -0.35, hands: [[0.35, 0.8, 4.0], [0.1, 0.9, 3.9]], elbows: [[1, -0.4, -0.2], [-1, 0, -0.4]], feet: [[0.55, -0.4, ANKLE], [-0.5, 0.45, ANKLE]] }),
  cock: pose({ glove: true, hip: [0, -0.05, 2.95], hips: -0.9, chest: -1.35, lean: -0.05, hands: [[1.0, -1.05, 5.35], [-0.35, 1.45, 4.75]], elbows: [[0.4, -1, 0.1], [-1, 0.2, 0.2]], feet: [[0.2, -0.65, ANKLE], [-0.15, 1.05, 0.62]], toes: [[-1.2, 0], [-0.3, -0.2]], knees: [[0.6, 0.6, 0], [-0.3, 1, 0.3]] }),
  throw: pose({ glove: true, hip: [0, 0.35, 2.8], hips: 0.25, chest: 0.5, lean: 0.22, hands: [[0.35, 1.55, 5.45], [-0.7, 0.35, 3.75]], elbows: [[1, -0.1, 0.3], [-0.6, -1, 0]], feet: [[0.35, -1.1, 0.42], [-0.3, 1.3, ANKLE]], toes: [[-0.5, 0.6], [0, 0]], knees: [[0.3, 1, 0], [-0.1, 1, 0]] }),
  follow: pose({ glove: true, hip: [0, 0.55, 2.62], hips: 0.55, chest: 0.95, lean: 0.62, nod: 0.1, hands: [[-0.55, 1.25, 2.7], [-0.75, -0.25, 3.4]], elbows: [[0.7, 0.4, 0.4], [-0.5, -1, 0.2]], feet: [[0.45, -1.15, 0.95], [-0.3, 1.25, ANKLE]], toes: [[-0.3, 1.1], [0, 0]], knees: [[0.3, 1, 0], [-0.1, 1, 0]] }),
  windup: pose({ glove: true, hip: [0, 0.05, 3.02], chest: -0.35, lean: 0.12, hands: [[0.75, -1.35, 3.35], [-0.4, 0.75, 3.75]], elbows: [[0.4, -0.4, 1], [-1, -0.2, -0.3]], feet: [[0.32, -0.45, ANKLE], [-0.32, 0.45, ANKLE]] }),
  release: pose({ glove: true, hip: [0, 0.3, 2.85], chest: 0.2, lean: 0.12, hands: [[0.38, 1.45, 4.05], [-0.8, 0.25, 3.3]], elbows: [[0.5, -0.6, -0.8], [-0.7, -1, 0]], feet: [[0.32, -0.9, 0.38], [-0.28, 1.0, ANKLE]], toes: [[-0.2, 0.5], [0, 0]] }),
  cheer: pose({ mood: 'grin', does: ['fist', 'fist'], hip: [0, 0, 3.12], lean: -0.06, nod: -0.2, hands: [[1.2, 0.3, 6.55], [-1.2, 0.3, 6.55]], elbows: [[1, 0.1, -0.2], [-1, 0.1, -0.2]], feet: [[0.5, 0, ANKLE], [-0.5, 0, ANKLE]] }),
  sit: pose({ hip: [0, -0.4, 0.5], lean: 0.15, hands: [[0.6, 0.7, 1.35], [-0.6, 0.7, 1.35]], elbows: [[1, -0.2, 0], [-1, -0.2, 0]], feet: [[0.25, 1.35, ANKLE], [-0.25, 1.15, ANKLE]], knees: [[0.8, 0.3, 1], [-0.8, 0.3, 1]] }),
} satisfies Record<string, Pose>;
/** The moments in between, so nobody snaps from one thing to the next. */
const part = (a: keyof typeof KEYS, b: keyof typeof KEYS, t = 0.5): Pose => between(KEYS[a], KEYS[b], t);
export const POSES = {
  ...KEYS,
  setoff: part('stand', 'run3', 0.45),
  stoop: part('stand', 'gather'),
  lift: part('gather', 'rise'),
  wind: part('rise', 'cock'),
  whip: part('cock', 'throw'),
  ease: part('follow', 'stand'),
  raise: part('stand', 'reach', 0.6),
  offer: part('stand', 'receive', 0.6),
  draw: part('stand', 'windup', 0.55),
  sling: part('windup', 'release'),
  recover: part('release', 'stand'),
  hop: { ...part('stand', 'cheer', 0.72), mood: 'grin' as const, does: KEYS.cheer.does, glove: false },
} satisfies Record<string, Pose>;
export type PersonPose = keyof typeof POSES;

/** The batter stands to the plate and is seen from a little behind. The pitcher is on their left. */
const STANCE = pose({
  face: 2.12, hip: [0.12, -0.28, 2.72], hips: -0.12, chest: -0.28, lean: 0.24, tilt: 0.05, look: 1.05, nod: 0.05,
  hands: [[0.74, 0.42, 4.55], [0.6, 0.47, 4.4]], elbows: [[0.75, -0.5, -0.45], [-0.35, 0.6, -0.8]],
  feet: [[1.02, -0.05, ANKLE], [-0.92, 0.05, ANKLE]], toes: [[0, 0], [0.28, 0]], knees: [[-0.1, 1, 0], [0.12, 1, 0]],
  bat: unit([0.55, -0.34, 0.78]),
});
const LOAD = pose({
  hip: [0.32, -0.3, 2.7], hips: -0.3, chest: -0.55, tilt: 0.1, look: 1.1,
  hands: [[1.0, 0.2, 4.62], [0.86, 0.28, 4.48]], bat: unit([0.4, -0.56, 0.74]),
  feet: [[1.02, -0.05, ANKLE], [-0.72, 0.08, 0.72]], toes: [[0, 0], [0.2, 0.35]],
}, STANCE);
const DROP = pose({
  hip: [0.0, -0.22, 2.66], hips: 0.45, chest: 0.05, tilt: 0.12, look: 0.95, nod: 0.12,
  hands: [[0.55, 0.62, 4.02], [0.42, 0.7, 3.92]], elbows: [[0.5, -0.35, -0.8], [-0.4, 0.8, -0.3]], bat: unit([0.85, -0.45, 0.25]),
  feet: [[1.0, -0.05, 0.36], [-1.12, 0.1, ANKLE]], toes: [[0.45, 0.2], [0.55, 0]],
}, STANCE);
const CONTACT = pose({
  hip: [-0.18, -0.12, 2.68], hips: 1.15, chest: 0.95, lean: 0.16, tilt: 0.16, look: 0.5, nod: 0.3,
  hands: [[-0.2, 1.42, 3.5], [-0.33, 1.5, 3.46]], elbows: [[0.4, -0.2, -1], [-0.5, 0.3, -0.7]], bat: unit([-0.05, 1, -0.1]),
  feet: [[0.92, 0.05, 0.5], [-1.12, 0.1, ANKLE]], toes: [[1.0, 0.55], [0.7, 0]], knees: [[-0.55, 1, 0], [-0.1, 1, 0]],
}, STANCE);
const THROUGH = pose({
  hip: [-0.24, -0.08, 2.74], hips: 1.45, chest: 1.55, lean: 0.06, tilt: 0.12, look: 0.75, nod: 0.15,
  hands: [[-1.1, 1.0, 4.05], [-1.2, 0.92, 4.02]], elbows: [[0.1, 0.8, -0.8], [-0.4, -0.7, -0.5]], bat: unit([-0.98, 0.1, 0.18]),
}, CONTACT);
const WRAP = pose({
  hip: [-0.26, -0.05, 2.8], hips: 1.6, chest: 2.05, lean: 0, tilt: 0.05, look: 1.15, nod: 0,
  hands: [[-0.95, -0.25, 4.95], [-0.9, -0.38, 4.88]], elbows: [[-0.5, 0.9, 0.3], [-0.6, -0.8, 0.1]], bat: unit([0.1, -0.9, 0.3]),
}, CONTACT);
const FINISH = pose({ hands: [[-0.75, -0.45, 5.05], [-0.68, -0.55, 4.95]], chest: 2.2, look: 1.35, bat: unit([0.85, -0.45, -0.32]) }, WRAP);
const BUNT = pose({
  hip: [0, -0.3, 2.45], hips: 0.7, chest: 0.85, lean: 0.3, look: 1.0,
  hands: [[0.2, 1.25, 3.75], [-0.75, 1.15, 3.5]], elbows: [[0.7, -0.3, -0.8], [-0.7, -0.2, -0.8]], bat: unit([0.75, 0.62, 0.22]), knees: [[-0.4, 1, 0], [-0.1, 1, 0]], toes: [[0.6, 0.15], [0.6, 0]],
}, STANCE);

/** Poses to pass through, and when. Evenly spaced pictures are taken along the way. */
const film = <K extends string>(name: K, count: number, keys: [number, Pose][]) =>
  Array.from({ length: count }, (_, i): [string, Pose] => {
    const t = count === 1 ? 0 : i / (count - 1);
    const next = Math.max(1, keys.findIndex(([at]) => at >= t));
    const [[a, p], [b, q]] = [keys[next - 1], keys[next]];
    const s = (t - a) / (b - a);
    return [`${name}${i}`, between(p, q, s)];
  });
export const FILM = { ready: 6, load: 5, hit: 5, through: 9, bunt: 4 } as const;
export type BatterPose = `${keyof typeof FILM}${number}`;
const LOOSE = pose({ hip: [0.14, -0.28, 2.67], hands: [[0.72, 0.42, 4.48], [0.58, 0.47, 4.33]], bat: unit([0.38, -0.42, 0.82]) }, STANCE);
export const BATTER_POSES = Object.fromEntries([
  ...film('ready', FILM.ready, [[0, STANCE], [0.5, LOOSE], [1, between(STANCE, LOOSE, 0.15)]]),
  ...film('load', FILM.load, [[0, STANCE], [1, LOAD]]),
  ...film('hit', FILM.hit, [[0, LOAD], [0.5, DROP], [1, CONTACT]]),
  ...film('through', FILM.through, [[0, CONTACT], [0.3, THROUGH], [0.68, WRAP], [1, FINISH]]),
  ...film('bunt', FILM.bunt, [[0, STANCE], [1, BUNT]]),
]) as Record<BatterPose, Pose>;
