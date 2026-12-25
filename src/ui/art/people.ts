import looks from '../../../data/looks.json';
import { realPeople } from '../../sim/edition';
import { visitorOf } from '../../sim/team';
import { add, Body, cross, DAYLIGHT, dot, lerp, long, scale, square, sub, unit, type Light, type Paint, type Vec } from './body';
import { clamp, hash, mix, ramp, rgb, type Brush, type Pattern, type Rgb } from './paint';
import { BATTER_POSES, between, BONE, FILM, POSES, RUN_FRAMES, skeleton, turned, type BatterPose, type Frame, type PersonPose, type Pose, type Prop } from './pose';

export { BATTER_POSES, between, FILM, POSES, RUN_FRAMES, type BatterPose, type PersonPose, type Pose };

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
  /** How broad the shoulders are for their build. 1 is average. */
  frame?: number;
  cap?: boolean;
  /** 'second' for the kit's other colour, or one of the general ones. The team's own if not said. */
  capColour?: string;
  /** The brim at the back. */
  backwards?: boolean;
  beard?: boolean;
  glasses?: boolean;
  /** Shutter shades, in this colour. */
  shades?: string;
  shorts?: boolean;
  /** Denim shorts to the knee, whatever else is worn. Never a choice. See always in looks.json. */
  jorts?: boolean;
  /** On the left wrist. Not something to describe or choose. */
  watch?: boolean;
}
const usual = looks.default as Look;
/** As written in basemakers.json. Anything null or missing has not been described yet. */
export type Described = { hair: string | null; accessories: string[]; skin?: string; style?: string; build?: number; height?: number; /** The colour of their cap. */ cap?: string; frame?: number; backwards?: boolean };
const described = new Map(realPeople.map((p) => [p.id, p.look as Described]));
/** What someone always has on, whatever is chosen for them. It only ever comes from the squad's data. */
export type Always = Exclude<keyof typeof looks.always, 'note'>;
const always = new Map(realPeople.flatMap((p) => ('always' in p.look ? [[p.id, p.look.always as Always[]] as const] : [])));
export const alwaysOn = (id: string): readonly Always[] => always.get(visitorOf(id) ?? id) ?? [];
let chosen = new Map<string, Described>();
/** Looks set on this phone, which go over the ones in the data. Anything that cannot be drawn is left out. */
export function wear(all: Record<string, Described>) {
  const fits = (d: Described) => Array.isArray(d?.accessories) && (!d.skin || d.skin in looks.skin) && (!d.hair || d.hair in looks.hair) && (!d.style || looks.styles.includes(d.style)) && [d.height, d.build, d.frame].every((x) => x === undefined || (x > 0.8 && x < 1.25));
  chosen = new Map(Object.entries(all).filter(([, d]) => fits(d)));
}
/** A look written the way the squad's data has it. */
export const asDescribed = (l: Look): Described => ({
  skin: l.skin, hair: l.hair, style: l.style,
  accessories: [l.cap && 'cap', l.beard && 'beard', l.glasses && 'glasses', !l.shorts && 'trousers'].filter((x) => typeof x === 'string'),
  ...(l.height !== usual.height && { height: l.height }), ...(l.build !== usual.build && { build: l.build }), ...(l.frame && { frame: l.frame }),
  ...(l.capColour && { cap: l.capColour }), ...(l.backwards && { backwards: true }),
});
/** What a cap can be, starting with the team's own. Colours too much like one already there are passed over. */
export function capColours(kit: Kit): Record<string, string> {
  const out: Record<string, string> = { team: kit.sleeves };
  for (const [id, colour] of Object.entries({ second: kit.shoulders, ...looks.caps.colours })) {
    const near = Object.values(out).some((x) => Math.hypot(...rgb(x).map((v, i) => v - rgb(colour)[i])) < 60);
    if (!near && Object.keys(out).length < looks.caps.offered) out[id] = colour;
  }
  return out;
}
/** Someone who moves to another team keeps a cap that suits it. */
const capCloth = (look: Look, kit: Kit) => rgb(look.capColour === 'second' ? kit.shoulders : ((looks.caps.colours as Record<string, string>)[look.capColour ?? ''] ?? kit.sleeves));
const has = (d: Described, what: string) => d.accessories.includes(what);
function fromDescription(d: Described): Look {
  const { skin, style, build, height, frame, backwards } = { ...usual, ...d } as Look;
  // Until someone describes their hair, a cap keeps it neutral.
  return { skin, style, build, height, ...(frame && { frame }), ...(backwards && { backwards }), ...(d.cap && d.cap !== 'team' && { capColour: d.cap }), hair: (d.hair ?? usual.hair) as Look['hair'], cap: d.hair === null || has(d, 'cap'), beard: has(d, 'beard'), glasses: has(d, 'glasses'), shorts: !has(d, 'trousers') };
}

/** Real players look the way they have described themselves, or neutral until they do. Made-up ones are varied. */
export function lookOf(id: string): Look {
  const look = lookBeneath(id);
  return alwaysOn(id).includes('jorts') ? { ...look, shorts: true, jorts: true } : look;
}
function lookBeneath(id: string): Look {
  const own = chosen.get(id) ?? described.get(visitorOf(id) ?? id);
  if (own) return fromDescription(own);
  // Someone made up looks the same whether they are on our side or the other
  const n = [...id.replace(/^(.+)-(\d+)$/, '$1:$2')].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0), 7);
  const pick = <T,>(list: T[], salt: number) => list[Math.floor(hash(n, salt) * list.length)];
  return {
    skin: pick(Object.keys(looks.skin), 1) as Look['skin'],
    hair: pick(Object.keys(looks.hair), 2) as Look['hair'],
    style: pick(looks.styles, 3),
    build: 0.92 + hash(n, 4) * 0.2,
    height: 0.95 + hash(n, 5) * 0.1,
    frame: 0.88 + hash(n, 10) * 0.16,
    cap: hash(n, 6) > 0.45,
    backwards: hash(n, 11) > 0.85,
    beard: hash(n, 7) > 0.8,
    glasses: hash(n, 8) > 0.85,
    shorts: hash(n, 9) > 0.18,
  };
}
export const lookKey = (l: Look) => [l.skin, l.hair, l.style, l.build.toFixed(2), l.height.toFixed(2), (l.frame ?? 1).toFixed(2), l.cap ? l.capColour ?? 1 : 0, +!!l.backwards, +!!l.beard, +!!l.glasses, l.jorts ? 'jorts' : +!!l.shorts].join('.');

/** The box a figure fits in, in feet either side of its feet. */
export const BATTER_BOX = { left: 3.6, right: 4.6, up: 8, down: 1 };
export const PERSON_BOX = { left: 2.9, right: 2.9, up: 8.5, down: 1.1 };

const TROUSERS = '#2E3348';
const SHOE = '#F1EEE6';
const SOLE = '#2B2D3D';
const LEATHER = '#8A5228';
const ASH = '#D6A65C';
const GRIP = '#23252F';
/** How far the viewer looks down on people, unless told otherwise. */
const TIP = 0.09;

