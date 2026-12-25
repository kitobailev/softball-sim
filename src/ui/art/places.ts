import venues from '../../../data/venues.json';
import { kitOf, mascotOf, placesOf } from '../../sim/edition';
import { groundAt } from '../../sim/config';
import { squad, us } from '../../state/team';
import { pubTonight } from '../pubTonight';
import { stage } from '../view';
import { Brush, clamp, hash, mix, noise, ramp, rgb, step } from './paint';
import { sky, tree } from './parks';
import { sheephaven, type PubArt } from './sheephaven';
import type { Write } from './shopfront';
import { tavernBackdrop } from '../tavern';
import { paint } from './momentPicture';
import { BATTER_POSES, drawArty, drawPerson, lookOf, POSES, type Pose } from './people';
import type { Scene } from './scene';
import { BAG, batBag } from './waiting';

interface PlaceArt { grass: string; sky: string[]; sun: { x: number; up: number }; leaves: string[]; pavement: string; steps: string; glow: string; stone: string; shade: string; cat: string; stripes: string[]; bays: string; blue: string; front: string; brick: string; gold: string; flowers: string[]; shirts: string[] }
const place = (id: string) => venues.venues.find((v) => v.id === id)!;
const artOf = (id: string) => place(id).art as unknown as PlaceArt;
const INK = rgb('#1D1C26');
const WHITE = rgb('#F6F2E8');

/** Whoever comes along to every match, if the team has a mascot. */
function mascot(b: Brush, x: number, y: number, s: number) {
  if (mascotOf(us()) === 'arty') drawArty(b, x, y, s);
}

function pavement(b: Brush, colour: string, top: number, glow: string) {
  const tones = ramp(colour);
  const { d } = b;
  for (let y = Math.round(top * d); y < b.h; y++) {
    const depth = (y / d - top) / 40;
    for (let x = 0; x < b.w; x++) {
      const px = (x / d - stage.width / 2) / (1 + depth * 1.2);
      const row = Math.floor(Math.sqrt(depth) * 5);
      const joint = Math.abs(((px + (row % 2) * 9) / 18) % 1) < 0.03 || Math.abs(Math.sqrt(depth) * 5 - row) < 0.06;
      const c = step(tones, 2.4 - depth * 1.3 + (noise(x / d / 5, y / d / 3) - 0.5) * 1.2 - (joint ? 1 : 0), x, y);
      b.dot(x, y, mix(c, rgb(glow), clamp(0.25 - depth * 0.3, 0, 1)));
    }
  }
}

/** One of the giant bronze cats, sitting bolt upright with its feet at x, y. */
function cat(b: Brush, x: number, y: number, h: number, colour: string, sheen: string) {
  const fur = [mix(rgb(colour), [0, 0, 0], 0.35), rgb(colour), mix(rgb(colour), rgb(sheen), 0.14), mix(rgb(colour), rgb(sheen), 0.36), mix(rgb(colour), rgb(sheen), 0.72)];
  const limb = (ax: number, az: number, ar: number, bx: number, bz: number, br: number) => b.limb(fur, x + ax * h, y - az * h, ar * h, x + bx * h, y - bz * h, br * h);
  // Haunches, body, then the long straight front legs
  for (const s of [-1, 1]) {
    limb(s * 0.115, 0.1, 0.1, s * 0.09, 0.24, 0.085);
    limb(s * 0.13, 0.025, 0.03, s * 0.16, 0.025, 0.028);
  }
  limb(0, 0.22, 0.135, 0, 0.56, 0.1);
  for (const s of [-1, 1]) {
    limb(s * 0.052, 0.5, 0.05, s * 0.05, 0.05, 0.035);
    limb(s * 0.05, 0.022, 0.036, s * 0.055, 0.02, 0.036);
  }
  limb(0, 0.58, 0.085, 0, 0.72, 0.068);
  for (const s of [-1, 1]) {
    b.shape(fur, [[x + s * 0.1 * h, y - 0.82 * h], [x + s * 0.085 * h, y - 1.0 * h], [x + s * 0.012 * h, y - 0.87 * h]]);
    b.shape(fur[0], [[x + s * 0.078 * h, y - 0.85 * h], [x + s * 0.077 * h, y - 0.95 * h], [x + s * 0.035 * h, y - 0.87 * h]]);
  }
  limb(-0.012, 0.815, 0.088, 0.012, 0.815, 0.088);
  limb(0, 0.765, 0.05, 0, 0.745, 0.036);
  for (const s of [-1, 1]) {
    b.line(rgb(sheen), x + s * 0.024 * h, y - 0.822 * h, x + s * 0.062 * h, y - 0.838 * h, 0.022 * h);
    b.line(fur[4], x + s * 0.055 * h, y - 0.47 * h, x + s * 0.05 * h, y - 0.1 * h, 0.012 * h, 0.7);
  }
  b.rect(fur[0], x - 0.012 * h, y - 0.765 * h, 0.024 * h, 0.012 * h);
}

