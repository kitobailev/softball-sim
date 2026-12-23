/** Everyone together for a picture. Each arrangement is made by hand, and a match picks its own. */
import { add, Body, dot, long, scale, sub, unit, type Light, type Vec } from './body';
import { Brush, clamp, mix, rgb, type Rgb } from './paint';
import { artyInto, cupInto, personInto, POSES, type Kit, type Look, type Pose } from './people';
import { mirrored, skeleton, turned, type Frame, type Hand, type Spot } from './pose';

export const METAL = { gold: '#E8B93A', silver: '#C3CAD6' };
/** The most people who fit in, besides whoever is being lifted. */
export const MOST = 12;
export type Lift = 'sideways' | 'shoulders';
export interface GroupOrder {
  /** Whoever is being lifted, then everyone else. */
  looks: Look[];
  lift: Lift | null;
  kit: Kit;
  seed: number;
  mascot: string | null;
  medal: string | null;
  cup: boolean;
  banner: boolean;
  /** Lifting a cup, instead of a team photo: just before, or with it up. */
  scene?: 'ready' | 'up';
}

export const STANDING: Frame = { f: [0, -1, 0], r: [-1, 0, 0], u: [0, 0, 1] };
const FLOOR = 0.29;
const two = <T extends Spot | readonly [number, number] | Hand | undefined>(a: T, b: T) => [a, b] as const;
const mk = (o: Partial<Pose>, on: Pose = POSES.stand): Pose => ({ ...on, glove: false, mood: 'grin', ...o });

// Poses that only make sense together. In all of them, right is the person's own right.
interface Arm { to: Spot; elbow: Spot; does?: Hand; fingers?: Spot; /** Round whoever is on that side. */ round?: boolean }
const hip = (side: number): Arm => ({ to: [side * 0.6, 0.12, 3.3], elbow: [side, -0.45, 0.1], does: 'fist' });
const down = (side: number): Arm => ({ to: [side * 0.8, 0.2, 2.98], elbow: [side * 0.5, -1, 0] });
/** Along a neighbour's shoulders. Where the hand rests is worked out from where they are. */
const round = (side: number): Arm => ({ to: [side * 1.9, -0.3, 4.9], elbow: [side * 0.6, -0.6, -0.6], round: true });
/** Up in the air, nearly straight. out is how far it leans away from the head. */
const up = (side: number, does: Hand, out = 0.6): Arm => ({ to: [side * (0.6 + out), 0.25, 4.95 + Math.sqrt(1.74 ** 2 - out * out)], elbow: [side, 0.1, -0.2], does });
const folded = (side: number): Arm => ({ to: [side * -0.12, 0.72, 4.05 + side * 0.09], elbow: [side, 0.3, -0.6], fingers: [-side, 0.15, 0.1] });
const holding = (right: Arm, left: Arm): Partial<Pose> => ({ hands: two(right.to, left.to), elbows: two(right.elbow, left.elbow), does: two(right.does, left.does), fingers: two(right.fingers, left.fingers) });
/** Weight on one leg, the way people really stand. */
const eased = (side: number): Partial<Pose> => ({ hip: [side * 0.12, 0, 3.08], tilt: side * -0.05, feet: two([0.36, side > 0 ? 0 : 0.35, FLOOR], [-0.36, side > 0 ? 0.35 : 0, FLOOR]), toes: two([-0.35, 0], [0.35, 0]) });
const bat = (one: 0 | 1, way: Spot): Partial<Pose> => ({ one, bat: way });

export interface Placed { pose: Pose; x: number; y: number; z?: number; turn?: number; stand?: Frame; /** Which arms go round a neighbour, right then left. */ round?: readonly [boolean, boolean] }
export interface Layout { back: Placed[]; front: Placed[]; lifted: Placed; arty: Vec }