export interface Lighting {
  light?: Light;
  tip?: number;
}

/** Reads a list of [place, value, value...] rows at any place between them. */
function profile(rows: readonly (readonly number[])[], t: number) {
  const i = clamp(rows.findIndex((r) => r[0] >= t), 1, rows.length - 1);
  const [a, b] = [rows[i - 1], rows[i]];
  const s = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  const e = s * s * (3 - 2 * s) * 0.5 + s * 0.5;
  return a.map((v, k) => v + (b[k] - v) * e);
}
/** From chin to crown: half the width, half the depth, and how far forward the middle sits. In feet. */
const SKULL = [
  [0, 0.02, 0.02, 0.13], [0.03, 0.105, 0.11, 0.115], [0.1, 0.155, 0.17, 0.085], [0.2, 0.2, 0.225, 0.05], [0.34, 0.245, 0.285, 0.015],
  [0.5, 0.264, 0.315, 0], [0.66, 0.27, 0.332, -0.012], [0.8, 0.252, 0.312, -0.014], [0.9, 0.19, 0.245, -0.014], [0.97, 0.11, 0.145, -0.012], [1, 0.01, 0.01, -0.01],
] as const;
/** From collar to hem along the spine: half the width and half the depth. */
const TRUNK = [
  [-0.17, 0.635, 0.445], [-0.05, 0.62, 0.435], [0.12, 0.595, 0.405], [0.32, 0.565, 0.36], [0.5, 0.58, 0.35], [0.68, 0.63, 0.36], [0.79, 0.65, 0.345],
  [0.865, 0.625, 0.305], [0.915, 0.53, 0.265], [0.96, 0.37, 0.235], [1.0, 0.235, 0.21], [1.03, 0.2, 0.19],
] as const;

/** Draws someone with their feet at x, y. s is game pixels to the foot. */
export function drawPerson(b: Brush, x: number, y: number, s: number, pose: Pose, kit: Kit, look: Look, { light = DAYLIGHT, tip = TIP }: Lighting = {}) {
  const body = new Body(s * b.d);
  personInto(body, pose, kit, look);
  body.paint(b, x, y, s, light, tip);
}
/** Adds someone to a picture, for people who overlap or carry each other. Upright unless told otherwise. */
export function personInto(body: Body, pose: Pose, kit: Kit, look: Look, { at = [0, 0, 0], stand, medal }: { at?: Vec; stand?: Frame; medal?: string } = {}) {
  const { fine } = body;
  body.place = { at, size: look.height };
  // Far away, a slightly bigger head and thicker limbs keep people readable.
  const far = clamp((14 - fine) / 8, 0, 1);
  const wide = look.build * (1 + far * 0.24);
  const bone = skeleton(pose, 0.5 + look.build * 0.5, look.frame, stand);
  dress(body, bone, pose, kit, look, { fine, wide, far });
  if (medal) medalInto(body, bone, medal);
  body.place = { at: [0, 0, 0], size: 1 };
}
function medalInto(body: Body, { chest: { at, k } }: ReturnType<typeof skeleton>, metal: string) {
  const spot = (r: number, f: number, u: number) => add(add(add(at, k.r, r), k.f, f), k.u, u);
  for (const side of [-1, 1]) body.tube([{ at: spot(side * 0.2, 0.02, 0.06), r: 0.05 }, { at: spot(side * 0.21, 0.27, -0.16), r: 0.045 }, { at: spot(side * 0.12, 0.4, -0.6), r: 0.04 }, { at: spot(0, 0.43, -0.95), r: 0.03 }], k.r, rgb('#2F5FA8'), { round: 8, along: 4 });
  body.egg(spot(0, 0.45, -1.08), scale(k.r, 0.17), scale(k.f, 0.045), scale(k.u, 0.17), rgb(metal), 0.8);
}