/** Where the front of the office stands. The landing divides the steps, and everything is measured from the door. */
function officeFront() {
  const { width, height } = stage;
  const ground = height - 25;
  const [lower, landing, upper] = [15, 3, 16];
  return { ground, lower, landing, upper, floor: ground - lower - landing - upper, door: Math.round(width * 0.27) };
}
const CAT = { x: 27, up: 10.6, tall: 46 };
/** Whoever is waiting on the pavement: how far from the door and down from the steps, and game pixels to the foot. */
const WAITING = { x: 75, down: 17, size: 7 };
/** along moves them that far across, where something would be in front of them. */
export function waitingSpot(along = 0) {
  const { door, ground } = officeFront();
  return { x: door + WAITING.x + along, y: ground + WAITING.down, size: WAITING.size };
}
/** Part of a picture: a box that goes with it at any size, and the points in it that catch the light. Shares of the whole picture. */
export interface Spot { left: number; top: number; width: number; height: number; glints: [number, number][] }
/** The things in front of the office that can be found by name. */
export function officeSpots(): Record<'leftCat' | 'rightCat' | 'door' | 'bag', Spot> {
  const { floor, door, upper } = officeFront();
  const { width: W, height: H } = stage;
  const spot = (l: number, t: number, r: number, b: number, glints: [number, number][]): Spot => ({ left: l / W, top: t / H, width: (r - l) / W, height: (b - t) / H, glints: glints.map(([x, y]) => [(x - l) / (r - l), (y - t) / (b - t)]) });
  const feet = floor - CAT.up;
  const cat = (s: number) => {
    const x = door + s * CAT.x;
    const [near, far] = [door + s * 14, door + s * 44];
    return spot(Math.min(near, far), feet - CAT.tall, Math.max(near, far), floor + 2, [-1, 1].map((e) => [x + e * 0.043 * CAT.tall, feet - 0.83 * CAT.tall]));
  };
  const { x, y, size } = waitingSpot();
  const bag = x - BAG.off * size;
  return {
    leftCat: cat(-1),
    rightCat: cat(1),
    door: spot(door - 14, floor - 26, door + 14, floor + upper, [[door - 4.5, floor - 12], [door + 4.5, floor - 12]]),
    bag: spot(bag - 16, y - 27, bag + 16, y + 4, [-0.4, 0.02].map((e) => [bag + e * size, y - (e < 0 ? 3.4 : 3.2) * size])),
  };
}

/**
 * Greater London House from the pavement, drawn from public photos: white columns with blue heads and painted
 * leaves, and two flights of steps running up between the cats to a deep white doorway.
 */