const standing = (right: Arm, left: Arm, o: Partial<Pose> = {}): Pick<Placed, 'pose' | 'round'> => ({ pose: mk({ ...holding(right, left), ...o }), round: [!!right.round, !!left.round] });
/** On tiptoe, or stooping: the same person at a different height. */
const raise = (p: Pose, by: number): Pose => {
  const rise = ([r, f, u]: Spot): Spot => [r, f, u + by];
  return { ...p, hip: rise(p.hip), hands: two(rise(p.hands[0]), rise(p.hands[1])), ...(by > 0 ? { feet: two(rise(p.feet[0]), rise(p.feet[1])), toes: two([p.toes[0][0], by * 2.6], [p.toes[1][0], by * 2.6]) } : { feet: two([p.feet[0][0] + 0.16, p.feet[0][1], FLOOR], [p.feet[1][0] - 0.16, p.feet[1][1], FLOOR]), knees: two([0.4, 1, 0], [-0.4, 1, 0]), lean: p.lean + 0.1 }) };
};
/** Holding somebody up in front, with bent knees and both arms underneath. */
const carry = (high: number, low = 0): Pose => mk({
  hip: [0, -0.1, 2.98 - low], lean: -0.08, hands: two([0.46, 1.1, high], [-0.46, 1.1, high]), elbows: two([0.7, 0.1, -1], [-0.7, 0.1, -1]), fingers: two([-0.25, 1, 0.25], [0.25, 1, 0.25]),
  feet: two([0.6 + low * 0.3, -0.25, FLOOR], [-0.6 - low * 0.3, 0.25, FLOOR]), knees: two([0.3, 1, 0], [-0.3, 1, 0]),
});
const kneel = (o: Partial<Pose> = {}) => mk({
  hip: [0, -0.15, 1.78], lean: 0.08, feet: two([0.42, 0.72, FLOOR], [-0.34, -1.3, 0.34]), toes: two([-0.15, 0], [0, 1.3]), knees: two([0.25, 1, 0.8], [-0.1, 1, -0.8]),
  hands: two([0.42, 0.85, 2.15], [-0.6, 0.35, 2.05]), elbows: two([1, -0.1, 0], [-1, -0.5, 0]), ...o,
});
const squat = (o: Partial<Pose> = {}) => mk({
  hip: [0, -0.45, 1.3], lean: 0.3, feet: two([0.62, 0.05, FLOOR], [-0.62, 0.05, FLOOR]), toes: two([-0.45, 0], [0.45, 0]), knees: two([0.55, 1, 0.4], [-0.55, 1, 0.4]),
  hands: two([0.3, 0.95, 1.85], [-0.3, 0.95, 1.85]), elbows: two([1, 0, -0.2], [-1, 0, -0.2]), fingers: two([-0.7, 0.7, -0.3], [0.7, 0.7, -0.3]), ...o,
});
const sit = (o: Partial<Pose> = {}) => mk({ ...POSES.sit, hip: [0, -0.3, 0.45], lean: 0.02, hands: two([0.62, 0.62, 1.3], [-0.62, 0.62, 1.3]), ...o });
/** One arm up and the other as it was. */
const oneUp = (p: Pose, side: 0 | 1, does: Hand): Pose => {
  const s = side ? -1 : 1;
  const shoulder = p.hip[2] + 1.72;
  const to: Spot = [s * 1.2, 0.3 + p.lean, shoulder + 1.6];
  const pick = <T,>(a: readonly [T, T], b: T) => (side ? [a[0], b] : [b, a[1]]) as unknown as readonly [T, T];
  return { ...p, hands: pick(p.hands, to), elbows: pick(p.elbows, [s, 0, -0.2]), does: pick(p.does ?? [undefined, undefined], does), fingers: pick(p.fingers ?? [undefined, undefined], undefined) };
};
const withBat = (p: Pose): Pose => ({ ...p, ...bat(0, [0.08, 0.1, -1]), hands: two([0.85, 0.8, 2.7], p.hands[1]) });