type Size = { fine: number; wide: number; far: number };
function dress(body: Body, bone: ReturnType<typeof skeleton>, pose: Pose, kit: Kit, look: Look, size: Size) {
  const { fine, wide, far } = size;
  const skin = rgb(looks.skin[look.skin]);
  const { root, pelvis, chest } = bone;

  // Legs, socks, shoes and shorts
  const denim = look.jorts ? jorts(fine) : null;
  const dark = denim?.cloth ?? rgb(TROUSERS);
  const edge = mix(dark, rgb(kit.sleeves), 0.75);
  bone.legs.forEach((leg, i) => {
    const side = i ? -1 : 1;
    const shin = sub(leg.ankle, leg.knee);
    // The front of the leg is the way the knee points.
    const mid = lerp(leg.hip, leg.ankle, 0.5);
    const front = long(sub(leg.knee, mid)) > 0.06 ? unit(add(sub(leg.knee, mid), leg.toe.f, 0.12)) : leg.toe.f;
    const w = 1 + far * 0.5;
    const sock = rgb('#F4F1EA');
    const band = rgb(kit.shoulders);
    const low: Paint = (_, v) => (v > 0.84 ? (fine > 15 && v > 0.855 && v < 0.875 ? band : sock) : look.shorts ? skin : dark);
    const cloth = look.shorts ? 0 : 0.045;
    body.tube([
      { at: leg.hip, r: 0.29 * wide }, { at: lerp(leg.hip, leg.knee, 0.45), r: 0.268 * wide + cloth }, { at: lerp(leg.hip, leg.knee, 0.86), r: 0.2 * w + cloth },
      { at: leg.knee, r: 0.187 * w + cloth, bulge: 0.012 }, { at: add(leg.knee, shin, 0.2), r: 0.178 * w + cloth, bulge: -0.012 }, { at: add(leg.knee, shin, 0.36), r: 0.19 * w + cloth, bulge: -0.04 },
      { at: add(leg.knee, shin, 0.62), r: 0.142 * w + cloth, bulge: -0.02 }, { at: add(leg.knee, shin, 0.86), r: 0.108 * w + cloth }, { at: leg.ankle, r: 0.115 * w },
    ], front, low, { round: 16, along: 3 });
    if (denim) {
      // Straight and a little loose, down to the knee
      body.tube([
        { at: add(leg.hip, pelvis.k.u, -0.02), r: 0.3 * wide }, { at: lerp(leg.hip, leg.knee, 0.35), r: 0.322 * wide }, { at: lerp(leg.hip, leg.knee, 0.7), r: 0.302 * wide + 0.01 }, { at: lerp(leg.hip, leg.knee, 0.97), r: 0.272 * wide + 0.03 },
      ], front, denim.leg(side), { ends: [true, false], along: 6, folds: (a, v) => 0.022 * v * Math.sin(a * 5 + side) + 0.012 * Math.sin(v * 9 + a * 2) });
    } else if (look.shorts) {
      const hem = lerp(leg.hip, leg.knee, 0.8);
      body.tube([
        { at: add(leg.hip, pelvis.k.u, -0.02), r: 0.3 * wide }, { at: lerp(leg.hip, leg.knee, 0.3), r: 0.325 * wide }, { at: lerp(leg.hip, leg.knee, 0.58), r: 0.312 * wide }, { at: hem, r: 0.298 * wide },
      ], front, (u, v) => {
        // A stripe down the outside
        const out = Math.abs(((u - (side > 0 ? 0.75 : 0.25) + 1.5) % 1) - 0.5);
        return fine > 13 && out > 0.462 ? edge : v > 0.95 && fine > 16 ? mix(dark, [0, 0, 0], 0.25) : dark;
      }, { ends: [true, false], along: 5, folds: (a, v) => 0.028 * v * Math.sin(a * 5 + side) + 0.014 * Math.sin(v * 9 + a * 2) });
    }
    shoe(body, leg.ankle, leg.toe, kit, fine, w);
  });
  // The seat of the shorts
  body.surface(18, 8, (u, v) => {
    const a = u * Math.PI * 2;
    const t = 0.12 - v * 0.44;
    const r = 1 - Math.max(0, v - 0.55) ** 2 * 2.2;
    return add(add(add(pelvis.at, pelvis.k.u, t), pelvis.k.r, Math.cos(a) * 0.555 * wide * r), pelvis.k.f, Math.sin(a) * 0.38 * wide * r);
  }, denim?.seat ?? dark);

  shirt(body, bone, kit, size, look.frame ?? 1);
  // Neck
  const throat = add(chest.at, chest.k.u, -0.12);
  body.tube([{ at: throat, r: 0.2 }, { at: lerp(throat, bone.head.at, 0.6), r: 0.172 + far * 0.05 }, { at: add(add(bone.head.at, bone.head.k.u, 0.24), bone.head.k.f, -0.05), r: 0.178 + far * 0.05 }], chest.k.f, skin, { ends: [false, false], round: 14 });
  // Whoever is waving their cap is not wearing it.
  const waving = pose.does?.includes('cap') && look.cap;
  head(body, bone, kit, waving ? { ...look, cap: false } : look, skin, size, pose.mood);

  // Arms, sleeves and hands
  bone.arms.forEach((arm, i) => {
    const side = i ? -1 : 1;
    const upper = sub(arm.elbow, arm.shoulder);
    const fore = sub(arm.hand, arm.elbow);
    const out = scale(chest.k.r, side);
    const w = (0.6 + wide * 0.4) * (1 + far * 0.4);
    const inner = square(add(add(chest.k.f, root.f), chest.k.u, 0.3), unit(add(upper, fore)));
    body.tube([
      { at: add(arm.shoulder, upper, 0.4), r: 0.15 * w }, { at: add(arm.shoulder, upper, 0.6), r: 0.142 * w }, { at: add(arm.shoulder, upper, 0.85), r: 0.122 * w }, { at: arm.elbow, r: 0.116 * w },
      { at: add(arm.elbow, fore, 0.24), r: 0.138 * w }, { at: add(arm.elbow, fore, 0.6), r: 0.108 * w }, { at: add(arm.elbow, fore, 0.93), r: 0.074 * w, flat: 1.15 },
    ], inner, skin, { round: 14, along: 3 });
    const [cloth, cuff] = [rgb(kit.sleeves), rgb(kit.shoulders)];
    body.tube([
      { at: add(add(arm.shoulder, out, -0.2), chest.k.u, 0.03), r: 0.2 * w }, { at: add(add(arm.shoulder, upper, 0.1), out, -0.02), r: 0.226 * w }, { at: add(arm.shoulder, upper, 0.4), r: 0.212 * w }, { at: add(arm.shoulder, upper, 0.7), r: 0.225 * w },
    ], out, (_, v) => (fine > 14 && v > 0.87 && v < 0.95 ? cuff : cloth), { ends: [true, false], round: 18, along: 5, folds: (a, v) => 0.05 * v * v * Math.sin(a * 4 + side) + 0.022 * Math.sin(v * 12 + a * 1.5) });
    if (look.watch && side < 0) watch(body, arm.hand, unit(fore), out, chest.k.u, w);
    const does = pose.does?.[i];
    const point = pose.fingers?.[i];
    const along = point ? unit(add(add(scale(root.r, point[0]), root.f, point[1]), root.u, point[2])) : unit(fore);
    const held = pose.holds?.[i];
    if (held) {
      if (fine >= 14) fist(body, arm.hand, along, chest.k, side, skin);
      hold(body, held, add(arm.hand, along, 0.13), root, bone.head);
    } else if (does && fine >= 14 && pose.one !== i) {
      if (does === 'glove') mitt(body, arm.hand, along, chest.k, fine);
      else if (does === 'wave' || (does === 'cap' && !look.cap)) wave(body, arm.hand, along, chest.k, side, skin);
      else fist(body, arm.hand, along, chest.k, side, skin);
      if (does === 'point') body.tube([{ at: add(arm.hand, along, 0.18), r: 0.045 }, { at: add(arm.hand, along, 0.36), r: 0.042 }, { at: add(arm.hand, along, 0.5), r: 0.036 }], chest.k.f, skin, { round: 10, along: 3 });
      if (does === 'cap' && look.cap) heldCap(body, add(arm.hand, along, 0.2), along, chest.k, capCloth(look, kit), fine);
    } else if (pose.one === i) grasp(body, arm, bone.bat!, skin, fine);
    else if ((!pose.bat || pose.one !== undefined) && !(pose.glove && side < 0)) openHand(body, arm.hand, along, chest.k, side, skin, fine, w);
    else if (pose.glove) mitt(body, arm.hand, unit(fore), chest.k, fine);
  });
  if (bone.bat) bat(body, bone, skin, fine, pose.one);
}

/** Washed denim: paler down the front of the thigh, a frayed hem, and seams and pockets where there is room for them. */
function jorts(fine: number) {
  const { denim, fade, hem, seam } = looks.always.jorts;
  const [cloth, pale, frayed, stitch] = [denim, fade, hem, seam].map(rgb);
  const washed = [0.25, 0.5, 0.72].map((t) => mix(cloth, pale, t));
  /** From a distance the hem has to be deep enough to be seen at all. */
  const deep = clamp(1.1 / fine, 0.05, 0.16);
  return {
    cloth,
    /** Round from the front, and down from the hip. */
    leg: (side: number): Paint => (u, v) => {
      if (v > 1 - deep - (fine > 16 ? 0.018 * Math.sin(u * 95) : 0)) return frayed;
      const ahead = Math.abs(((u + 0.5) % 1) - 0.5);
      const out = Math.abs(((u - (side > 0 ? 0.25 : 0.75) + 1.5) % 1) - 0.5);
      if (fine > 13 && out < 0.022) return stitch;
      // The front pocket, curving down to the seam
      if (fine > 17 && out < 0.15 && ahead < 0.25 && Math.abs(v - 0.3 + out * 0.9) < 0.022) return stitch;
      const worn = 1 - Math.hypot(ahead / 0.17, (v - 0.55) / 0.34);
      return worn < 0 ? cloth : washed[Math.min(2, Math.floor(worn * 3.4))];
    },
    /** Two patch pockets behind. */
    seat: ((u, v) => {
      if (fine < 20) return cloth;
      const [across, down] = [Math.abs(u - 0.75), Math.abs(v - 0.55)];
      return across > 0.035 && across < 0.15 && down < 0.22 && (across < 0.05 || across > 0.135 || down > 0.18) ? stitch : cloth;
    }) as Paint,
  };
}