function office(b: Brush, along: number) {
  const a = artOf('office');
  const { width: W } = stage;
  const { ground, lower, landing, upper, floor, door } = officeFront();
  const top = 38;
  sky({ b, art: a, W, hor: top + 14 });
  const stone = ramp(a.stone);
  const black = ramp('#2B2A33');
  const steps = ramp(a.steps);
  const wall = ramp('#3A4354');
  const [shade, glow, bay, frame, blue] = [rgb(a.shade), rgb(a.glow), rgb(a.bays), rgb('#3E5A55'), rgb(a.blue)];
  const [red, blueStripe, green, gold] = a.stripes.map(rgb);
  const dark = rgb('#181A2C');
  /** Small metal panes, some rooms lit. */
  const glass = (x: number, y: number, w: number, h: number, on: boolean, across = 6) => {
    for (let v = 0; v < h; v += 0.5) b.rect(on ? mix(glow, rgb('#E39A56'), v / h / 1.4) : mix(rgb('#8FA8B8'), rgb('#4B6470'), v / h), x, y + v, w, Math.min(0.5, h - v));
    // A strip light in the lit rooms, a blind in some of the others
    if (on) b.line(WHITE, x + w * 0.3, y + h * 0.4, x + w * 0.62, y + h * 0.26, 0.5, 0.8);
    else if (hash(Math.round(x), Math.round(y)) > 0.5) b.rect(rgb('#A9BDB4'), x, y, w, h * 0.35, 0.7);
    for (let i = 0; i <= across; i++) b.rect(frame, x + (w * i) / across - 0.25, y, i % 2 && i !== across ? 0.35 : 0.6, h);
    for (const v of [0, 1 / 3, 2 / 3, 1]) b.rect(frame, x, y + h * v - 0.25, w, 0.5);
  };
  /** White rope with a red and blue band at every turn. */
  const rope = (x0: number, y0: number, x1: number, y1: number, r: number) => {
    const long = Math.hypot(x1 - x0, y1 - y0);
    b.limb(stone, x0, y0, r, x1, y1, r);
    for (let t = 1.4; t < long - 0.8; t += 3.4) {
      const [x, y] = [x0 + ((x1 - x0) * t) / long, y0 + ((y1 - y0) * t) / long];
      const flat = x0 !== x1;
      b.rect(red, x - (flat ? 0.6 : r), y - (flat ? r : 0.6), flat ? 0.6 : r * 2, flat ? r * 2 : 0.6);
      b.rect(blueStripe, x - (flat ? 0 : r), y - (flat ? r : 0), flat ? 0.7 : r * 2, flat ? r * 2 : 0.7);
    }
  };

  b.rect(stone[3], 0, top + 8, W, floor - top - 8);
  // The cornice curves out over the front, in red, white and blue
  for (let x = 0, n = 0; x < W; x += 2, n++) {
    const c = [red, stone[4], blueStripe, stone[4]][n % 4];
    b.rect(c, x, top + 1.6, 2, 2.6);
    b.rect(mix(c, dark, 0.22), x, top + 4.2, 2, 2);
    b.rect(mix(c, dark, 0.42), x, top + 6.2, 2, 1.8);
  }
  b.rect(stone[4], -1, top, W + 2, 1.7);
  b.rect(shade, 0, top + 8, W, 0.9);
  rope(-2, top + 10.4, W + 2, top + 10.4, 0.9);

  const pitch = 30;
  const first = ((door + pitch / 2) % pitch) - pitch;
  const y0 = top + 28;
  const storeys = Math.max(3, Math.round((floor - y0) / 14.5));
  const tall = (floor - y0) / storeys;
  for (let x = first; x < W + pitch; x += pitch) {
    // A low row of windows set back under the cornice
    b.rect(shade, x + 6.4, top + 13.4, pitch - 12.8, 6.4);
    b.rect(rgb('#7E7466'), x + 6.4, top + 13.4, pitch - 12.8, 1);
    glass(x + 7.2, top + 14.4, pitch - 14.4, 5, hash(Math.round(x), 9) > 0.5);
    // Four tall storeys between the columns, with metal panels in between
    b.rect(bay, x + 5, y0, pitch - 10, floor - y0);
    b.rect(dark, x + 5, y0, pitch - 10, 1.4, 0.5);
    for (let n = 0; n < storeys; n++) {
      const y = y0 + n * tall + 1.2;
      glass(x + 6.4, y, pitch - 12.8, tall - 5, hash(Math.round(x), n) > 0.42);
      b.rect(mix(bay, WHITE, 0.14), x + 5.6, y + tall - 4.2, pitch - 11.2, 0.5);
      b.rect(mix(bay, dark, 0.35), x + pitch / 2 - 0.2, y + tall - 4.2, 0.4, 3);
    }
  }
  for (let m = first; m < W + pitch; m += pitch) {
    // A black cat's face above every column
    const cy = top + 22.6;
    b.limb(ramp('#E7D6B2'), m, cy, 3.7, m, cy, 3.7);
    b.limb(ramp(a.cat), m, cy + 0.6, 2.2, m, cy + 0.6, 2.2);
    for (const s of [-1, 1]) {
      b.shape(rgb(a.cat), [[m + s * 2.2, cy], [m + s * 1.8, cy - 2.9], [m + s * 0.3, cy - 1.3]]);
      b.rect(gold, m + s * 0.95 - 0.3, cy, 0.6, 0.6);
    }
    const y1 = floor - 5;
    b.shape(dark, [[m + 5, y0], [m + 7.8, y0 + 2], [m + 7.8, y1], [m + 5, y1]], undefined, 0.3);
    b.shape(stone, [[m - 4.6, y0 + 15], [m + 4.6, y0 + 15], [m + 5.2, y1], [m - 5.2, y1]], (u, _v, t) => (Math.abs((u * 2.5) % 1) < 0.16 ? stone[Math.max(0, t - 1)] : null));
    // Blue head, fluted, with a ring of small leaves
    const bell = ramp(a.blue);
    b.rect(stone[2], m - 5, y0 - 1.6, 10, 1.8);
    b.shape(bell, [[m - 4.6, y0], [m + 4.6, y0], [m + 6, y0 + 9], [m + 4.8, y0 + 12], [m - 4.8, y0 + 12], [m - 6, y0 + 9]], (u, _v, t) => (Math.abs((u * 2) % 1) < 0.14 ? bell[Math.max(0, t - 1)] : null));
    for (let i = -2; i <= 2; i++) b.shape(i % 2 ? green : red, [[m + i * 2.2 - 1.1, y0 + 11.4], [m + i * 2.2, y0 + 7.6], [m + i * 2.2 + 1.1, y0 + 11.4]]);
    [red, green, blueStripe, red, green].forEach((c, i) => b.rect(c, m - 4.8, y0 + 11.4 + i * 0.9, 9.6, 0.9));
    for (let i = -2; i <= 2; i++) b.rect(i % 2 ? red : blue, m + i * 1.9 - 0.6, y0 + 16, 1.2, 6);
    // Painted leaves at the foot
    for (const [i, h] of [[-2, 11], [2, 11], [-1, 14], [1, 14], [0, 17]]) {
      const l = m + i * 2.2;
      for (const [c, w, k] of [[green, 2, 1], [red, 1.25, 0.8], [blue, 0.6, 0.6]] as const) b.shape(c, [[l - w, y1 - 3], [l - w * 0.85, y1 - 3 - h * k * 0.5], [l, y1 - 3 - h * k], [l + w * 0.85, y1 - 3 - h * k * 0.5], [l + w, y1 - 3]]);
    }
    b.rect(stone[4], m - 5.6, y1 - 3, 11.2, 3);
    b.rect(red, m - 5.6, y1 - 3, 11.2, 0.7);
    b.rect(red, m - 5.6, y1 - 0.7, 11.2, 0.7);
    b.rect(stone[2], m - 6.2, y1, 12.4, 5);
    b.rect(stone[4], m - 6.2, y1, 12.4, 0.8);
  }

  // The doorway stands forward of the columns, so their heads show above it
  const lintel = Math.max(y0 + 17, floor - 58);
  b.rect(dark, door + 24, lintel + 5, 3, floor - lintel - 5, 0.3);
  b.rect(stone[3], door - 24, lintel + 4, 48, floor - lintel - 4);
  b.shape([stone[1], stone[2], stone[3], stone[4], stone[4]], [[door - 26, lintel + 1.8], [door + 26, lintel + 1.8], [door + 23.6, lintel + 5.6], [door - 23.6, lintel + 5.6]]);
  b.rect(stone[4], door - 26.4, lintel, 52.8, 2);
  b.rect(shade, door - 23.6, lintel + 5.6, 47.2, 0.7);
  for (const s of [-1, 1]) rope(door + s * 21.6, lintel + 8, door + s * 21.6, floor, 1.2);
  rope(door - 21.6, lintel + 8, door + 21.6, lintel + 8, 1.2);
  // Set well back, so the right-hand side and the ceiling show
  const head = lintel + 12;
  b.rect(stone[4], door - 16, head, 32, floor - head);
  b.rect(shade, door - 16, head, 3, floor - head);
  b.shape(rgb('#8D806E'), [[door - 16, head], [door + 16, head], [door + 13, head + 3], [door - 13, head + 3]]);
  for (const x of [-9, -3, 3, 9]) b.rect(glow, door + x - 0.5, head + 1.2, 1, 0.7);
  const doors = floor - 23;
  b.rect(bay, door - 13, head + 3, 26, floor - head - 3);
  glass(door - 12, head + 3.6, 24, Math.max(4, doors - head - 6.6), true);
  // A curved revolving door in dark metal, with the lobby lit behind it
  b.rect(INK, door - 13, doors, 26, 23);
  for (const s of [-1, 1]) for (let v = 0; v < 19; v += 0.5) b.rect(mix(glow, rgb('#8A5A3A'), 0.25 + v / 30), door + (s < 0 ? -12.2 : 9.8), doors + 3 + v, 2.4, 0.5);
  b.shape(black, [[door - 9, doors + 1], [door - 5, doors - 1], [door + 5, doors - 1], [door + 9, doors + 1], [door + 9, floor], [door - 9, floor]]);
  for (let x = -8; x < 8; x += 0.5) {
    const round = Math.sqrt(1 - (x / 9) ** 2);
    const shine = Math.abs(x + 4.5) < 0.7 || Math.abs(x - 5.6) < 0.4;
    for (let v = 0; v < 18.6; v += 0.5) b.rect(shine ? mix(glow, WHITE, 0.55) : mix(rgb('#4A3430'), glow, clamp(round * 0.95 - v / 46, 0, 1)), door + x, doors + 3.4 + v, 0.5, 0.5);
  }
  for (const x of [-8.6, -0.5, 7.8]) b.rect(INK, door + x, doors + 2, x === -0.5 ? 1 : 0.8, floor - doors - 2);
  for (const s of [-1, 1]) b.rect(rgb('#C9C6C0'), door + s * 1.6 - 0.25, floor - 12, 0.5, 5);

  // White footing, then a dark wall down to the street with railings along it
  b.rect(stone[4], 0, floor, W, 1);
  b.rect(stone[2], 0, floor + 1, W, 4.4);
  b.rect(wall[2], 0, floor + 5.4, W, ground - floor - 5.4);
  b.rect(wall[3], 0, floor + 5.4, W, 0.8);
  for (let x = -((door + 7) % 13), n = 0; x < W; x += 13, n++) if (Math.abs(x - door) > 40) for (let i = 0; i < 26; i++) {
    const [lx, ly] = [hash(i, n) - 0.5, hash(i, n + 40)];
    const cone = n % 2 ? 1 - ly * 0.75 : Math.sqrt(1 - ly * ly);
    b.limb(ramp(a.leaves[1 + (i % 2)]), x + lx * 8 * cone, floor + 5 - ly * (n % 2 ? 11 : 5), 0.9, x + lx * 8 * cone, floor + 5 - ly * (n % 2 ? 11 : 5), 0.9);
  }
  const rail = ground - 15;
  const metal = rgb('#747C8C');
  for (let x = (door % 4) - 4; x < W; x += 4) if (Math.abs(x - door) > 50) {
    b.rect(metal, x, rail, 0.5, 14);
    b.rect(metal, x + 1.3, rail + 4, 0.4, 7);
    b.rect(metal, x + 1.3, rail + 4, 1.4, 0.4);
    b.rect(metal, x + 2.4, rail + 4, 0.4, 7);
  }
  for (const y of [0, 2.4, 12.6]) for (const [l, r] of [[0, door - 51], [door + 51, W]]) b.rect(y ? metal : rgb('#A2A8B4'), l, rail + y, r - l, 0.7);
  for (let x = (door % 32) - 32; x < W; x += 32) if (Math.abs(x - door) > 52) {
    b.rect(rgb('#565D6C'), x - 0.8, rail - 2.4, 1.6, 17.4);
    b.rect(rgb('#A2A8B4'), x - 1.3, rail - 3, 2.6, 1);
  }

  pavement(b, a.pavement, ground, a.glow);
  /** Each step is a lit tread over a shaded riser, a little wider than the one above. */
  const flight = (y: number, high: number, count: number, from: number, to: number) => {
    const each = high / count;
    for (let i = 0; i < count; i++) {
      const w = from + ((to - from) * i) / (count - 1);
      const at = y + i * each;
      for (let x = -w; x < w; x += 1) {
        // Light from the doors falls down the middle
        const lit = clamp(1 - Math.abs(x) / (w * 0.95), 0, 1) * clamp(1 - (at - floor) / 40, 0, 1) * 0.42;
        const wear = (noise((x + door) / 3, i * 7) - 0.5) * 0.18;
        b.rect(mix(mix(steps[4], WHITE, 0.12 + wear), glow, lit), door + x, at, 1, each * 0.45);
        b.rect(mix(mix(steps[1], steps[0], 0.35 + wear), glow, lit * 0.45), door + x, at + each * 0.45, 1, each * 0.56);
      }
    }
  };
  flight(floor, upper, 7, 17, 19);
  b.rect(steps[3], door - 36, floor + upper, 72, landing);
  b.rect(mix(steps[4], glow, 0.4), door - 20, floor + upper, 40, landing, 0.7);
  flight(floor + upper + landing, lower, 6, 33, 36);
  b.shape(dark, [[door - 37, ground], [door + 37, ground], [door + 34, ground + 2], [door - 42, ground + 2]], undefined, 0.35);

  const block = (x: number, half: number, y: number, foot: number, inner: number) => {
    b.shape(black, [[x - half, y], [x + half, y], [x + half + 0.7, foot], [x - half - 0.7, foot]]);
    // The side facing the steps catches the light from the doors
    b.rect(mix(black[3], glow, 0.22), x + inner * half - (inner > 0 ? 1.4 : 0), y + 1, 1.4, foot - y - 1);
    b.rect(rgb('#6A6676'), x - half - 0.5, y - 0.6, half * 2 + 1, 1);
    for (let v = y + 7; v < foot - 2; v += 7) b.rect(black[0], x - half, v, half * 2, 0.4);
  };
  for (const s of [-1, 1]) {
    const x = door + s * CAT.x;
    block(x, 7.6, floor - 9, floor + upper + 0.6, -s);
    b.rect(black[3], x - 5.4, floor - CAT.up, 10.8, 1.4);
    cat(b, x, floor - CAT.up, CAT.tall, a.cat, '#9FB4D8');
    // Handrail
    b.line(rgb('#C9CCD2'), door + s * 17, floor - 4.5, door + s * 19, floor + upper - 6, 0.8);
    for (const [px, py] of [[17, -4.5], [19, upper - 6]]) b.rect(rgb('#8B8F99'), door + s * px - 0.3, floor + py, 0.6, 6);
    // Lower down, a block on each side with clipped shrubs on top
    const lx = door + s * 43;
    for (let i = 0; i < 70; i++) {
      const [ux, uy] = [hash(i, 3 + s) * 2 - 1, hash(i, 8 + s)];
      const y = ground - lower - 5 - uy * 7 * Math.sqrt(1 - ux * ux * 0.9);
      b.limb(ramp(a.leaves[uy > 0.6 ? 2 : 1]), lx + ux * 6.4, y, 1, lx + ux * 6.4, y, 1);
    }
    block(lx, 7.4, ground - lower - 5, ground + 1, -s);
    // Steel posts on the landing
    b.shape(ramp('#A9ADB5'), [[door + s * 28 - 1, floor + upper - 5], [door + s * 28 + 1, floor + upper - 5], [door + s * 28 + 1, floor + upper + 2], [door + s * 28 - 1, floor + upper + 2]]);
  }
  // The bats are ready for softball, to one side so the steps stay clear. Whoever has them is drawn on top, as they move. See waiting.ts.
  const { x, y, size } = waitingSpot(along);
  b.shape(dark, [[x - 0.8 * size, y - 1], [x + 0.75 * size, y - 1], [x + 0.6 * size, y + 1.2], [x - 1 * size, y + 1.2]], undefined, 0.35);
  batBag(b, x - BAG.off * size, y, size);
  // A plane tree at the kerb
  tree({ b, art: a, W }, W + 6, ground + 4, 128, 104, a.leaves.map(rgb), 77);
}