/** Along the ground or along somebody's arms. */
const across = (toRight: boolean, facing = 0.3): Frame => {
  const u: Vec = unit([toRight ? 1 : -1, 0, 0.05]);
  const f: Vec = unit([0, -1, facing]);
  return { u, f, r: [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]] };
};
/** On one side in front of everybody, head propped on a hand. */
const LOUNGING: Placed = {
  pose: mk({
    hip: [0, 0, 3.12], tilt: 0.5, cock: 0.12, hands: two([0.42, 0.28, 3.1], [0.62, 0.16, 5.32]), elbows: two([0.6, 0.6, 0.5], [-1, 0, 0.35]), fingers: two([-0.2, 0.2, -1], [0.7, -0.1, 0.7]),
    feet: two([0.3, 0.35, 0.95], [-0.14, 0, 0.35]), toes: two([0, 0.6], [0, 0.6]), knees: two([0.5, 1, 0], [0, 1, 0]),
  }), x: -3.3, y: -2, z: 0.44, stand: across(true, 0.12),
};

/**
 * Four pictures, each composed differently. A match picks one of them, and which way round it goes.
 * shift is how far off centre the lifting is, fronts what the front row are doing (nearest the middle first), and flanks what
 * those either side of the lifting are doing (also nearest first), for someone whose middle side is their own `near` side.
 */
interface Plan {
  shift: number;
  /** The share of people in the front row, and the most there. */
  share: number;
  most: number;
  gap: number;
  fronts: (() => Pose)[];
  lounging?: boolean;
  /** How many may stand on the left and right. */
  sides: readonly [number, number];
  flanks: (near: number) => Pick<Placed, 'pose' | 'round'>[];
}
const inOrder = (near: number, a: Arm, b: Arm, o: Partial<Pose> = {}) => (near > 0 ? standing(a, b, o) : standing(b, a, o));
const higher = (p: Pick<Placed, 'pose' | 'round'>, by: number) => ({ ...p, pose: raise(p.pose, by) });
const onShoulder = (side: number): Arm => ({ to: [side * 0.62, 0.72, 4.3], elbow: [side, 0.1, -0.9] });
const PLANS: Plan[] = [
  // Close together, arms round each other
  {
    shift: 0, share: 0.42, most: 5, gap: 2.05, sides: [2, 2],
    fronts: [() => squat(), () => withBat(kneel()), () => kneel({ does: two(undefined, 'glove') }), () => squat(), () => kneel()],
    flanks: (near) => [inOrder(near, round(near), round(-near), eased(near)), higher(inOrder(near, round(near), hip(-near), eased(-near)), -0.22), inOrder(near, round(near), up(-near, 'fist'))],
  },
  // The lifting is off to one side, and everyone else is bunched on the other
  {
    shift: -1.35, share: 0.34, most: 4, gap: 1.95, sides: [1, 3],
    fronts: [() => sit(), () => oneUp(kneel(), 1, 'cap'), () => sit({ lean: -0.15 }), () => squat()],
    flanks: (near) => [higher(inOrder(near, round(near), folded(-near), eased(-near)), -0.2), inOrder(near, folded(near), folded(-near), eased(near)), higher(inOrder(near, down(near), onShoulder(-near), { ...bat(near > 0 ? 1 : 0, [-near * 0.4, -0.55, 0.74]), ...eased(near) }), 0)],
  },
  // A celebration: hardly anyone down in front, and arms in the air
  {
    shift: 0, share: 0, most: 5, gap: 4.4, sides: [2, 2],
    fronts: [() => oneUp(kneel(), 0, 'fist'), () => oneUp(kneel(), 1, 'glove'), () => sit(), () => squat(), () => squat()],
    flanks: (near) => [higher(inOrder(near, down(near), up(-near, near > 0 ? 'cap' : 'wave', 0.75)), 0.24), inOrder(near, up(near, 'fist', 0.35), up(-near, 'fist', 0.8), eased(near)), inOrder(near, down(near), up(-near, 'wave'))],
  },
  // Someone lounging along the front
  {
    shift: 0.75, share: 0.4, most: 5, gap: 2.3, sides: [2, 2], lounging: true,
    fronts: [() => kneel(), () => squat(), () => withBat(kneel()), () => squat()],
    flanks: (near) => [higher(inOrder(near, round(near), up(-near, 'cap', 0.7), eased(-near)), 0), higher(inOrder(near, round(near), hip(-near), eased(near)), 0.2), inOrder(near, round(near), down(-near))],
  },
];