function shoe(body: Body, ankle: Vec, k: Frame, kit: Kit, fine: number, w: number) {
  const [white, sole, trim] = [rgb(SHOE), rgb(SOLE), rgb(kit.sleeves)];
  // Heel to toe: half the width, and how high the top is
  const shape = [[-0.34, 0.03, 0.12], [-0.3, 0.11, 0.24], [-0.16, 0.14, 0.33], [0.02, 0.145, 0.3], [0.2, 0.155, 0.21], [0.42, 0.18, 0.165], [0.58, 0.155, 0.14], [0.68, 0.09, 0.1], [0.72, 0.02, 0.05]] as const;
  const ground = add(ankle, k.u, -0.28);
  body.surface(14, 14, (u, v) => {
    const [f, half, high] = profile(shape, -0.34 + v * 1.06);
    const a = u * Math.PI * 2;
    const up = Math.sin(a) > 0 ? Math.sin(a) * high : 0;
    return add(add(add(ground, k.f, f), k.r, Math.cos(a) * half * w * (Math.sin(a) > 0 ? 1 : 1.05)), k.u, up + 0.045);
  }, (u, v) => (fine > 20 && v > 0.42 && v < 0.74 && Math.abs(u - 0.25) < 0.05 && Math.floor(v * 28) % 2 ? sole : fine > 13 && v > 0.36 && v < 0.56 && (Math.abs(u - 0.06) < 0.045 || Math.abs(u - 0.44) < 0.045) ? trim : white));
  body.surface(12, 4, (u, v) => {
    const a = u * Math.PI * 2;
    const f = 0.19 + Math.cos(a) * 0.53;
    const [, half] = profile(shape, clamp(f, -0.33, 0.7));
    return add(add(add(ground, k.f, f), k.r, Math.sign(Math.sin(a)) * half * w * 1.08), k.u, 0.075 - v * 0.075);
  }, sole);
}

/** Pinstripes run from collar to hem without a break, and the cloth hangs in a few soft folds. */
function shirt(body: Body, bone: ReturnType<typeof skeleton>, kit: Kit, { fine, wide }: Size, frame: number) {
  const { pelvis, chest } = bone;
  const [cloth, yoke, line, trim] = [rgb(kit.body), rgb(kit.shoulders), rgb(kit.pinstripe), rgb(kit.sleeves)];
  const plain = kit.pinstripe === kit.body;
  // The narrowest stripe that can still be drawn cleanly
  const count = 22;
  const thick = clamp(1.05 / ((fine * 3.8) / count), 0.15, 0.5);
  const faint = fine < 17 ? 0.5 : 0.12;
  const paint: Paint = (u, v) => {
    const front = Math.abs(((u + 0.25) % 1) - 0.5);
    if (kit.stripes) return Math.floor(u * 18) % 2 ? yoke : cloth;
    if (v < 0.035 && fine > 13) return trim;
    if (v < 0.235 + 0.035 * Math.cos(front * Math.PI * 4)) return yoke;
    if (fine > 11 && v > 0.955) return trim;
    if (fine > 11 && v > 0.925) return yoke;
    if (fine > 11 && Math.abs(front - 0.25) < 0.028) return yoke;
    if (plain || fine < 9) return cloth;
    const at = (((u * count) % 1) + 1) % 1;
    return Math.abs(at - 0.5) < thick / 2 ? mix(line, cloth, faint) : cloth;
  };
  const twist = Math.atan2(pelvis.k.f[0] * chest.k.r[0] + pelvis.k.f[1] * chest.k.r[1], pelvis.k.f[0] * chest.k.f[0] + pelvis.k.f[1] * chest.k.f[1]);
  const span = sub(chest.at, pelvis.at);
  const row = (v: number) => {
    const t = 1.03 - v * 1.14;
    const [, broad, deep] = profile(TRUNK, t);
    // Narrower shoulders go with slightly wider hips.
    const half = broad * (1 + (frame - 1) * clamp((t + 0.02) * 2.2 - 0.7, -0.45, 1));
    const s = clamp(t, 0, 1);
    const k: Frame = turned({ ...pelvis.k, u: chest.k.u }, -twist * s);
    const f = unit(lerp(pelvis.k.f, chest.k.f, s * s * (3 - 2 * s)));
    const r = Math.abs(twist) > 1.4 ? k.r : square(lerp(pelvis.k.r, chest.k.r, s), f);
    // The back stays hollow while the hips tilt.
    const bow = Math.sin(s * Math.PI) * 0.05;
    const middle = add(t > 1 ? add(chest.at, chest.k.u, (t - 1) * BONE.spine) : t < 0 ? add(pelvis.at, pelvis.k.u, t * BONE.spine) : add(pelvis.at, span, t), f, bow);
    return { v, t, half, deep, s, middle, r, f };
  };
  let now = row(0);
  body.surface(40, 28, (u, v) => {
    if (v !== now.v) now = row(v);
    const { t, half, deep, s, middle, r, f } = now;
    const a = u * Math.PI * 2;
    const low = clamp((0.62 - t) / 0.7, 0, 1);
    const folds = 1 + low * 0.03 * Math.sin(a * 6 + twist * 3 + t * 5) + low * 0.02 * Math.sin(a * 3 - t * 14) + 0.014 * Math.sin(t * 17 + a * 2) * (1 - Math.abs(2 * s - 1));
    // Squarer than an oval, as shoulders and hips are
    const round = 1 / (Math.abs(Math.cos(a)) ** 2.4 + Math.abs(Math.sin(a)) ** 2.4) ** (1 / 2.4);
    const g = wide * folds * round;
    return add(add(middle, r, Math.cos(a) * half * g), f, Math.sin(a) * deep * g);
  }, paint);
}

/** How far up the head a cap sits, from the front round to the back. */
const capLine = (a: number) => 0.7 - 0.13 * (1 - Math.cos(a)) * 0.5;
const smooth = (t: number) => clamp(t, 0, 1) ** 2 * (3 - 2 * clamp(t, 0, 1));
/** Hair that would go into the shoulders or back lies on top of the shirt instead. */
function overShirt({ chest }: ReturnType<typeof skeleton>, wide: number) {
  return (p: Vec): Vec => {
    const from = sub(p, chest.at);
    const [across, ahead, up] = [dot(from, chest.k.r), dot(from, chest.k.f), dot(from, chest.k.u)];
    const t = 1 + up / BONE.spine;
    if (t > 1.03 || t < 0.3) return p;
    const [, half, deep] = profile(TRUNK, t);
    const inside = ((Math.abs(across) / (half * wide)) ** 2.4 + (Math.abs(ahead) / (deep * wide)) ** 2.4) ** (1 / 2.4);
    if (inside >= 1.12) return p;
    // Straight back, unless it is already in front of the shoulder
    const back = -deep * wide * 1.14 * Math.max(0, 1 - (Math.abs(across) / (half * wide * 1.14)) ** 2.4) ** (1 / 2.4);
    return add(p, chest.k.f, Math.min(0, back - ahead));
  };
}