/** A two-storey London pub in brick, with a painted front and far too many flowers, for any team without one of its own. */
function pub(b: Brush, id: string, write: Write) {
  const a = artOf(id);
  const { width: W, height: H } = stage;
  const { d } = b;
  const floor = H - 32;
  const roof = 27;
  const board = 79;
  sky({ b, art: a, W, hor: 60 });
  const left = Math.round(W * 0.07);
  const right = Math.round(W * 0.8);
  const middle = (left + right) / 2;
  const [glow, gold] = [rgb(a.glow), rgb(a.gold)];
  const green = ramp(a.front);
  const wall = (colour: string, x0: number, x1: number, y0: number, y1: number) => {
    const brick = ramp(colour);
    for (let y = Math.round(y0 * d); y < y1 * d; y++) for (let x = Math.max(0, Math.round(x0 * d)); x < Math.min(b.w, x1 * d); x++) {
      const row = Math.floor(y / d / 1.9);
      const across = x / d + (row % 2) * 2.1;
      const joint = (y / d) % 1.9 < 0.42 || across % 4.2 < 0.42;
      // Evening sun catches the wall towards the right
      const light = 1.5 + (x / b.w) * 0.9 + (noise(x / d / 26, y / d / 12) - 0.5) * 1.2;
      b.dot(x, y, joint ? mix(brick[1], brick[2], 0.35) : step(brick, light + (hash(Math.floor(across / 4.2), row) - 0.5) * 1.5, x, y));
    }
  };
  // Red-brick neighbour with sash windows, and a white one beyond the tree
  wall('#9A5742', right, W, 14, floor);
  b.rect(rgb('#EFE4CE'), right, 13, W - right, 2.4);
  for (const y of [28, 62]) for (let x = right + 14; x < W; x += 30) {
    b.rect(WHITE, x, y, 15, 24);
    for (const [wx, wy] of [[1.2, 1.2], [8, 1.2], [1.2, 12.6], [8, 12.6]]) b.rect(hash(Math.round(x), y) > 0.4 ? glow : rgb('#4E5C7C'), x + wx, y + wy, 5.8, 10.2);
    b.rect(rgb('#EFE4CE'), x - 1.5, y + 24, 18, 1.8);
  }
  wall('#C9B79A', 0, left, 36, floor);
  // The pub itself
  wall(a.brick, left, right, roof, board);
  b.rect(rgb('#D8C49A'), left - 1, roof - 2, right - left + 2, 2.4);
  b.rect(INK, left - 1, roof + 0.4, right - left + 2, 0.7, 0.5);
  for (const at of [0.2, 0.5, 0.8]) {
    const x = left + (right - left) * at - 15;
    b.rect(rgb('#C9A46A'), x - 1.5, roof + 9, 33, 2.4);
    b.rect(green[1], x, roof + 11, 30, 26);
    for (let v = 0; v < 23; v += 0.5) b.rect(mix(glow, rgb('#C97B4A'), v / 30), x + 1.6, roof + 12.6 + v, 26.8, 0.5);
    for (const [cx, w] of [[1.6, 5], [23.4, 5]]) b.shape(rgb('#E9D9B8'), [[x + cx, roof + 12.6], [x + cx + w, roof + 12.6], [x + cx + (cx < 9 ? 2 : w), roof + 35], [x + cx + (cx < 9 ? 0 : w - 2), roof + 35]]);
    b.rect(green[2], x + 14, roof + 11, 2, 26);
    b.rect(green[2], x, roof + 23, 30, 1.4);
  }
  // Window boxes, spilling over
  for (let i = 0; i < 520; i++) {
    const x = left + 14 + hash(i, 1) * (right - left - 28);
    const hang = Math.abs(noise(x / 9, 4) - 0.2) * 13;
    const y = board - 13 + hash(i, 2) * (6 + hang);
    const big = 1 + hash(i, 4) * 1.6;
    if (i < 220) b.rect(rgb(['#2F5B32', '#3F7238', '#5C8C44'][i % 3]), x, y, big + 0.6, big);
    else b.limb(ramp(a.flowers[Math.floor(hash(i, 5) * a.flowers.length)]), x, y, big * 0.55, x, y, big * 0.55);
  }
  // The green front
  b.rect(green[2], left - 1, board, right - left + 2, floor - board);
  b.rect(green[1], left - 1, board, right - left + 2, 13);
  b.rect(green[4], left - 2, board - 1, right - left + 4, 1.2);
  for (const y of [1.2, 11.4]) b.rect(gold, left + 1, board + y, right - left - 2, 0.6);
  const door = left + 17;
  const panes: [number, number][] = [[left + 36, 62], [left + 106, 62], [left + 176, right - left - 184]];
  for (const [x, w] of panes) {
    if (w < 24) continue;
    b.rect(green[0], x - 1.5, board + 17, w + 3, 40);
    for (let v = 0; v < 36; v += 0.5) b.rect(mix(glow, rgb('#8E4A2A'), clamp(v / 44, 0, 1)), x, board + 19 + v, w, 0.5);
    // Shelves and a lamp at the back
    b.rect(rgb('#6B3E26'), x, board + 44, w, 11);
    for (let i = 5; i < w - 3; i += 20) b.limb(ramp('#FFE9B0'), x + i + 4, board + 22, 2, x + i + 4, board + 22, 2);
  }
  // Sports shirts on the walls
  panes.forEach(([x, w], n) => {
    for (let i = 0; i < Math.floor(w / 20); i++) {
      if (n === 1 && i > 0) continue;
      const t = ramp(a.shirts[(n * 3 + i) % a.shirts.length]);
      const [sx, sy] = [x + 11 + i * 20, board + 25];
      b.shape(t, [[sx - 3, sy], [sx + 3, sy], [sx + 6.4, sy + 3.6], [sx + 4.6, sy + 6], [sx + 3.4, sy + 5], [sx + 3.4, sy + 11.5], [sx - 3.4, sy + 11.5], [sx - 3.4, sy + 5], [sx - 4.6, sy + 6], [sx - 6.4, sy + 3.6]]);
      b.rect(mix(t[2], WHITE, 0.7), sx - 0.9, sy + 4.4, 1.8, 4);
    }
  });
  // Darts
  const [dx, dy] = [panes[1][0] + 40, board + 32];
  for (const [r, c] of [[8, '#1D1C26'], [6.6, '#E8DDBE'], [5, '#C5393A'], [4.2, '#E8DDBE'], [2.4, '#2F7A4A'], [1.1, '#C5393A']] as const) b.limb([0, 1, 2, 3, 4].map(() => rgb(c)), dx, dy, r, dx, dy, r);
  for (let i = 0; i < 10; i++) b.line(INK, dx, dy, dx + Math.cos(i * 0.628) * 6.4, dy + Math.sin(i * 0.628) * 6.4, 0.35, 0.8);
  // Regulars
  const top = (n: number) => ({ body: a.shirts[n % 5], pinstripe: a.shirts[n % 5], sleeves: a.shirts[n % 5], shoulders: a.shirts[n % 5] });
  [[0, 20], [0, 43], [1, 22], [1, 56], [2, 18], [2, 44]].forEach(([n, x], i) => x < panes[n][1] - 4 && drawPerson(b, panes[n][0] + x, board + 66, 4.7, POSES.stand, top(i + 2), lookOf(`regular-${i}`)));
  for (const [x, w] of panes) {
    if (w < 24) continue;
    b.rect(green[2], x - 1.5, board + 55, w + 3, floor - board - 55);
    b.rect(green[1], x + 2, board + 59, w - 4, floor - board - 63);
    b.rect(green[3], x + 2, board + 59, w - 4, 0.6);
    // Small panes along the top, larger below
    for (let i = 0; i <= 6; i++) b.rect(green[1], x + (w * i) / 6 - 0.4, board + 19, 0.8, i % 2 ? 9 : 36);
    b.rect(green[1], x, board + 27.4, w, 0.9);
    b.rect(green[4], x - 2.5, board + 54.4, w + 5, 1.2);
    // Awning
    b.shape(ramp('#24262E'), [[x - 3, board + 13.4], [x + w + 3, board + 13.4], [x + w + 5, board + 19.5], [x - 5, board + 19.5]]);
    for (let i = -5; i < w + 5; i += 4) b.limb(ramp('#24262E'), x + i + 2, board + 19.6, 1.9, x + i + 2, board + 19.6, 1.9);
  }
  // Door
  b.rect(green[0], door - 11, board + 15, 22, floor - board - 15);
  for (const s of [-1, 1]) {
    b.rect(glow, door + (s < 0 ? -9 : 1), board + 19, 8, 24);
    b.rect(green[2], door + (s < 0 ? -9 : 1), board + 45, 8, floor - board - 47);
    b.rect(gold, door + s * 1.4 - 0.4, board + 41, 0.8, 6);
  }
  // Hanging sign
  const post = left + 31;
  b.line(INK, post, board - 34, post + 15, board - 34, 0.9);
  for (let i = 0; i < 9; i++) b.line(INK, post + 2 + i, board - 34 - Math.sin(i / 2.5) * 2, post + 3 + i, board - 34 - Math.sin((i + 1) / 2.5) * 2, 0.6);
  b.rect(INK, post + 1, board - 32, 14, 18);
  b.rect(gold, post + 1.8, board - 31.2, 12.4, 16.4);
  b.rect(rgb('#6E9DBB'), post + 2.6, board - 30.4, 10.8, 7);
  b.rect(rgb('#3D6E88'), post + 2.6, board - 25, 10.8, 4);
  b.shape(rgb('#4F8A50'), [[post + 2.6, board - 21], [post + 2.6, board - 25], [post + 7, board - 27], [post + 10, board - 23.4], [post + 13.4, board - 21]]);
  b.rect(rgb('#E4CF9A'), post + 2.6, board - 21, 10.8, 5.4);
  pavement(b, a.pavement, floor, a.glow);
  for (const [x, w] of panes) b.shape(glow, [[x, floor], [x + w, floor], [x + w - 8, floor + 13], [x - 14, floor + 13]], undefined, 0.16);
  // Picnic benches, with the team's one at the front
  const bench = (x: number, y: number, k: number) => {
    const wood = ramp('#A9764C');
    b.shape(rgb('#181A2C'), [[x - 21 * k, y], [x + 20 * k, y], [x + 12 * k, y + 4 * k], [x - 32 * k, y + 4 * k]], undefined, 0.38);
    for (const s of [-1, 1]) {
      b.line(wood[1], x + s * 11 * k, y - 12 * k, x + s * 17 * k, y, 1.7 * k);
      b.line(wood[0], x + s * 11 * k, y - 12 * k, x + s * 8 * k, y - 1 * k, 1.5 * k);
    }
    b.shape(wood, [[x - 17 * k, y - 14 * k], [x + 17 * k, y - 14 * k], [x + 18.5 * k, y - 11 * k], [x - 18.5 * k, y - 11 * k]]);
    b.shape(wood, [[x - 21 * k, y - 6.4 * k], [x + 21 * k, y - 6.4 * k], [x + 22 * k, y - 4.2 * k], [x - 22 * k, y - 4.2 * k]]);
  };
  bench(left + 126, floor + 6, 0.8);
  bench(left + 186, floor + 6, 0.8);
  const [tx, ty] = [left + 66, floor + 21];
  bench(tx, ty, 1.35);
  const pint = (x: number, y: number) => {
    b.shape(ramp('#C98A2C'), [[x - 1.9, y - 7], [x + 1.9, y - 7], [x + 1.5, y], [x - 1.5, y]]);
    b.rect(WHITE, x - 1.9, y - 8.2, 3.8, 1.6);
  };
  for (const x of [-17, -11, 11, 17]) pint(tx + x, ty - 16.6);
  mascot(b, tx, ty - 16.4, 7);
  // Blackboard
  const sign = left + 14;
  b.shape(ramp('#7A4F2E'), [[sign - 7, floor + 1], [sign + 7, floor + 1], [sign + 8.5, floor + 19], [sign - 8.5, floor + 19]]);
  b.shape(rgb('#26302F'), [[sign - 5.6, floor + 2.4], [sign + 5.6, floor + 2.4], [sign + 6.8, floor + 16.5], [sign - 6.8, floor + 16.5]]);
  for (const [y, w] of [[5, 7], [8, 9], [11, 6], [13.6, 8]]) b.rect(rgb('#E9E2D0'), sign - w / 2, floor + y, w, 0.8);
  tree({ b, art: a, W }, -4, floor + 6, 134, 92, a.leaves.map(rgb), 31);
  write(place(id).name, middle + 8, board + 9.6, 7, a.gold);
}