/** The other way round. */
const flipped = (p: Placed): Placed => {
  const over = ([x, y, z]: Vec): Vec => [-x, y, z];
  return { ...p, x: -p.x, turn: p.turn && -p.turn, pose: mirrored(p.pose), round: p.round && [p.round[1], p.round[0]], stand: p.stand && { u: over(p.stand.u), f: over(p.stand.f), r: scale(over(p.stand.r), -1) } };
};
/** How people hold their heads: how far towards whoever is being lifted, how far tipped, and nodding. Nobody is given the same as the person beside them. */
const HEADS = [
  { mood: 'grin', to: 0.05, cock: 0.12, nod: 0 },
  { mood: 'laugh', to: 0.5, cock: -0.1, nod: -0.06 },
  { mood: 'smile', to: 0.12, cock: -0.17, nod: 0.03 },
  { mood: 'grin', to: 0.78, cock: 0.05, nod: -0.1 },
  { mood: 'laugh', to: -0.12, cock: 0.17, nod: -0.16 },
  { mood: 'smile', to: -0.32, cock: 0.08, nod: 0 },
  { mood: 'grin', to: -0.5, cock: -0.09, nod: 0 },
] as const;

/** Where everyone goes, for this many people besides whoever is lifted. */
export function arrange(n: number, how: Lift | null, way: number): Layout {
  // It takes two to lift anyone.
  const lift = n > 1 ? how : null;
  const plan = PLANS[way % PLANS.length];
  const flip = Math.floor(way / PLANS.length) % 2 === 1;
  const lifting = lift === 'sideways' ? Math.min(4, n) : lift === 'shoulders' ? 2 : Math.min(1, n);
  const shift = n - lifting > 2 && lift ? plan.shift * (lift === 'shoulders' ? 1.2 : 1) : 0;
  const back: Placed[] = [];
  let lifted: Placed = { ...standing(hip(1), up(-1, 'wave'), eased(1)), x: 0, y: 1.6 };
  let face = shift;
  if (lift === 'sideways') {
    const high = 3.72;
    const places = lifting === 4 ? [-2.35, -0.82, 0.78, 2.3] : lifting === 3 ? [-1.4, -0.05, 1.25] : [-0.85, 0.85];
    // Bent at the knees by different amounts, so their heads make an uneven line
    places.forEach((x, i) => back.push({ pose: carry(high, i === lifting - 1 ? -0.14 : [0, 0.17, -0.08, 0.1, 0.04][(i + way) % 5]), x: x + shift, y: 2 + (i % 2) * 0.14 }));
    // The upper arm does something different each time, and the lower one rests on their chest.
    const upper: Pick<Pose, 'hands' | 'elbows' | 'does' | 'fingers'>[] = [
      { hands: two([2.25, 0.4, 5.3], [-0.02, 0.5, 4.05]), elbows: two([1, 0.2, 0], [-1, 0.5, -0.2]), fingers: two(undefined, [0.3, 0.1, -0.95]), does: two('wave', undefined) },
      { hands: two([0.55, 0.3, 3.2], [-0.1, 0.42, 5.75]), elbows: two([1, 0.2, -0.3], [-0.7, 0.8, 0.2]), does: two('fist', undefined) },
      { hands: two([2.2, 0.35, 5.55], [-0.02, 0.5, 4.05]), elbows: two([1, 0.2, 0], [-1, 0.5, -0.2]), fingers: two(undefined, [0.3, 0.1, -0.95]), does: two('fist', undefined) },
      { hands: two([2.25, 0.4, 5.2], [-0.02, 0.5, 4.05]), elbows: two([1, 0.2, 0], [-1, 0.5, -0.2]), fingers: two(undefined, [0.3, 0.1, -0.95]), does: two('cap', undefined) },
    ];
    lifted = {
      pose: mk({ hip: [0, 0, 3.12], lean: 0.02, cock: 0.3, ...upper[way % 4], feet: two([0.1, 0.12, 0.42], [-0.12, 0.3, 0.55]), toes: two([0, 0.8], [0, 0.8]), knees: two([0, 1, 0], [0, 1, 0]) }),
      x: -3.4 + shift, y: 0.95, z: high + 0.4, stand: across(true),
    };
    face = shift + 2;
  } else if (lift === 'shoulders') {
    for (const side of [-1, 1]) {
      const inner = -side as 1 | -1;
      // For someone facing us, their own right is on the left of the picture.
      const near: Arm = { to: [inner * -0.62, 0.55, 4.75], elbow: [inner * -1, 0.5, -0.4], does: 'fist' };
      const far: Arm = { to: [inner * -0.1, 0.72, 4.45], elbow: [inner, 0.3, -1], fingers: [inner * -1, 0.3, 0.2] };
      const p = inner * -1 > 0 ? standing(near, far) : standing(far, near);
      back.push({ pose: { ...p.pose, hip: [0, -0.05, 2.98], cock: inner * 0.14, look: 0, feet: two([0.6, -0.1, FLOOR], [-0.6, 0.2, FLOOR]) }, x: side * 0.98 + shift, y: 2 });
    }
    const does = [two<Hand>('fist', 'fist'), two<Hand>('wave', 'cap'), two<Hand>('wave', 'wave'), two<Hand>('glove', 'fist')][way % 4];
    const wide = [0.35, 0.7, 0.95, 0.5][way % 4];
    const high = 2.28 + Math.sqrt(1.72 ** 2 - wide * wide);
    lifted = { pose: mk({ hip: [0, 0, 0.46], lean: -0.03, does, hands: two([0.6 + wide, 0.3, high], [-0.6 - wide * 0.8, 0.35, high + 0.05]), elbows: two([1, 0.2, -0.3], [-1, 0.2, -0.3]), feet: two([0.72, 0.85, -0.85], [-0.72, 0.85, -0.85]), toes: two([-0.2, 0.5], [0.2, 0.5]), knees: two([0.35, 1, 0.6], [-0.35, 1, 0.6]) }), x: shift, y: 1.95, z: 4.98 };
  } else if (lifting) back.push({ ...standing(round(1), round(-1), eased(1)), x: how && !lift ? 1.5 : 0, y: 2.1 });

  const rest = n - lifting;
  const room = plan.sides[0] + plan.sides[1] + Math.max(0, lifting - 1 + 2);
  const front = Math.min(plan.most, rest, Math.max(rest - room, Math.min(2, rest - 1), Math.round((n - (lift === 'shoulders' ? 0 : 1)) * plan.share)));
  const beside = Math.max(0, rest - front);
  const [left, right] = [0, 1].map((i) => Math.min(plan.sides[i], i ? Math.ceil((beside * plan.sides[1]) / (plan.sides[0] + plan.sides[1])) : beside));
  const xs = back.map((p) => p.x);
  const edges = [Math.min(...xs, 0), Math.max(...xs, 0)];
  let more = beside;
  for (const [side, most] of [[1, right], [-1, left]] as const) {
    const near = side;
    plan.flanks(near).slice(0, Math.min(most, more)).forEach((p, i) => {
      more--;
      back.push({ ...p, x: edges[side > 0 ? 1 : 0] + side * (1.55 + i * 1.55), y: 2.05 - i * 0.28 + (i % 2) * 0.2, turn: side * -0.16 * (i + 1) });
    });
  }
  // A big squad: the last few are behind on tiptoe, seen between shoulders.
  const row1 = back.map((p) => p.x).sort((a, b) => a - b);
  const between = row1.slice(1).map((x, i) => (x + row1[i]) / 2).filter((x) => Math.abs(x - shift) > (lift === 'shoulders' ? 0.9 : 0)).sort((a, b) => Math.abs(b) - Math.abs(a));
  between.slice(0, more).forEach((x, i) => back.push({ pose: raise(mk({ ...holding(up(1, i % 2 ? 'wave' : 'fist', 0.25), up(-1, i % 2 ? 'fist' : 'wave', 0.25)), hip: [0, 0, 3.12] }), 0.2), x, y: 3.8, z: 0.05 }));

  // The front row, spread evenly, with the ones in the middle nearest.
  const row: Placed[] = [];
  const kneeling = plan.lounging && front > 1 ? front - 1 : front;
  const middle = shift ? -shift * 0.55 : 0;
  for (let i = 0; i < kneeling; i++) {
    const at = i - (kneeling - 1) / 2;
    const gap = Math.min(plan.gap, 9.2 / Math.max(1, kneeling - 1));
    const x = at * gap + middle;
    // Nobody kneels up in front of whoever is being lifted, or the two underneath.
    const low = lift && Math.abs(x - face) < (lift === 'sideways' ? 1 : 1.5);
    let pose = low ? ((i + way) % 3 ? squat() : sit()) : plan.fronts[(i + (way >> 3)) % plan.fronts.length]();
    // Nor waves anything in front of their face.
    if (lift === 'sideways' && Math.abs(x - face) < 2.6 && pose.hands.some((h) => h[2] > 4)) pose = kneel();
    row.push({ pose, x, y: -0.9 + Math.abs(at) * 0.35 - (i % 2) * 0.2, turn: x * -0.09 });
  }
  if (kneeling < front) {
    row.forEach((p) => (p.y += 0.5));
    row.push({ ...LOUNGING, x: LOUNGING.x + middle });
  }
  // Everyone is pleased, each in their own way.
  const everyone = [...back, ...row].sort((a, b) => a.x - b.x);
  everyone.forEach((p, i) => {
    const h = HEADS[(i * 3 + way) % HEADS.length];
    const lying = p.stand !== undefined;
    p.pose = { ...p.pose, mood: h.mood, look: lying ? 0 : Math.sign(face - p.x || 1) * h.to, cock: (p.pose.cock ?? 0) + (lying ? 0 : h.cock), nod: p.pose.nod + h.nod };
  });
  lifted.pose = { ...lifted.pose, mood: way % 3 ? 'laugh' : 'grin' };
  // The mascot sits in the widest gap near the middle, or beside whoever is lounging.
  const gaps = [...row.map((p) => p.x), -5.6, 5.6].sort((a, b) => a - b);
  const spot = kneeling < front ? middle + 4.1 : gaps.slice(1).map((x, i) => ({ x: (x + gaps[i]) / 2, wide: x - gaps[i] })).filter((g) => Math.abs(g.x) < 3.6).sort((a, b) => b.wide - a.wide)[0]?.x ?? 0;
  const all = { back, front: row, lifted, arty: [spot, -2.9, 0] as Vec };
  return flip ? { back: back.map(flipped), front: row.map(flipped), lifted: flipped(lifted), arty: [-spot, -2.9, 0] } : all;
}
/** How somebody stands in the picture. */
const standOf = (p: Placed) => p.stand ?? turned(STANDING, p.turn ?? 0);
const bones = (p: Placed, look?: Look) => skeleton(p.pose, 0.5 + (look?.build ?? 1) * 0.5, look?.frame, standOf(p));
/** Puts every arm that goes round a neighbour where it belongs: hand on the far shoulder, fingers over the front. */
export function settle(row: Placed[], looks: Look[] = []): Placed[] {
  const tall = (i: number) => looks[i]?.height ?? 1;
  const inPicture = (i: number, v: Vec): Vec => add([row[i].x, row[i].y, row[i].z ?? 0], v, tall(i));
  return row.map((p, me) => {
    if (!p.round || !(p.round[0] || p.round[1])) return p;
    const k = standOf(p);
    const own = bones(p, looks[me]).arms;
    const [hands, elbows, fingers, does] = [[...p.pose.hands], [...p.pose.elbows], [...(p.pose.fingers ?? [undefined, undefined])], [...(p.pose.does ?? [undefined, undefined])]];
    const local = (v: Vec): Vec => [dot(v, k.r), dot(v, k.f), dot(v, k.u)];
    for (const i of [0, 1] as const) if (p.round[i]) {
      const way = Math.sign(k.r[0]) * (i ? -1 : 1);
      const reach = row.map((q, j) => ({ j, far: (q.x - p.x) * way, deep: Math.abs(q.y - p.y) })).filter((q) => q.far > 0.6 && q.far < 2.3 && q.deep < 1).sort((a, b) => a.far - b.far)[0];
      if (!reach) {
        const a = hip(i ? -1 : 1);
        [hands[i], elbows[i], fingers[i], does[i]] = [a.to, a.elbow, a.fingers, a.does];
        continue;
      }
      const from = inPicture(me, own[i].shoulder);
      const theirs = bones(row[reach.j], looks[reach.j]).arms.map((a) => inPicture(reach.j, a.shoulder)).sort((a, b) => (b[0] - a[0]) * way);
      const over = (s: Vec): Vec => [s[0] - way * 0.1, s[1] + 0.12, s[2] + 0.27];
      const to = theirs.map(over).find((s) => long(sub(s, from)) < 1.82 * tall(me)) ?? over(theirs[1]);
      hands[i] = local(scale(sub(to, [p.x, p.y, p.z ?? 0]), 1 / tall(me)));
      fingers[i] = local([way * 0.35, -0.85, -0.45]);
      does[i] = undefined;
    }
    return { ...p, pose: { ...p.pose, hands: two(hands[0], hands[1]), elbows: two(elbows[0], elbows[1]), fingers: two(fingers[0], fingers[1]), does: two(does[0], does[1]) } };
  });
}
/** Holding the top edge of a banner. */
const behindBanner = (p: Placed): Placed => ({ ...p, turn: 0, y: 0, pose: squat({ hip: [0, -0.3, 1.55], lean: 0.12, cock: p.pose.cock, look: p.pose.look, nod: p.pose.nod, mood: p.pose.mood, does: ['fist', 'fist'], fingers: undefined, hands: two([0.62, 1.25, 1.9], [-0.62, 1.25, 1.9]), elbows: two([1, -0.2, -0.2], [-1, -0.2, -0.2]) }) });