function head(body: Body, bone: ReturnType<typeof skeleton>, kit: Kit, look: Look, skin: Rgb, { fine, far, wide }: Size, mood: Pose['mood']) {
  const { at: chin, k } = bone.head;
  const big = 1 + far * 0.36;
  const spot = (a: number, v: number, grow = 1, out = 0): Vec => {
    const [, w, d, f] = profile(SKULL, v);
    const face = Math.cos(a) > 0 ? 1 : 1.06;
    return add(add(add(chin, k.u, v * BONE.head * big + out), k.r, Math.sin(a) * w * grow * big), k.f, (Math.cos(a) * d * face * grow + f) * big);
  };
  const [ink, white, lip, brow] = [rgb('#2A2230'), rgb('#F3EEE6'), mix(skin, rgb('#7A2F38'), 0.42), mix(rgb(looks.hair[look.hair]), skin, 0.15)];
  const hair = rgb(looks.hair[look.hair]);
  const eyeY = 0.475;
  const face: Paint = (u, v) => {
    // Across the face in feet, and up it
    const a = ((u + 0.5) % 1) * Math.PI * 2 - Math.PI;
    // A beard runs up in front of the ears to meet the hair.
    if (Math.abs(a) > 1.35) return look.beard && Math.abs(a) < 1.56 && v < 0.46 && v > 0.06 ? hair : skin;
    const across = Math.sin(a) * 0.247;
    const [dx, dy] = [Math.abs(across) - 0.105, (v - eyeY) * BONE.head];
    if (look.beard && v < 0.4 + 0.06 * smooth((Math.abs(a) - 1.05) / 0.3) && !(Math.abs(across) < (mood ? 0.095 : 0.07) && Math.abs(v - 0.205) < (mood ? 0.045 : 0.018)) && v < 0.2 + Math.abs(across) * 1.15 + (Math.abs(across) < 0.1 && v > 0.235 && v < 0.285 ? 1 : 0)) return hair;
    if (fine < 7) return skin;
    if (fine < 22) return Math.abs(dx) < 0.034 && Math.abs(dy) < 0.045 ? ink : skin;
    if (look.glasses && !look.shades) {
      const rim = Math.max(Math.abs(dx) / 0.078, Math.abs(dy) / 0.062);
      if ((rim > 0.8 && rim < 1.12) || (Math.abs(across) < 0.035 && Math.abs(dy - 0.02) < 0.012)) return ink;
    }
    // A real smile reaches the eyes: they crease into two little arches.
    if (mood === 'laugh') {
      if (Math.abs(dx) < 0.046 && Math.abs(dy - 0.012 + dx * dx * 11) < 0.0105) return ink;
    }
    const eye = mood === 'laugh' ? 9 : (dx / 0.044) ** 2 + (dy / 0.023) ** 2;
    if (eye < 1) return Math.abs(dx) < 0.021 ? ink : white;
    if (eye < 1.9 && dy > 0) return mix(skin, ink, 0.6);
    if (Math.abs(dx - 0.004) < 0.062 && Math.abs(dy - (mood ? 0.088 : 0.068) + dx * dx * (mood ? 9 : 4)) < (mood ? 0.0115 : 0.0135)) return brow;
    const x2 = across * across;
    if (mood === 'smile') {
      if (Math.abs(across) < 0.118 && Math.abs(v - 0.172 - x2 * 6) < 0.0155) return mix(lip, ink, 0.3);
    } else if (mood) {
      // The top lip dips a little and the bottom one curves right up to meet it.
      const [low, high] = mood === 'laugh' ? [0.1 + x2 * 9.5, 0.222 + x2 * 2.2] : [0.142 + x2 * 7, 0.215 + x2 * 2.4];
      if (v > low && v < high) return mood === 'laugh' && v < 0.172 + x2 * 3 ? mix(ink, rgb('#8E2F38'), v < low + 0.035 ? 0.85 : 0.35) : white;
      if (v > low - 0.017 && v < high + 0.012 && Math.abs(across) < 0.128) return mix(lip, ink, 0.12);
    } else if (Math.abs(across) < 0.078 && Math.abs(v - 0.205 - across * across * 6) < 0.0115) return lip;
    return skin;
  };
  body.surface(28, 22, (u, v) => {
    const a = u * Math.PI * 2;
    // Tucked in under a cap, so that nothing shows through it
    const under = look.cap ? Math.max(0, v - capLine(a)) : 0;
    return spot(a, v - under * 0.3, 1 - smooth(under / 0.12) * 0.1);
  }, face);
  // Nose and ears
  if (fine > 14) {
    const tip = add(spot(0, 0.345), k.f, 0.045);
    body.surface(10, 6, (u, v) => {
      const a = u * Math.PI * 2;
      const at = lerp(spot(0, 0.52), tip, v);
      const r = 0.018 + v * 0.03;
      return add(add(at, k.r, Math.cos(a) * r), k.f, Math.sin(a) * r * 0.9 - 0.012);
    }, skin);
    body.egg(add(tip, k.f, -0.018), scale(k.r, 0.047), scale(k.f, 0.036), scale(k.u, 0.03), skin);
    for (const side of [-1, 1]) if (!['long', 'curly'].includes(look.style)) body.egg(add(add(spot(side * 1.62, 0.44), k.r, side * 0.012), k.f, -0.02), scale(k.r, 0.03), scale(k.f, 0.055), scale(k.u, 0.085), mix(skin, rgb('#9A4A3A'), 0.08));
  }

  if (look.shades) {
    // Two big lenses made of slats, joined over the nose
    const [bright, slat] = [rgb(look.shades), mix(rgb(look.shades), rgb('#12141C'), 0.82)];
    body.surface(26, 10, (u, v) => spot((u - 0.5) * 2.7, eyeY - 0.135 + v * 0.31, 1.12, 0), (u, v) => {
      const across = Math.abs(u - 0.5);
      if (across < 0.045 && (v < 0.5 || v > 0.8)) return null;
      return across > 0.42 || across < 0.075 || v < 0.1 || v > 0.9 || (fine < 36 ? Math.abs(v - 0.5) > 0.14 : Math.floor(v * 6.99) % 2 === 0) ? bright : slat;
    }, 0.3, true);
  }

  // Hair is a second, slightly larger skull with the face left out of it.
  if (look.style !== 'bald') {
    const curly = look.style === 'curly';
    const flowing = look.style === 'long';
    const tied = look.style === 'ponytail';
    const thick = curly ? 1.26 : look.style === 'short' ? 1.075 : tied ? 1.06 : 1.11;
    const [strand, curl] = [mix(hair, [0, 0, 0], 0.22), mix(hair, [0, 0, 0], 0.08)];
    body.surface(30, 20, (u, v) => {
      const a = u * Math.PI * 2;
      // Curls stand out most over the ears, where a cap does not hold them down.
      const bump = curly ? 0.07 * Math.sin(a * 7 + v * 9) * Math.sin(v * 21 + a * 2) + 0.22 * Math.sin(a) ** 2 * smooth(v / 0.25) * smooth((0.75 - v) / 0.3) : 0.008 * Math.sin(a * 13 + v * 6);
      // It goes in under the edge of a cap.
      const tuck = look.cap ? smooth((v - capLine(a) + 0.1) / 0.1) : 0;
      const full = thick + bump;
      return spot(a, 0.02 + v * 0.98, full + (Math.min(full, curly ? 1.1 : 1.05) - full) * tuck, v * (curly ? 0.07 : 0.028) * (1 - tuck));
    }, (u, v) => {
      const a = Math.abs(((u + 0.5) % 1) * Math.PI * 2 - Math.PI);
      // Tied back, it is swept up off the forehead and the ears.
      if (tied && v < (a < 0.5 ? 0.8 : a < 1.35 ? 0.8 - (a - 0.5) * 0.21 : a < 1.75 ? 0.62 - (a - 1.35) * 0.5 : 0.42 - (a - 1.75) * 0.1)) return null;
      const low = look.style === 'short' || tied ? 0.24 : curly ? 0.13 + 0.035 * Math.sin(a * 11) : 0.08;
      const line = curly && a > 0.95 && a < 1.35 ? 0.74 - (a - 0.95) * 1.1 + 0.03 * Math.sin(a * 23) : a < 0.95 ? 0.77 - a * 0.03 : a < 1.35 ? 0.74 - (a - 0.95) * 0.75 : a < 1.75 ? (curly ? 0.3 - (a - 1.35) * 0.4 : flowing ? 0.14 : 0.44) : low;
      if (v < line || (look.cap && v > capLine(a) + 0.04)) return null;
      if (curly) return fine > 14 && Math.sin(a * 13 + v * 14) * Math.sin(v * 30 - a * 5) > 0.55 ? curl : hair;
      return fine > 17 && Math.floor(u * 46 + Math.sin(v * 7) * 1.4) % 4 === 0 ? strand : hair;
    }, 0, true);
    const rest = overShirt(bone, wide);
    if (flowing) {
      // A curtain from one temple round to the other, longest down the back
      const FROM = 1.2;
      body.surface(30, 14, (u, v) => {
        const a = FROM + u * (Math.PI - FROM) * 2;
        const back = smooth((Math.min(u, 1 - u) - 0.04) / 0.3);
        const drop = v * (0.72 + back * 0.52 + 0.025 * Math.sin(u * 40)) * big;
        const wave = 0.02 * Math.sin(a * 9 + v * 3) * v;
        return rest(add(spot(a, 0.53, 1.09 + 0.06 * smooth(v * 5) - 0.1 * v * v + wave), k.u, -drop));
      }, (u) => (fine > 17 && Math.floor(((FROM + u * (Math.PI - FROM) * 2) / (Math.PI * 2)) * 46 - 0.76) % 4 === 0 ? strand : hair));
    } else if (look.style === 'ponytail') {
      // High on the head, or out from under the back of a cap. It falls to one side, so that it can be seen from in front.
      const root = spot(Math.PI, look.cap ? 0.54 : 0.86, 1);
      const w = 1 + far * 0.35;
      const tail = (f: number, side: number, up: number) => rest(add(add(add(root, k.f, f * big), k.r, side * big), k.u, up * big));
      const falls = look.cap
        ? [{ at: tail(-0.1, 0.05, 0), r: 0.085 * w }, { at: tail(-0.09, 0.23, -0.26), r: 0.105 * w }, { at: tail(-0.01, 0.3, -0.52), r: 0.085 * w }, { at: tail(0, 0.29, -0.78), r: 0.025 }]
        : [{ at: tail(-0.07, 0.04, 0.12), r: 0.09 * w }, { at: tail(-0.15, 0.14, 0.05), r: 0.105 * w }, { at: tail(-0.1, 0.27, -0.33), r: 0.11 * w }, { at: tail(0, 0.31, -0.68), r: 0.085 * w }, { at: tail(0.02, 0.3, -0.95), r: 0.025 }];
      body.tube([{ at: root, r: 0.07 * w }, ...falls], scale(k.f, -1), (u) => (fine > 17 && Math.floor(u * 14) % 4 === 0 ? strand : hair));
    }
  }
  if (look.cap) cap(body, spot, k, capCloth(look, kit), fine, big, look.style === 'curly', !!look.backwards);
}
/** A crown of six panels with a button on top, and a brim that curves down at the sides. */
function cap(body: Body, spot: (a: number, v: number, grow?: number, out?: number) => Vec, k: Frame, cloth: Rgb, fine: number, big: number, full: boolean, backwards: boolean) {
  const [seam, under] = [mix(cloth, [0, 0, 0], 0.26), mix(cloth, [0, 0, 0], 0.42)];
  const g = full ? 1.17 : 1.1;
  const rim = (a: number, grow = g) => spot(a, capLine(a), grow);
  const middle = add(add(lerp(rim(0), rim(Math.PI), 0.5), k.u, 0), k.r, 0);
  body.surface(32, 12, (u, v) => {
    const a = u * Math.PI * 2;
    const way = sub(rim(a), middle);
    const p = v * Math.PI * 0.5;
    // Round on top, and standing up a little at the front
    const high = (0.32 + 0.03 * Math.cos(a) * (1 - v)) * big;
    return add(add(middle, way, Math.cos(p) ** 0.62), k.u, high * Math.sin(p) ** 0.92);
  }, (u, v) => (fine > 17 && (v < 0.09 || Math.abs(((u * 6 + 0.5) % 1) - 0.5) < 0.035) ? seam : cloth));
  body.egg(add(middle, k.u, 0.325 * big), scale(k.r, 0.035), scale(k.f, 0.035), scale(k.u, 0.02), seam);
  const brim = (layer: number) => (u: number, v: number): Vec => {
    const side = (u - 0.5) * 2.5;
    const a = backwards ? side + Math.PI : side;
    const out = Math.max(0, Math.cos(side * 1.02)) ** 0.7 * 0.37 * v * big * (backwards ? -1 : 1);
    const droop = (0.07 * Math.sin(side) ** 2 + 0.035 * v * v) * big;
    return add(add(add(rim(a, g + 0.01), k.f, out), k.r, Math.sin(a) * 0.03 * v), k.u, 0.015 - droop - layer * 0.022);
  };
  body.surface(18, 5, brim(0), (_, v) => (fine > 24 && v > 0.8 && v < 0.88 ? seam : cloth));
  body.surface(18, 5, brim(1), under);
}

