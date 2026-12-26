/** Someone outside the office before softball, with the bats in a bag on wheels and an eye on the time. No browser needed. */
import { mix, ramp, rgb, type Brush } from './paint';
import { between, POSES, type Pose } from './people';

/** Feet from the middle of the person to the middle of the bag, and how high its handle is. */
export const BAG = { off: 1.72, handle: 3.62 };

const easy: Pose = {
  ...POSES.stand,
  glove: false,
  face: 0.12,
  hip: [-0.1, 0, 3.1],
  tilt: -0.03,
  mood: 'smile',
  // One hand on the handle of the bag, the other by their side
  hands: [[1.6, 0.1, 3.52], [-0.84, 0.2, 2.96]],
  elbows: [[0.6, -1, -0.2], [-0.6, -1, 0]],
  feet: [[0.5, 0.12, 0.29], [-0.36, -0.05, 0.29]],
  does: ['fist', 'fist'],
};
/** The wrist comes up across the chest, and the head goes down to it. */
const looking: Pose = { ...easy, hands: [easy.hands[0], [-0.1, 0.98, 4.42]], elbows: [easy.elbows[0], [-1, -0.1, -0.7]], look: 0.3, nod: 0.56, chest: 0.06 };
const upTheRoad: Pose = { ...easy, look: 0.95, nod: -0.04, chest: 0.16 };

const smooth = (t: number) => t * t * (3 - 2 * t);
const held = (p: Pose): Pose => ({ ...p, fingers: [[0.05, 0.35, -1], undefined] });
/** The pictures it takes to look at a watch, and to look up the road. The first is standing still, for both. */
export const STEPS = { watch: 14, road: 8 };
export type Move = keyof typeof STEPS;
export function waitingPose(move: Move, step: number): Pose {
  const t = step / STEPS[move];
  if (move === 'road') return held(between(easy, upTheRoad, t));
  // The arm starts first, and the eyes follow it
  const [arm, eyes] = [between(easy, looking, t), smooth(Math.max(0, (t - 0.25) / 0.75))];
  return held({ ...arm, look: looking.look * eyes, nod: easy.nod + (looking.nod - easy.nod) * eyes });
}

/** The pictures in two steps, for someone small on a map. */
export const STRIDE = 4;
/** Off they go, to the right or to the left, with the bag rolling along behind. */
export function wheelingPose(step: number, way: 1 | -1): Pose {
  const swing = Math.sin((step / STRIDE) * Math.PI * 2);
  const lift = Math.abs(Math.cos((step / STRIDE) * Math.PI * 2));
  return {
    ...easy,
    face: way * 1.15,
    lean: 0.06,
    look: 0,
    hip: [0, 0, 3.05 + 0.08 * lift],
    hands: [[0.7, way > 0 ? -1.25 : 0.4 - swing * 0.6, 3.3], [-0.7, way > 0 ? 0.4 + swing * 0.6 : -1.25, 3.3]],
    elbows: [[0.5, -1, -0.2], [-0.5, -1, -0.2]],
    feet: [[0.24, 0.95 * swing, 0.29 + (swing > 0 ? 0.1 : 0.22) * (1 - lift)], [-0.24, -0.95 * swing, 0.29 + (swing > 0 ? 0.22 : 0.1) * (1 - lift)]],
  };
}

/** A tall black bat bag on two wheels, with its handle pulled up and a couple of bats showing. Its feet are at x, y, and s is game pixels to the foot. */
export function batBag(b: Brush, x: number, y: number, s: number) {
  const at = (r: number, u: number): [number, number] => [x + r * s, y - u * s];
  const limb = (colour: string, r0: number, u0: number, w0: number, r1: number, u1: number, w1 = w0) => b.limb(ramp(colour), ...at(r0, u0), w0 * s, ...at(r1, u1), w1 * s);
  const black = ramp('#292A34');
  const edge = rgb('#A3A1B0');
  // Its shadow on the pavement
  b.shape(rgb('#181A2C'), [at(-0.75, 0.1), at(0.7, 0.1), at(0.55, -0.12), at(-0.95, -0.12)], undefined, 0.35);
  // The handle, on two steel rods
  for (const r of [-0.24, 0.24]) limb('#B9BDC8', r, 2.5, 0.045, r, BAG.handle);
  limb('#3A3B47', -0.3, BAG.handle, 0.085, 0.3, BAG.handle);
  // Two bats, handle end up
  for (const [r, u, grip] of [[-0.36, 3.34, '#C52F2F'], [0.02, 3.16, '#E8E4DA']] as const) {
    limb(grip, r, 2.5, 0.075, r - 0.04, u);
    limb('#D6A65C', r - 0.04, u + 0.04, 0.11, r - 0.04, u + 0.06);
  }
  // Wheels, either side at the bottom
  for (const r of [-0.5, 0.5]) {
    limb('#1F2028', r, 0.2, 0.21, r, 0.2);
    limb('#A9ADB5', r, 0.2, 0.09, r, 0.2);
  }
  const body = (grow: number) => [at(-0.5 - grow, 0.2 - grow), at(0.5 + grow, 0.2 - grow), at(0.53 + grow, 2.45), at(0.4 + grow / 2, 2.72 + grow), at(-0.4 - grow / 2, 2.72 + grow), at(-0.53 - grow, 2.45)];
  b.shape(edge, body(0.07));
  b.shape(black, body(0));
  // The side nearest the light, a zip over the top and down, and a pocket
  b.shape(mix(black[3], edge, 0.35), [at(0.36, 0.24), at(0.5, 0.24), at(0.53, 2.45), at(0.4, 2.68)]);
  const zip = mix(black[2], edge, 0.6);
  b.line(zip, ...at(-0.36, 1.5), ...at(-0.36, 2.4), 0.05 * s);
  b.line(zip, ...at(-0.36, 2.4), ...at(0.28, 2.4), 0.05 * s);
  b.line(zip, ...at(-0.4, 1.3), ...at(0.28, 1.3), 0.05 * s);
  b.line(zip, ...at(-0.4, 0.55), ...at(0.28, 0.55), 0.05 * s);
  b.line(zip, ...at(-0.4, 0.55), ...at(-0.4, 1.3), 0.05 * s);
}