/** The pub, kept, so that going back to it is instant. */
let drawn: { key: string; picture: HTMLCanvasElement } | null = null;
/** A picture of a place, filling the screen behind a menu. Redrawn if the phone is turned. */
export function backdrop(where: 'home' | 'pub', along = 0): HTMLCanvasElement {
  const id = where === 'pub' ? pubTonight() : placesOf(us()).home;
  if (id === 'tattersalls') return tavernBackdrop();
  const canvas = document.createElement('canvas');
  canvas.className = 'backdrop';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', place(id).name);
  const paint = () => {
    const b = new Brush(stage.width, stage.height, stage.detail);
    canvas.width = b.w;
    canvas.height = b.h;
    const c = canvas.getContext('2d')!;
    if (where === 'home' && id !== 'office') {
      // Painted elsewhere, as parks are, with the evening sky there meanwhile
      canvas.style.background = `linear-gradient(${artOf(id).sky.join(', ')} 50%, ${artOf(id).grass} 50%)`;
      const size = canvas.width;
      void gathered(id).then((p) => canvas.width === size && canvas.height === p.height && c.putImageData(p, 0, 0), () => {});
      return;
    }
    const key = [id, us(), canvas.width, canvas.height].join();
    if (drawn?.key === key) return c.drawImage(drawn.picture, 0, 0);
    const words: (() => void)[] = [];
    const write: Write = (text, x, y, size, colour, serif) =>
      words.push(() => {
        const { d } = b;
        c.font = serif ? `700 ${Math.round(size * d)}px 'PT Serif'` : `${Math.round(size * d)}px 'Press Start 2P'`;
        c.textAlign = 'center';
        c.fillStyle = '#1D1C26';
        c.fillText(text, Math.round((x + 0.6) * d), Math.round((y + 0.8) * d));
        c.fillStyle = colour;
        c.fillText(text, Math.round(x * d), Math.round(y * d));
      });
    if (id === 'office') office(b, along);
    else if (id === 'pub') sheephaven(b, stage, place(id).art as unknown as PubArt, place(id).name, write, mascotOf(us()) === 'arty');
    else pub(b, id, write);
    b.to(c);
    void Promise.all([document.fonts.load("8px 'Press Start 2P'"), document.fonts.load("700 8px 'PT Serif'")]).then(() => {
      // Turned meanwhile, so there is a newer picture here
      if (canvas.width !== b.w || canvas.height !== b.h) return;
      words.forEach((w) => w());
      if (where === 'home') return;
      const picture = document.createElement('canvas');
      [picture.width, picture.height] = [b.w, b.h];
      picture.getContext('2d')!.drawImage(canvas, 0, 0);
      drawn = { key, picture };
    });
  };
  paint();
  const again = () => (canvas.isConnected ? paint() : removeEventListener('stagechange', again));
  addEventListener('stagechange', again);
  return canvas;
}

