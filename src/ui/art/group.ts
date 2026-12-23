/** Everyone together for a picture. Each arrangement is made by hand, and a match picks its own. */
import { Body, unit, type Light, type Vec } from './body';
import { Brush, clamp, mix, rgb, type Rgb } from './paint';
import { artyInto, cupInto, personInto, POSES, type Kit, type Look, type Pose } from './people';
import { turned, type Frame, type Spot } from './pose';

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
const two = <T extends Spot | readonly [number, number]>(a: T, b: T) => [a, b] as const;
const mk = (o: Partial<Pose>, on: Pose = POSES.stand): Pose => ({ ...on, glove: false, smile: true, ...o });

// Poses that only make sense together. In all of them, right is the person's own right.
type Arm = readonly [Spot, Spot];
/** An arm along a neighbour's shoulders. side is 1 for the person's own right. */
const round = (side: number, up = 0): Arm => [[side * 1.9, -0.3, 4.78 + up], [side * 0.7, -0.5, -0.75]];
const hip = (side: number): Arm => [[side * 0.66, 0.02, 3.35], [side, -0.35, 0]];
const down = (side: number): Arm => [[side * 0.82, 0.2, 2.98], [side * 0.5, -1, 0]];
const fist = (side: number): Arm => [[side * 1.05, 0.35, 6.25], [side, 0.2, -0.3]];
const stand = (right: Arm, left: Arm, o: Partial<Pose> = {}) => mk({ hands: two(right[0], left[0]), elbows: two(right[1], left[1]), ...o });
/** Weight on one leg, the way people really stand. */
const eased = (side: number): Partial<Pose> => ({ hip: [side * 0.12, 0, 3.08], tilt: side * -0.05, feet: two([0.36, side > 0 ? 0 : 0.35, FLOOR], [-0.36, side > 0 ? 0.35 : 0, FLOOR]), toes: two([-0.35, 0], [0.35, 0]) });
/** Holding somebody up in front, with bent knees and both arms underneath. */
const carry = (high: number, o: Partial<Pose> = {}) => mk({
  hip: [0, -0.1, 2.95], lean: -0.08, hands: two([0.48, 1.12, high], [-0.48, 1.12, high]), elbows: two([0.7, 0.1, -1], [-0.7, 0.1, -1]),
  feet: two([0.6, -0.25, FLOOR], [-0.6, 0.25, FLOOR]), knees: two([0.3, 1, 0], [-0.3, 1, 0]), ...o,
});
const kneel = (o: Partial<Pose> = {}) => mk({
  hip: [0, -0.15, 1.78], lean: 0.08, feet: two([0.42, 0.72, FLOOR], [-0.34, -1.3, 0.34]), toes: two([-0.15, 0], [0, 1.3]), knees: two([0.25, 1, 0.8], [-0.1, 1, -0.8]),
  hands: two([0.42, 0.85, 2.15], [-0.6, 0.35, 2.05]), elbows: two([1, -0.1, 0], [-1, -0.5, 0]), ...o,
});
const squat = (o: Partial<Pose> = {}) => mk({
  hip: [0, -0.45, 1.3], lean: 0.3, feet: two([0.62, 0.05, FLOOR], [-0.62, 0.05, FLOOR]), toes: two([-0.45, 0], [0.45, 0]), knees: two([0.55, 1, 0.4], [-0.55, 1, 0.4]),
  hands: two([0.12, 1.15, 1.75], [-0.14, 1.2, 1.8]), elbows: two([1, 0, -0.2], [-1, 0, -0.2]), ...o,
});
const sit = (o: Partial<Pose> = {}) => mk({ ...POSES.sit, hip: [0, -0.3, 0.45], lean: 0.02, hands: two([0.62, 0.62, 1.3], [-0.62, 0.62, 1.3]), ...o });
const bat = (one: 0 | 1, way: Spot): Partial<Pose> => ({ one, bat: way });

export interface Placed { pose: Pose; x: number; y: number; z?: number; turn?: number; stand?: Frame }
export interface Layout { back: Placed[]; front: Placed[]; lifted: Placed; arty: Vec }