/** A relaxed hand: a palm, four fingers together and a thumb. */
/** A dark strap, with a pale face on the back of the wrist. */
function watch(body: Body, wrist: Vec, way: Vec, out: Vec, up: Vec, w: number) {
  const at = (n: number) => add(wrist, way, n);
  const back = square(add(out, up, 0.8), way);
  body.tube([{ at: at(-0.2), r: 0.1 * w }, { at: at(-0.06), r: 0.095 * w }], back, rgb('#23252F'), { ends: [false, false], round: 14, along: 2 });
  body.egg(add(at(-0.13), back, 0.09 * w), scale(way, 0.095), scale(unit(cross(way, back)), 0.095), scale(back, 0.045), rgb('#F4F1E2'), 0.8);
}
function openHand(body: Body, wrist: Vec, way: Vec, k: Frame, side: number, skin: Rgb, fine: number, w: number) {
  const across = square(add(k.f, k.u, 0.2), way);
  const thick: Vec = square(scale(k.r, side), way);
  const line = mix(skin, rgb('#5A2A2A'), 0.3);
  const end = add(add(wrist, way, 0.46), thick, -0.05);
  body.tube([{ at: add(wrist, way, -0.04), r: 0.072 * w, flat: 0.8 }, { at: add(wrist, way, 0.15), r: 0.132 * w, flat: 0.46 }, { at: add(wrist, way, 0.33), r: 0.136 * w, flat: 0.44 }, { at: end, r: 0.112 * w, flat: 0.5 }], across,
    (u, v) => (fine > 26 && v > 0.62 && Math.abs((((Math.cos(u * Math.PI * 2) * 2 + 4) % 1) + 1) % 1 - 0.5) > 0.42 ? line : skin), { round: 16 });
  body.tube([{ at: add(add(wrist, way, 0.1), across, 0.07), r: 0.05 * w }, { at: add(add(wrist, way, 0.24), across, 0.16), r: 0.046 * w }, { at: add(add(wrist, way, 0.32), across, 0.165), r: 0.042 * w }], thick, skin, { round: 9, along: 3 });
}
/** Something in a closed hand. A glass stays upright, and a microphone points at the mouth. */
function hold(body: Body, what: Prop, at: Vec, root: Frame, { at: chin, k }: { at: Vec; k: Frame }) {
  if (what === 'pint') {
    const foot = add(add(at, root.f, 0.05), root.u, -0.24);
    body.tube([{ at: foot, r: 0.12 }, { at: add(foot, root.u, 0.3), r: 0.145 }, { at: add(foot, root.u, 0.62), r: 0.165 }], root.f, (_, v) => rgb(v > 0.84 ? '#FFF4DC' : v < 0.06 ? '#E8D9B0' : '#DB962E'), { round: 14, along: 4, gloss: 0.6 });
    return;
  }
  const mouth = add(add(chin, k.u, 0.17), k.f, 0.34);
  const way = unit(sub(mouth, at));
  const top = add(at, way, Math.max(0.24, Math.min(0.42, long(sub(mouth, at)) - 0.12)));
  body.tube([{ at: add(at, way, -0.24), r: 0.05 }, { at: top, r: 0.065 }], k.f, rgb('#22232B'), { round: 10, along: 3, gloss: 0.4 });
  body.egg(top, scale(k.r, 0.12), scale(k.f, 0.12), scale(k.u, 0.12), rgb('#9BA0AE'), 0.8);
}
/** Closed, with the fingers folded over towards the viewer. */
function fist(body: Body, wrist: Vec, way: Vec, k: Frame, side: number, skin: Rgb) {
  const front = square(k.f, way);
  const across = square(scale(k.r, side), way);
  const middle = add(wrist, way, 0.13);
  body.tube([{ at: add(wrist, way, -0.05), r: 0.075 }, { at: add(wrist, way, 0.03), r: 0.09 }], front, skin, { round: 12, along: 3 });
  body.egg(middle, scale(across, 0.14), scale(front, 0.115), scale(way, 0.15), skin);
  for (let i = 0; i < 4; i++) body.egg(add(add(add(middle, across, (i - 1.5) * 0.062), front, 0.075), way, 0.035 - Math.abs(i - 1.4) * 0.012), scale(across, 0.036), scale(front, 0.05), scale(way, 0.085), skin);
  body.egg(add(add(add(middle, across, -0.03), front, 0.115), way, -0.055), add(scale(across, 0.085), way, 0.02), scale(front, 0.035), scale(way, 0.036), skin);
}
/** An open palm, with the fingers spread. */
function wave(body: Body, wrist: Vec, way: Vec, k: Frame, side: number, skin: Rgb) {
  const front = square(k.f, way);
  // The thumb is on the side nearest the head.
  const thumb = square(scale(k.r, -side), way);
  body.tube([{ at: add(wrist, way, -0.05), r: 0.072 }, { at: add(wrist, way, 0.1), r: 0.12, flat: 0.5 }, { at: add(wrist, way, 0.24), r: 0.125, flat: 0.45 }], thumb, skin, { round: 14, along: 4 });
  for (let i = 0; i < 4; i++) {
    const out = (1.5 - i) * 0.068;
    const root = add(add(wrist, way, 0.24), thumb, out);
    const long = [0.2, 0.235, 0.22, 0.17][i];
    body.tube([{ at: root, r: 0.036 }, { at: add(add(root, way, long * 0.55), thumb, out * 0.35), r: 0.036 }, { at: add(add(add(root, way, long), thumb, out * 0.75), front, 0.02), r: 0.034 }], front, skin, { round: 10, along: 3 });
  }
  body.tube([{ at: add(add(wrist, way, 0.07), thumb, 0.07), r: 0.046 }, { at: add(add(wrist, way, 0.17), thumb, 0.165), r: 0.042 }, { at: add(add(wrist, way, 0.27), thumb, 0.215), r: 0.038 }], front, skin, { round: 10, along: 3 });
}
/** A cap held up by its brim. */
function heldCap(body: Body, at: Vec, way: Vec, k: Frame, cloth: Rgb, fine: number) {
  const u = unit(add(way, k.f, 0.35));
  const f = scale(square(k.r, u), -1);
  const tip: Frame = { u, f, r: square(k.f, u) };
  const rim = (a: number, v: number, grow = 1, out = 0): Vec => {
    const [, w, d, m] = profile(SKULL, v);
    return add(add(add(at, tip.u, (v - 0.72) * BONE.head + out + 0.05), tip.r, Math.sin(a) * w * grow), tip.f, Math.cos(a) * d * grow + m - 0.42);
  };
  cap(body, rim, tip, cloth, fine, 1, false, false);
}
/** The glove, open towards the ball. */
function mitt(body: Body, wrist: Vec, way: Vec, k: Frame, fine: number) {
  const leather = rgb(LEATHER);
  const [lace, palm] = [mix(leather, rgb('#F0D9A8'), 0.45), mix(leather, [0, 0, 0], 0.25)];
  const across = square(k.r, way);
  const thick = square(k.f, way);
  body.surface(22, 14, (u, v) => {
    const a = u * Math.PI * 2;
    const w = Math.sin(clamp(v, 0.02, 1) * Math.PI) ** 0.55 * (0.24 + 0.13 * v);
    const fingers = 1 + (v > 0.55 ? 0.09 * Math.cos(a * 8) * (v - 0.55) : 0);
    const cup = 0.13 * Math.cos(a) ** 2 * v;
    return add(add(add(wrist, way, v * 0.78 - 0.06), across, Math.cos(a) * w * fingers), thick, Math.sin(a) * 0.13 * Math.sin(v * Math.PI) ** 0.6 + cup);
  }, (u, v) => (fine > 16 && (Math.abs(v - 0.3) < 0.025 || (v > 0.55 && Math.floor(u * 16) % 4 === 0)) ? lace : u < 0.5 && v > 0.3 ? palm : leather));
}
/** A slim bat, with both hands wrapped round the handle. */
function bat(body: Body, bone: ReturnType<typeof skeleton>, skin: Rgb, fine: number, one?: 0 | 1) {
  const way = bone.bat!;
  const grip = one === undefined ? lerp(bone.arms[1].hand, bone.arms[0].hand, 0.5) : bone.arms[one].hand;
  const start = add(grip, way, one === undefined ? -0.3 : -0.22);
  const facing: Vec = square([0.3, -1, 0.2], way);
  const [wood, tape, ring] = [rgb(ASH), rgb(GRIP), rgb('#8E5A2A')];
  const at = (d: number) => add(start, way, d);
  const w = fine < 12 ? 1.7 : 1.12;
  body.tube([{ at: at(0), r: 0.075 * w }, { at: at(0.07), r: 0.05 * w }, { at: at(0.5), r: 0.042 * w }, { at: at(1.0), r: 0.05 * w }, { at: at(1.55), r: 0.08 * w }, { at: at(2.1), r: 0.098 * w }, { at: at(2.78), r: 0.098 * w }], facing,
    (_, v) => (v < 0.34 ? tape : fine > 18 && (Math.abs(v - 0.72) < 0.012 || Math.abs(v - 0.69) < 0.006) ? ring : wood), { round: 14, along: 4, gloss: 0.3 });
  if (one === undefined) for (const [i, d] of [[1, 0.17], [0, 0.45]] as const) grasp(body, { ...bone.arms[i], hand: at(d) }, way, skin, fine);
}
/** A hand closed round something: four fingers, and the back of the hand behind them. */
function grasp(body: Body, { elbow, hand }: { elbow: Vec; hand: Vec }, way: Vec, skin: Rgb, fine: number) {
  const line = mix(skin, rgb('#5A2A2A'), 0.4);
  const inward = square(sub(hand, elbow), way);
  body.tube([{ at: add(hand, way, -0.14), r: 0.105 }, { at: add(hand, way, -0.05), r: 0.122 }, { at: add(hand, way, 0.06), r: 0.122 }, { at: add(hand, way, 0.14), r: 0.1 }], inward,
    (_, v) => (fine > 20 && v > 0.12 && v < 0.9 && Math.abs(((v * 4) % 1) - 0.5) > 0.4 ? line : skin), { round: 14, along: 4 });
  body.tube([{ at: add(elbow, sub(hand, elbow), 0.74), r: 0.078 }, { at: add(elbow, sub(hand, elbow), 0.93), r: 0.1, flat: 1.1 }, { at: hand, r: 0.1 }], way, skin, { round: 12, along: 4 });
}