/** A face for the Vibes meter: the mascot's, or a cheerful softball. */
export function teamFace(team: string, units = 21): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = 'face';
  const b = new Brush(units, units, 3);
  if (mascotOf(team) === 'arty') drawArty(b, units / 2, units * 0.96, units * 0.37);
  else softballFace(b, units / 2, units / 2, units * 0.4);
  canvas.width = b.w;
  canvas.height = b.h;
  b.to(canvas.getContext('2d')!);
  return canvas;
}
function softballFace(b: Brush, x: number, y: number, r: number) {
  b.limb(ramp('#D3D63E'), x, y, r, x, y, r);
  const red = rgb('#C52F2F');
  for (const s of [-1, 1]) for (let i = -4; i <= 4; i++) {
    const [sx, sy] = [x + s * r * (0.62 + (i * i) / 90), y + (i / 5) * r * 0.9];
    b.line(red, sx - s * r * 0.1, sy, sx + s * r * 0.06, sy - r * 0.05, 0.5);
  }
  for (const s of [-1, 1]) b.limb([0, 1, 2, 3, 4].map(() => INK), x + s * r * 0.24, y - r * 0.2, r * 0.1, x + s * r * 0.24, y - r * 0.14, r * 0.1);
  for (let a = 0.35; a < Math.PI - 0.35; a += 0.12) b.line(INK, x + Math.cos(a) * r * 0.38, y + r * 0.12 + Math.sin(a) * r * 0.3, x + Math.cos(a + 0.12) * r * 0.38, y + r * 0.12 + Math.sin(a + 0.12) * r * 0.3, 0.7);
}