/** The front row, by how many are in it. Two ways each. Whoever holds the mascot is always in it. */
const FRONTS: Record<number, [Placed[], Placed[]]> = {
  0: [[], []],
  1: [[{ pose: squat(), x: -0.6, y: -0.6 }], [{ pose: kneel(), x: 0.6, y: -0.6 }]],
  2: [
    [{ pose: kneel({ look: -0.2 }), x: -1.9, y: -0.5, turn: 0.25 }, { pose: squat({ cock: 0.08 }), x: 1.6, y: -0.8, turn: -0.15 }],
    [{ pose: sit(), x: -1.4, y: -1 }, { pose: kneel({ cock: -0.1 }), x: 1.9, y: -0.5, turn: -0.3 }],
  ],
  3: [
    [{ pose: kneel({ cock: 0.08 }), x: -2.6, y: -0.4, turn: 0.35 }, { pose: sit({ cock: -0.08 }), x: -0.2, y: -1.2 }, { pose: squat({ look: 0.15 }), x: 2.4, y: -0.6, turn: -0.25 }],
    [{ pose: squat(), x: -2.3, y: -0.5, turn: 0.3 }, { pose: squat({ cock: 0.12, hands: two([0.5, 1.0, 1.7], [-1.75, 0.1, 3.1]), elbows: two([1, 0, 0], [-0.7, -0.6, 0.2]) }), x: 0.3, y: -0.9 }, { pose: kneel({ ...bat(0, [0.05, 0.1, -1]), hands: two([0.75, 0.85, 2.75], [-0.6, 0.35, 2.05]) }), x: 2.7, y: -0.4, turn: -0.35 }],
  ],
  4: [
    [{ pose: kneel({ ...bat(0, [0.1, 0.1, -1]), hands: two([0.85, 0.8, 2.7], [-0.6, 0.35, 2.05]), cock: 0.06 }), x: -3.7, y: -0.3, turn: 0.4 }, { pose: squat({ look: -0.15 }), x: -1.5, y: -0.9, turn: 0.1 }, { pose: sit({ cock: -0.1, hands: two([1.0, -0.55, 0.4], [-0.62, 0.62, 1.3]), lean: -0.12 }), x: 0.8, y: -1.4 }, { pose: kneel({ look: 0.2 }), x: 3.1, y: -0.5, turn: -0.35 }],
    [{ pose: squat({ cock: 0.1 }), x: -3.2, y: -0.4, turn: 0.35 }, { pose: sit({ look: 0.2 }), x: -1.0, y: -1.3, turn: 0.1 }, { pose: kneel({ cock: -0.05, hands: two([1.75, 0.1, 3.2], [-0.6, 0.35, 2.05]), elbows: two([0.7, -0.6, 0.2], [-1, -0.5, 0]) }), x: 1.3, y: -0.7 }, { pose: squat({ hands: two([0.5, 1.0, 1.75], [-0.8, 0.6, 4.3]), elbows: two([1, 0, 0], [-1, 0.2, -0.3]) }), x: 3.5, y: -0.5, turn: -0.3 }],
  ],
  5: [
    [{ pose: kneel({ cock: 0.08 }), x: -4.5, y: -0.1, turn: 0.45 }, { pose: squat({ look: -0.2 }), x: -2.4, y: -0.8, turn: 0.2 }, { pose: sit(), x: -0.1, y: -1.5 }, { pose: squat({ cock: -0.12 }), x: 2.1, y: -0.9, turn: -0.1 }, { pose: kneel({ ...bat(0, [0.05, 0.12, -1]), hands: two([0.8, 0.85, 2.7], [-0.6, 0.35, 2.05]) }), x: 4.4, y: -0.2, turn: -0.4 }],
    [{ pose: squat({ cock: 0.1 }), x: -4.2, y: -0.2, turn: 0.4 }, { pose: kneel({ look: -0.15 }), x: -2.1, y: -0.7, turn: 0.15 }, { pose: squat({ cock: 0.06 }), x: 0.1, y: -1.1 }, { pose: sit({ cock: -0.12, look: 0.2 }), x: 2.3, y: -1.4, turn: -0.2 }, { pose: kneel(), x: 4.5, y: -0.2, turn: -0.45 }],
  ],
};
/** People on the ends of the back row, outside whoever is doing the lifting. Nearest the middle first. side is 1 on the right of the picture. */
const ends = (side: number, n: number, way: number): Pose[] => {
  // Someone on the right of the picture has their own right arm towards the middle.
  const [near, out] = [side, -side];
  const arms = (a: Arm, b: Arm) => (near > 0 ? stand(a, b, {}) : stand(b, a, {}));
  const raised: Arm = [[out * 1.0, 0.4, 5.75], [out, 0.2, -0.4]];
  const list = [
    [{ ...arms(round(near), n > 1 ? round(out) : hip(out)), ...eased(near), cock: near * 0.1 }, { ...arms(round(near), n > 1 ? round(out) : fist(out)), ...eased(out) }],
    [{ ...arms(round(near), raised), ...bat(out > 0 ? 0 : 1, [out * 0.35, 0.1, 1]), ...eased(near), look: 0.1 }, { ...arms(round(near), down(out)), ...eased(out), cock: near * 0.12 }],
  ];
  return list.slice(0, n).map((two, i) => two[(way + i) % 2]);
};
/** Lying along the arms of whoever is behind. */
const across = (toRight: boolean): Frame => {
  const u: Vec = unit([toRight ? 1 : -1, 0, 0.05]);
  const f: Vec = unit([0, -1, 0.3]);
  return { u, f, r: [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]] };
};
/** Where everyone goes, for this many people besides whoever is lifted. */
export function arrange(n: number, how: Lift | null, way: number): Layout {
  // It takes two to lift anyone.
  const lift = n > 1 ? how : null;
  const holding = lift === 'sideways' ? Math.min(4, n) : lift === 'shoulders' ? Math.min(2, n) : 0;
  const front = Math.min(5, Math.max(0, n < 6 ? n - holding - (n > holding + 1 ? 1 : 0) : Math.round((n - (lift === 'shoulders' ? 0 : 1)) * 0.42)));
  const rest = n - holding - front;
  const back: Placed[] = [];
  let lifted: Placed = { pose: stand(hip(1), fist(-1), eased(1)), x: 0, y: 1.6 };
  if (lift === 'sideways') {
    const high = 3.72;
    const places = holding === 4 ? [-2.35, -0.82, 0.78, 2.3] : holding === 3 ? [-1.4, -0.05, 1.25] : holding === 2 ? [-0.85, 0.85] : [0];
    places.forEach((x, i) => back.push({ pose: carry(high, { look: [0.25, -0.1, 0.12, -0.25][(i + way) % 4], cock: [0.06, -0.1, 0.1, -0.04][(i + way) % 4], hip: [0, -0.1, 2.95 + (i % 2) * 0.06] }), x, y: 2 + (i % 2) * 0.12 }));
    const right = way % 2 === 0;
    const top = right ? 0 : 1;
    // One arm up, the other round the neck of whoever has the shoulders
    const hands: [Spot, Spot] = top === 0 ? [[1.75, 0.35, 5.6], [-0.25, 0.7, 4.0]] : [[0.25, 0.7, 4.0], [-1.75, 0.35, 5.6]];
    lifted = { pose: mk({ hip: [0, 0, 3.12], lean: 0.02, cock: right ? 0.3 : -0.3, look: 0, hands, elbows: two([1, 0.2, 0], [-1, 0.2, 0]), feet: two([0.1, 0.12, 0.42], [-0.12, 0.3, 0.55]), toes: two([0, 0.8], [0, 0.8]), knees: two([0, 1, 0], [0, 1, 0]) }), x: right ? -3.4 : 3.4, y: 0.95, z: high + 0.4, stand: across(right) };
  } else if (lift === 'shoulders') {
    for (const side of [-1, 1]) if (back.length < holding) {
      const inner = -side as 1 | -1;
      // For someone facing us, their own right is on the left of the picture.
      const near: Arm = [[inner * -0.62, 0.55, 4.75], [inner * -1, 0.5, -0.4]];
      const far: Arm = [[inner * -0.1, 0.72, 4.45], [inner, 0.3, -1]];
      back.push({ pose: { ...(inner * -1 > 0 ? stand(near, far) : stand(far, near)), hip: [0, -0.05, 2.98], cock: inner * 0.14, look: 0, feet: two([0.6, -0.1, FLOOR], [-0.6, 0.2, FLOOR]) }, x: side * 0.98, y: 2 });
    }
    lifted = { pose: mk({ hip: [0, 0, 0.46], lean: -0.03, hands: two([1.1, 0.3, 3.45], [-1.1, 0.35, 3.5]), elbows: two([1, 0.2, -0.3], [-1, 0.2, -0.3]), feet: two([0.72, 0.85, -0.85], [-0.72, 0.85, -0.85]), toes: two([-0.2, 0.5], [0.2, 0.5]), knees: two([0.35, 1, 0.6], [-0.35, 1, 0.6]) }), x: 0, y: 1.95, z: 4.98 };
  }
  const reach = back.length ? Math.max(...back.map((p) => p.x)) : 0;
  const [left, right] = [Math.ceil(rest / 2), Math.floor(rest / 2)];
  const start = lift ? reach + 1.55 : 1.75;
  for (const [side, count] of [[-1, left], [1, right]]) ends(side, Math.min(2, count), way).forEach((pose, i) => back.push({ pose, x: side * (start + i * 1.62), y: 2.1 + i * -0.25 + (way % 2) * 0.1, turn: side * -0.18 * (i + 1) }));
  // A big squad: the last few stand behind, seen between shoulders.
  const row1 = back.map((p) => p.x).sort((a, b) => a - b);
  const between = row1.slice(1).map((x, i) => (x + row1[i]) / 2).sort((a, b) => Math.abs(b) - Math.abs(a));
  for (const x of between.slice(0, n - front - back.length)) back.push({ pose: stand(fist(1), fist(-1), { hip: [0, 0, 3.12] }), x, y: 3.8, z: 0.12 });
  const row = FRONTS[front][way >> 1 & 1];
  const gaps = [...row.map((p) => p.x), -5.6, 5.6].sort((a, b) => a - b);
  // The mascot sits in the widest gap near the middle.
  const spot = gaps.slice(1).map((x, i) => ({ x: (x + gaps[i]) / 2, wide: x - gaps[i] })).filter((g) => Math.abs(g.x) < 3.6).sort((a, b) => b.wide - a.wide)[0]?.x ?? 0;
  return { back, front: row, lifted, arty: [spot, -2.9, 0] };
}
/** Holding the top edge of a banner. */
const behindBanner = (p: Placed): Placed => ({ ...p, turn: 0, y: 0, pose: squat({ hip: [0, -0.3, 1.55], lean: 0.12, cock: p.pose.cock, look: p.pose.look, hands: two([0.62, 1.25, 1.9], [-0.62, 1.25, 1.9]), elbows: two([1, -0.2, -0.2], [-1, -0.2, -0.2]) }) });