/** The first of the team with the cup, and the rest gathered round. */
function cupScene(body: Body, o: GroupOrder) {
  const lifting = o.scene === 'up';
  const [who, ...rest] = o.looks;
  const joy = [standing(up(1, 'fist'), hip(-1)), standing(up(1, 'wave', 0.4), up(-1, 'fist')), standing(down(1), up(-1, 'cap')), standing(onShoulder(1), hip(-1), bat(0, [0.4, -0.55, 0.74]))].map((p) => p.pose);
  const clap = (n: number) => mk({ ...holding({ to: [0.1, 0.95, 4.1 + (n % 2) * 0.25], elbow: [1, 0, -0.6] }, { to: [-0.1, 0.98, 4.1 + (n % 2) * 0.25], elbow: [-1, 0, -0.6] }), ...eased(n % 2 ? 1 : -1) });
  const spots = [[-1.95, 1.0], [1.95, 1.1], [-3.5, 0.5], [3.5, 0.6], [-0.95, 2.6], [1.0, 2.7], [-2.75, 2.5], [2.8, 2.6]] as const;
  spots.slice(0, rest.length).forEach(([x, y], i) => {
    const h = HEADS[(i * 3 + o.seed) % HEADS.length];
    const base = lifting ? { ...joy[(i + o.seed) % joy.length], ...eased(i % 2 ? -1 : 1) } : clap(i);
    const pose = { ...raise(base, [0, 0.2, -0.16, 0.08][i % 4]), mood: h.mood, look: Math.sign(-x) * Math.max(0.15, h.to), cock: h.cock, nod: h.nod };
    personInto(body, pose, o.kit, rest[i], { at: [x, y, 0], stand: turned(STANDING, -x * 0.16), medal: o.medal ?? undefined });
  });
  const pose = lifting
    ? mk({ ...POSES.cheer, nod: -0.32, lean: -0.1, hands: two([0.5, 0.35, 6.3], [-0.5, 0.35, 6.3]), feet: two([0.62, 0.1, FLOOR], [-0.62, -0.1, FLOOR]) })
    : mk({ hands: two([0.62, 1.05, 3.35], [-0.62, 1.05, 3.35]), elbows: two([1, -0.6, -0.4], [-1, -0.6, -0.4]), nod: 0.2 });
  personInto(body, pose, o.kit, who, { at: [0, -0.7, 0], medal: o.medal ?? undefined });
  // Held in their hands, however tall they are
  cupInto(body, scale(lifting ? [0, -1.05, 6.35] : [0, -2.0, 2.55], who.height), o.medal ?? METAL.gold);
}