/** A cup with two handles, standing at a spot. About two feet tall. */
export function cupInto(body: Body, at: Vec, metal: string, size = 1) {
  body.place = { at, size };
  const shine = rgb(metal);
  const turned = [[0, 0.42], [0.16, 0.42], [0.2, 0.3], [0.32, 0.1], [0.62, 0.09], [0.74, 0.16], [0.9, 0.42], [1.2, 0.56], [1.6, 0.6], [1.92, 0.66], [1.98, 0.66], [1.92, 0.58], [1.3, 0.45]] as const;
  body.surface(28, 24, (u, v) => {
    const n = v * (turned.length - 1);
    const i = Math.min(turned.length - 2, Math.floor(n));
    const [z, r] = [0, 1].map((k) => turned[i][k] + (turned[i + 1][k] - turned[i][k]) * (n - i));
    return [Math.cos(u * Math.PI * 2) * r, Math.sin(u * Math.PI * 2) * r, z];
  }, (_, v) => (v < 0.1 ? rgb('#4A2F20') : shine), 0.9);
  for (const side of [-1, 1]) body.tube([{ at: [side * 0.56, 0, 1.7], r: 0.055 }, { at: [side * 0.9, 0, 1.72], r: 0.06 }, { at: [side * 0.92, 0, 1.35], r: 0.06 }, { at: [side * 0.48, 0, 1.0], r: 0.055 }], [0, -1, 0], shine, { round: 9, along: 5, gloss: 0.9 });
  body.place = { at: [0, 0, 0], size: 1 };
}
/** Arty the knitted heart in three dimensions, sitting with its point at a spot. */
export function artyInto(body: Body, at: Vec, size = 1) {
  body.place = { at, size };
  const [red, dark] = [rgb('#C52F2F'), rgb('#8E1F28')];
  const heart = (t: number): [number, number] => [Math.sin(t) ** 3, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16];
  body.surface(40, 22, (u, v) => {
    const [x, z] = heart(u * Math.PI * 2);
    const r = Math.sin(v * Math.PI) ** 0.75;
    return [x * r, -Math.cos(v * Math.PI) * 0.5, 1.06 + (z + 0.05) * r];
  }, (u, v) => (body.fine * size > 11 && (Math.floor(u * 44) + Math.floor(v * 24)) % 2 ? dark : red));
  for (const [x, colour] of [[-0.34, '#58B8B0'], [0.32, '#EF9FB0']] as const) body.tube([{ at: [x, 0, 1.7], r: 0.15 }, { at: [x * 1.1, 0, 2.05], r: 0.16 }, { at: [x * 1.35, 0, 2.4], r: 0.14 }], [0, -1, 0], rgb(colour), { round: 12 });
  for (const [x, look] of [[-0.3, 0.04], [0.32, -0.05]]) {
    body.egg([x, -0.44, 1.3], [0.25, 0, 0], [0, 0.12, 0], [0, 0, 0.25], rgb('#F6F4EE'));
    body.egg([x + look, -0.56, 1.24], [0.11, 0, 0], [0, 0.03, 0], [0, 0, 0.11], rgb('#1D1C26'));
  }
  body.place = { at: [0, 0, 0], size: 1 };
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