/** The first of the team with the cup, and the rest gathered round. */
function cupScene(body: Body, o: GroupOrder) {
  const up = o.scene === 'up';
  const [who, ...rest] = o.looks;
  const joy = [stand(fist(1), hip(-1)), stand(fist(1), fist(-1)), stand(down(1), fist(-1)), stand([[0.95, 0.5, 5.7], [1, 0.2, -0.4]], hip(-1), bat(0, [0.3, 0.1, 1]))];
  const clap = (n: number) => stand([[0.1, 0.95, 4.1 + (n % 2) * 0.25], [1, 0, -0.6]], [[-0.1, 0.98, 4.1 + (n % 2) * 0.25], [-1, 0, -0.6]], eased(n % 2 ? 1 : -1));
  const spots = [[-1.95, 1.0], [1.95, 1.1], [-3.5, 0.5], [3.5, 0.6], [-0.95, 2.6], [1.0, 2.7], [-2.75, 2.5], [2.8, 2.6]] as const;
  spots.slice(0, rest.length).forEach(([x, y], i) => {
    const pose = up ? { ...joy[(i + o.seed) % joy.length], ...eased(i % 2 ? -1 : 1) } : clap(i);
    personInto(body, pose, o.kit, rest[i], { at: [x, y, 0], stand: turned(STANDING, -x * 0.16), medal: o.medal ?? undefined });
  });
  const pose = up
    ? mk({ ...POSES.cheer, nod: -0.32, lean: -0.1, hands: two([0.5, 0.35, 6.3], [-0.5, 0.35, 6.3]), feet: two([0.62, 0.1, FLOOR], [-0.62, -0.1, FLOOR]) })
    : mk({ hands: two([0.62, 1.05, 3.35], [-0.62, 1.05, 3.35]), elbows: two([1, -0.6, -0.4], [-1, -0.6, -0.4]), nod: 0.2 });
  personInto(body, pose, o.kit, who, { at: [0, -0.7, 0], medal: o.medal ?? undefined });
  cupInto(body, up ? [0, -1.05, 6.35] : [0, -2.0, 2.55], o.medal ?? METAL.gold);
}

export const BANNER = { half: 5.7, low: 0.32, high: 1.95, y: -1.62 };
export function groupInto(body: Body, o: GroupOrder) {
  if (o.scene) return cupScene(body, o);
  const [lifted, ...others] = o.lift ? o.looks : [null, ...o.looks];
  const n = Math.min(MOST, others.length);
  const plan = arrange(n, o.lift, o.seed);
  const add = (p: Placed, look: Look) => personInto(body, p.pose, o.kit, look, { at: [p.x, p.y, p.z ?? 0], stand: p.stand ?? turned(STANDING, p.turn ?? 0), medal: o.medal ?? undefined });
  const places = [...plan.back, ...(o.banner ? plan.front.map(behindBanner) : plan.front)];
  if (o.cup && places.length) {
    // Whoever is on the end of the back row holds the cup up.
    const end = plan.back.reduce((a, b) => (b.x > a.x ? b : a));
    end.pose = { ...POSES.cheer, hands: two([0.5, 0.35, 6.45], [-0.5, 0.35, 6.45]) };
    end.turn = 0;
    end.x += 0.5;
    cupInto(body, [end.x, end.y - 0.35, 6.35], o.medal ?? METAL.gold);
  }
  places.forEach((p, i) => add(p, others[i]!));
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