export const BANNER = { half: 5.7, low: 0.32, high: 1.95, y: -1.62 };
export function groupInto(body: Body, o: GroupOrder) {
  if (o.scene) return cupScene(body, o);
  const [lifted, ...others] = o.lift ? o.looks : [null, ...o.looks];
  const n = Math.min(MOST, others.length);
  // Nobody can lie down behind a banner.
  const plan = arrange(n, o.lift, o.banner && o.seed % 4 === 3 ? o.seed + 1 : o.seed);
  const add = (p: Placed, look: Look) => personInto(body, p.pose, o.kit, look, { at: [p.x, p.y, p.z ?? 0], stand: standOf(p), medal: o.medal ?? undefined });
  const back = plan.back;
  const places = [...back, ...(o.banner ? plan.front.map(behindBanner) : plan.front)];
  if (o.cup && places.length) {
    // Whoever is on the end of the back row holds the cup up.
    const end = plan.back.reduce((a, b) => (b.x > a.x ? b : a));
    end.round = undefined;
    end.pose = { ...POSES.cheer, hands: two([0.5, 0.35, 6.45], [-0.5, 0.35, 6.45]) };
    end.turn = 0;
    end.x += 0.5;
    cupInto(body, [end.x, end.y - 0.35, 6.35 * others[back.indexOf(end)]!.height], o.medal ?? METAL.gold);
  }
  [...settle(places.slice(0, back.length), others as Look[]), ...places.slice(back.length)].forEach((p, i) => add(p, others[i]!));
  if (lifted) add(plan.lifted, lifted);
  if (o.mascot === 'arty') artyInto(body, o.banner ? [-BANNER.half - 0.9, -1.2, 0] : plan.arty, 0.92);
  if (o.banner) {
    const { half, low, high, y } = BANNER;
    const [cloth, trim] = [rgb(o.kit.sleeves), rgb('#F6F2E8')];
    body.surface(60, 10, (u, v) => {
      const x = (u * 2 - 1) * half;
      return [x, y + 0.06 * Math.sin(x * 2.1 + 0.4), high - v * (high - low) + 0.05 * Math.sin(x * 1.3)];
    }, (_, v) => (Math.abs(v - 0.09) < 0.025 || Math.abs(v - 0.91) < 0.025 ? trim : cloth));
  }
}

/** The end of a warm day: everything a little gold, and darker towards the corners. */
export function warm(b: Brush, amount = 1) {
  const gold: Rgb = [255, 190, 110];
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const i = (y * b.w + x) * 4;
    const [u, v] = [(x / b.w) * 2 - 1, (y / b.h) * 2 - 1];
    const edge = 1 - 0.3 * amount * clamp((u * u + v * v - 0.55) / 1.45, 0, 1);
    const c = mix([b.data[i], b.data[i + 1], b.data[i + 2]], gold, 0.07 * amount);
    for (let k = 0; k < 3; k++) b.data[i + k] = c[k] * edge;
  }
}
/** Low sun from the side the park's sun is on, so shadows are long and one edge of everyone is bright. */
export const evening = (across: number): Light => {
  const x = Math.sign(across - 0.5) || 1;
  return { sun: unit([x * 0.85, -0.55, 0.52]), rim: 2.2 };
};