/** Before a match in a London park on a summer evening, for a team with no office of its own: some of the squad, and bunting in their colours. */
function gathering(id: string): Scene {
  const { scene } = place(id) as unknown as { scene: { venue: string; ground: string } };
  const { height: H } = stage;
  const kit = kitOf(us());
  const team = Object.keys(squad().players);
  const cam = { horizon: Math.round(H * 0.5), focal: 262, back: 17, height: 5.5, zoom: 1, panX: 0, panY: 0 };
  const someone = (n: number, x: number, y: number, pose: Pose, turn: number) => ({ x, y, pose: { ...pose, face: pose.face + turn }, kit, look: lookOf(team[n]) });
  const easy = (o: Partial<Pose>): Pose => ({ ...POSES.stand, glove: false, mood: 'grin', ...o });
  return {
    venue: scene.venue,
    ground: groundAt(scene.venue, scene.ground),
    cam,
    infield: true,
    people: [
      someone(1, -8.6, 4, easy({}), 0.35),
      someone(4, -5.9, 5.6, easy({ mood: 'smile' }), -0.3),
      someone(2, -3.2, 2.2, { ...BATTER_POSES.ready0, mood: 'smile' }, 0),
      someone(3, 1.2, 19, POSES.receive, -0.7),
      someone(0, -13.5, 20, POSES.throw, 1.1),
    ],
    flags: [
      { from: [-19, 12, 10.5], to: [-1.5, 15, 11], sag: 1.6, colours: [kit.body, kit.sleeves] },
      { from: [-1.5, 15, 11], to: [15, 13, 10.5], sag: 1.6, colours: [kit.sleeves, kit.body] },
    ],
  };
}
/** Kept, so that coming back to it is instant. */
let last: { key: string; picture: Promise<ImageData> } | null = null;
function gathered(id: string) {
  const scene = gathering(id);
  const key = JSON.stringify([scene, stage]);
  if (last?.key !== key) last = { key, picture: paint(scene, { ...stage }) };
  return last.picture;
}
