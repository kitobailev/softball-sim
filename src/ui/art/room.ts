import { evening } from './group';
import { Brush, clamp, hash, mix, noise, ramp, rgb, step, type Rgb } from './paint';
import { drawArty, drawPerson, POSES, type Pose } from './people';
import type { Crowd } from './karaoke';
import { TALL, WIDE, type Size } from './shopfront';

/** Colours for the inside of a pub, from data/rooms.json. */
export interface RoomArt {
  id: string; ceiling: string; wall: string; dado: string; rail: string; wood: string; counter: string; shelf: string; floor: string; table: string; seat: string;
  brick: string; metal: string; frame: string; mount: string; light: string; leaf: string; globe: string; cloth: string[];
}
const NIGHT = rgb('#14121A');
const WHITE = rgb('#FBF7EC');
/** Where the ceiling meets the back wall, where the panelling starts, and where the floor does. The middle of the view is EYE. */
const [TOP, DADO, FLOOR, EYE] = [35, 88, 124, 74];
/** The near and far edges of the long table, and how high it stands. */
const TABLE = { back: 108, front: 119, foot: 127 };
/** Pixels to the foot for anyone behind the table, and where their feet would be. */
const SEATED = { size: 11.4, foot: 131 };
/** Kept clear at the end of the table for the mascot. */
const MASCOT = 22;

const LOOSE: Pose = { ...POSES.sit, glove: false, mood: 'grin', hip: [0, -0.35, 1.5], lean: 0.05 };
const at = (face: number, o: Partial<Pose> = {}): Pose => ({ ...LOOSE, face, hands: [[0.55, 0.85, 2.15], [-0.55, 0.85, 2.15]], elbows: [[0.7, -0.6, -0.4], [-0.7, -0.6, -0.4]], ...o });
/** How each person along the table is sitting, from left to right. */
const SITTING: Pose[] = [
  at(0.55, { mood: 'laugh' }),
  at(0.15, { does: ['wave', undefined], mood: 'laugh', hands: [[1.15, 0.4, 4.7], [-0.55, 0.85, 2.15]], elbows: [[1, 0.1, -0.5], [-0.7, -0.6, -0.4]] }),
  at(-0.45),
  at(0.4, { hands: [[0.12, 0.95, 2.3], [-0.12, 0.95, 2.3]], lean: 0.12 }),
  at(-0.2, { mood: 'laugh', nod: -0.12, lean: -0.05 }),
  at(-0.6, { does: ['point', undefined], hands: [[0.9, 0.9, 3.7], [-0.55, 0.85, 2.15]] }),
  at(0.3, { does: ['fist', 'fist'], mood: 'laugh', hands: [[0.95, 0.4, 5.0], [-0.95, 0.4, 5.0]], elbows: [[1, 0.1, -0.4], [-1, 0.1, -0.4]] }),
  at(-0.35, { mood: 'laugh' }),
];
const STAND: Pose = { ...POSES.stand, glove: false, mood: 'grin' };
/** At the bar. A pint only ever goes to someone made up. */
const STANDING: Pose[] = [
  { ...STAND, face: -0.8, holds: ['pint', undefined], hands: [[0.62, 0.85, 4.2], [-0.8, 0.2, 3]], elbows: [[0.8, -0.8, -0.3], [-0.5, -1, 0]] },
  { ...STAND, face: 0.7, mood: 'laugh' },
];

/** How many of ours there is room for along the table. */
export const places = (width: number) => clamp(Math.floor((tableEnd(width) - MASCOT) / 27), 4, SITTING.length);
const barStart = (W: number) => W - 116 - (W - WIDE) * 0.22;
const tableEnd = (W: number) => barStart(W) - 4;

/** The inside of a pub, full of whoever came along. Two rooms, made of the same things: a bar, a dartboard and one long table. */
export function room(b: Brush, { width: W, height: H }: Size, a: RoomArt, { ours, theirs, mascot }: Crowd) {
  const { d } = b;
  const up = H - TALL;
  const Y = (y: number) => y + up;
  const bright = a.id === 'bright';
  const [wall, dado, rail, light, frame, mount, metal] = [a.wall, a.dado, a.rail, a.light, a.frame, a.mount, a.metal].map(rgb);
  const cloth = a.cloth.map(rgb);
  const [wood, counter, shelf, boards] = [a.wood, a.counter, a.shelf, a.floor].map(ramp);
  const bar = barStart(W);
  const box = (c: Rgb, x: number, y: number, w: number, h: number, alpha = 1) => b.rect(c, x, Y(y), w, h, alpha);
  /** Every pixel of a box. */
  const fill = (x0: number, y0: number, x1: number, y1: number, paint: (px: number, py: number, x: number, y: number) => Rgb | null) => {
    for (let y = Math.max(0, Math.round(Y(y0) * d)); y < Math.min(b.h, Math.round(Y(y1) * d)); y++) for (let x = Math.max(0, Math.round(x0 * d)); x < Math.min(b.w, Math.round(x1 * d)); x++) {
      const c = paint(x / d, y / d - up, x, y);
      if (c) b.dot(x, y, c);
    }
  };
  const glow = (cx: number, cy: number, r: number, most: number) => {
    for (let y = Math.max(0, Math.round((Y(cy) - r) * d)); y < Math.min(b.h, (Y(cy) + r) * d); y++) for (let x = Math.max(0, Math.round((cx - r) * d)); x < Math.min(b.w, (cx + r) * d); x++) {
      const near = 1 - Math.hypot(x / d - cx, y / d - Y(cy)) / r;
      if (near > 0) b.dot(x, y, light, near * near * most);
    }
  };
  /** Along the grain. */
  const planks = (t: readonly Rgb[], x0: number, y0: number, x1: number, y1: number, tone = 1.6) => fill(x0, y0, x1, y1, (px, py, x, y) => step(t, tone + (noise(px / 14, py / 1.6) - 0.5) * 1.5, x, y));

  ceiling();
  walls();
  floor();
  if (bright) crammed();
  else panelled();
  theBar();
  people();
  table();

  /** Seen from below, so that whatever is nearest is biggest. */
  function ceiling() {
    const far = EYE - TOP;
    const lamps = snugLamps();
    fill(0, -up, W, TOP, (px, py, x, y) => {
      const near = (EYE - py) / far;
      const [across, deep] = [(px - W / 2) / near, 1 / near];
      if (!bright) {
        // Gloss paint, with the lamps shining in it
        const shine = Math.max(...lamps.map((l) => 1 - Math.abs(px - (W / 2 + (l - W / 2) * near)) / (7 * near))) * clamp((py + up) / (TOP + up) + 0.25, 0, 1);
        const c = step([mix(rgb(a.ceiling), NIGHT, 0.5), rgb(a.ceiling), rail, mix(rail, light, 0.45)], 0.45 + (noise(across / 9, deep * 26) - 0.5) * 0.9 + clamp(shine, 0, 1) * 1.7, x, y);
        return Math.abs(across % 62) < 0.8 ? mix(c, NIGHT, 0.4) : c;
      }
      // Scarves pinned up in rows, one after another
      const row = Math.floor((1 - deep) * 13 + 0.35);
      const v = ((1 - deep) * 13 + 0.35) % 1;
      const wide = 46;
      const along = across + 600 + (row % 2) * 19;
      const n = Math.floor(along / wide);
      const u = (along % wide) / wide;
      const plain = step([mix(rgb(a.ceiling), rgb(a.wall), 0.5), rgb(a.ceiling), WHITE], 0.9 + noise(px / 9, py / 5) * 0.8, x, y);
      if (v > 0.78 || u > 0.93 || hash(n, row + 7) < 0.1) return mix(plain, NIGHT, v > 0.78 && v < 0.86 ? 0.25 : 0.04);
      const [one, two] = [cloth[Math.floor(hash(n, row) * cloth.length)], cloth[Math.floor(hash(n, row + 40) * cloth.length)]];
      const kind = Math.floor(hash(n, row + 80) * 4);
      if (u < 0.04 || u > 0.89) return Math.floor(v * 9) % 2 ? one : plain;
      const c = kind === 0 ? (Math.floor(u * 9) % 2 ? one : two) : kind === 1 ? (v > 0.24 && v < 0.54 ? two : one) : kind === 2 ? (u < 0.24 || u > 0.7 ? two : one) : Math.floor(v * 4) % 2 ? one : two;
      return mix(c, NIGHT, clamp(0.06 + v * 0.22 + (noise(px / 3, py / 2) - 0.5) * 0.2, 0, 0.4));
    });
    box(mix(rail, NIGHT, 0.3), 0, TOP - 1.4, W, 2);
    if (bright) return;
    box(rail, 0, TOP + 0.6, W, 1);
    box(NIGHT, 0, TOP + 1.6, W, 1, 0.4);
  }
  function walls() {
    fill(0, TOP + (bright ? 0.6 : 2.4), W, DADO, (px, py, x, y) => step([mix(wall, NIGHT, bright ? 0.3 : 0.45), mix(wall, NIGHT, 0.12), wall, mix(wall, light, 0.25)], 1.5 + (noise(px / 11, py / 13) - 0.5) * 0.9 - ((DADO - py) < 6 ? 0.2 : 0) + (py - TOP < 5 ? -0.5 : 0), x, y));
    fill(0, DADO, W, FLOOR, (px, py, x, y) => step([mix(dado, NIGHT, 0.45), dado, mix(dado, wall, 0.3)], 0.8 + (noise(px / 8, py / 11) - 0.5) * 0.8, x, y));
    box(rail, 0, DADO - 1.4, W, 2);
    box(mix(rail, light, 0.35), 0, DADO - 1.4, W, 0.5);
  }
  function floor() {
    fill(0, FLOOR, W, TALL + 1, (px, py, x, y) => {
      const near = (py - EYE) / (FLOOR - EYE);
      const across = (px - W / 2) / near + 900;
      const n = Math.floor(across / 9);
      const end = (1 / near + hash(n, 3)) * 5;
      if (across % 9 < 0.5 || end % 1 < 0.02) return boards[0];
      return step(boards, 1.7 + (hash(n, Math.floor(end)) - 0.5) * 1.1 + (noise(across / 2, near * 9) - 0.5) * 0.9, x, y);
    });
  }

  /** Something in a frame. */
  function hung(x: number, y: number, w: number, h: number, seed: number, what: 'photo' | 'print' | 'horse' | 'shirt') {
    box(NIGHT, x + 0.8, y + 0.9, w, h, 0.35);
    box(frame, x, y, w, h);
    box(mix(frame, light, 0.35), x, y, w, 0.5);
    const edge = what === 'print' || what === 'horse' ? 2.2 : 1;
    const [l, t, wide, high] = [x + 1, y + 1, w - 2, h - 2];
    box(what === 'shirt' ? mix(mount, cloth[(seed + 3) % cloth.length], 0.2) : mount, l, t, wide, high);
    const [cx, cy] = [x + w / 2, y + h / 2];
    if (what === 'shirt') {
      const c = cloth[seed % cloth.length];
      const trim = cloth[(seed + 3) % cloth.length];
      const s = Math.min(w / 17, h / 20);
      const p = (pts: [number, number][]) => pts.map(([i, j]): [number, number] => [cx + i * s, Y(cy + j * s)]);
      b.shape(ramp(a.cloth[seed % cloth.length]), p([[-3.6, -7.4], [3.6, -7.4], [7.4, -4.4], [5.4, -1], [4, -2.2], [4, 7.6], [-4, 7.6], [-4, -2.2], [-5.4, -1], [-7.4, -4.4]]), seed % 3 === 0 ? (u) => (Math.abs(u * 3.2) % 1 < 0.4 ? trim : null) : undefined);
      b.shape(trim, p([[-1.8, -7.6], [1.8, -7.6], [0, -5]]));
      if (seed % 3 === 1) b.rect(trim, cx - 4 * s, Y(cy - 0.4 * s), 8 * s, 2.4 * s);
      if (seed % 3 !== 0) b.rect(mix(c, NIGHT, 0.4), cx - 4 * s, Y(cy + 6.8 * s), 8 * s, 0.8 * s);
      return;
    }
    if (what === 'horse') {
      const coat = rgb(['#7A3F22', '#3A2A24', '#8C6A48'][seed % 3]);
      const s = Math.min(w / 20, h / 15);
      const [hx, hy] = [cx - 0.8 * s, Y(cy + 0.4 * s)];
      box(mix(mount, rgb(a.leaf), 0.35), x + edge, cy + 3.4 * s, w - edge * 2, 1.4 * s);
      for (const i of [-3.2, -2.2, 2.6, 3.6]) b.line(coat, hx + i * s, hy + s, hx + (i + 0.3) * s, hy + 4.2 * s, 0.7 * s);
      b.limb([coat, coat, coat, mix(coat, light, 0.2), mix(coat, light, 0.3)], hx - 2.6 * s, hy, 1.8 * s, hx + 2.8 * s, hy, 1.7 * s);
      b.line(coat, hx + 3.4 * s, hy - 0.6 * s, hx + 5.6 * s, hy - 3.8 * s, 1.7 * s);
      b.line(coat, hx + 5.4 * s, hy - 4 * s, hx + 7.4 * s, hy - 3 * s, 1.2 * s);
      b.line(mix(coat, NIGHT, 0.5), hx - 4.2 * s, hy - 0.6 * s, hx - 5.2 * s, hy + 2.6 * s, 0.6 * s);
      return;
    }
    // A made-up view, or a row of people too small to be anyone
    const sky = mix(rgb('#A9B9BE'), mount, hash(seed, 1) * 0.6);
    box(sky, x + edge, y + edge, w - edge * 2, h - edge * 2);
    const land = [rgb(a.leaf), rgb('#8A7A5A'), rgb('#5A6A70')][seed % 3];
    fill(x + edge, y + edge, x + w - edge, y + h - edge, (px, py) => (py > cy + Math.sin(px / 3 + seed) * h * 0.08 + h * 0.05 ? mix(land, NIGHT, noise(px, py) * 0.3) : null));
    if (what === 'photo') for (let i = 0; i * 2.4 < w - edge * 2 - 2; i++) {
      const px = x + edge + 1.2 + i * 2.4;
      box(cloth[(seed + (i % 2) * 2) % cloth.length], px - 0.8, cy + h * 0.06, 1.7, h * 0.22);
      box(mix(rgb('#B98A6A'), NIGHT, hash(i, seed) * 0.5), px - 0.4, cy - h * 0.06, 1, h * 0.12);
    }
  }
  function dartboard(x: number, y: number, r: number) {
    glow(x, y, r * 2.4, 0.3);
    b.limb([NIGHT, NIGHT, rgb('#221D22'), rgb('#2E282E'), rgb('#3A333A')], x, Y(y), r, x, Y(y), r);
    const [cream, black, red, green] = ['#EADFBF', '#1E1B1E', '#B83A34', '#2F7A4C'].map(rgb);
    fill(x - r, y - r, x + r, y + r, (px, py) => {
      const q = Math.hypot(px - x, py - y) / r;
      if (q > 0.8) return null;
      const even = Math.floor(((Math.atan2(py - y, px - x) / Math.PI + 1) * 10 + 0.5) % 20) % 2 === 0;
      if (q < 0.09) return red;
      if (q < 0.16) return green;
      return q > 0.72 || (q > 0.42 && q < 0.5) ? (even ? red : green) : even ? black : cream;
    });
    for (const [i, j, n] of [[-0.1, 0.05, 0], [0.18, -0.22, 1], [0.05, -0.38, 2]]) {
      b.line(metal, x + i * r, Y(y + j * r), x + i * r + 2, Y(y + j * r) + 1.4, 0.5);
      b.rect(cloth[n], x + i * r + 1.8, Y(y + j * r) + 1, 1.4, 1.2);
    }
  }
  /** Somebody else's match: grass, dirt and a ball. */
  function screen(x: number, y: number, w: number) {
    const h = w * 0.58;
    box(NIGHT, x, y, w, h);
    box(rgb('#5FA35A'), x + 1, y + 1, w - 2, h - 2);
    const [cx, cy, s] = [x + w / 2, Y(y + h / 2 + 0.8), w / 20];
    b.shape(rgb('#C98F58'), [[cx, cy - 4 * s], [cx + 6 * s, cy], [cx, cy + 4 * s], [cx - 6 * s, cy]]);
    b.shape(rgb('#5FA35A'), [[cx, cy - 2 * s], [cx + 3 * s, cy], [cx, cy + 2 * s], [cx - 3 * s, cy]]);
    b.rect(WHITE, cx + 4 * s, cy - 4.4 * s, 1.2 * s, 1.2 * s);
    box(WHITE, x + 1, y + 1, w - 2, 0.6, 0.35);
  }

  /** Every inch of the wall has something on it. */
  function crammed() {
    const end = bar - 22;
    const dart = end * 0.63;
    for (let i = 0, x = 2; x < end - 6; i++) {
      const pick = hash(i, 5);
      const nearDart = x > dart - 28 && x < dart + 13;
      if (nearDart) { x = dart + 13; continue; }
      if (i % 3 === 1 && x + 19 < end) {
        hung(x, 47, 18, 23, i * 2 + 1, 'shirt');
        hung(x + 2, 72, 14, 11, i, 'photo');
        x += 19.4;
        continue;
      }
      const w = 10 + Math.round(pick * 5);
      if (x + w > end) break;
      hung(x, 46 + (i % 2), w, 10, i + 11, 'photo');
      hung(x + 0.6, 58 + (i % 2), w - 1.2, 12, i + 23, hash(i, 9) < 0.35 ? 'horse' : 'photo');
      hung(x, 72 + (i % 2), w, 11, i + 37, 'photo');
      x += w + 1.4;
    }
    dartboard(dart, 63, 11);
    // Plain flags on a string, right along the wall
    b.line(rgb('#F2EFE6'), 0, Y(39), W, Y(39), 0.4);
    for (let i = 0; i * 7.4 < W; i++) {
      const [x, c] = [i * 7.4 + 1, cloth[Math.floor(hash(i, 61) * cloth.length)]];
      box(c, x, 39, 5.4, 6);
      box(cloth[Math.floor(hash(i, 62) * cloth.length)], x, 39 + (i % 2 ? 2 : 0), i % 2 ? 5.4 : 1.9, i % 2 ? 2 : 6);
      box(NIGHT, x, 44.4, 5.4, 0.6, 0.25);
    }
    // The brick pillar between the tables and the bar, with a television on it
    const brick = ramp(a.brick);
    fill(end, TOP + 0.6, bar - 4, FLOOR + 6, (px, py, x, y) => {
      const row = Math.floor((py + 300) / 2.8);
      const along = px - end + (row % 2) * 2.6;
      if ((py + 300) % 2.8 < 0.5 || along % 5.2 < 0.5) return mix(brick[0], brick[1], 0.5);
      return step(brick, 1.3 + (hash(Math.floor(along / 5.2), row) - 0.5) * 1.5 + ((px - end) / 18) * 0.7, x, y);
    });
    for (const [i, x] of [0.17, 0.44].map((s) => s * end).entries()) pendant(x, 41 + i);
    screen(end - 5, 48, 26);
    hung(end + 2, 68, 14, 17, 4, 'shirt');
    // The backs of dark wooden benches
    planks([NIGHT, rgb(a.seat), mix(rgb(a.seat), light, 0.2)], 0, 92, end, 95, 1);
    for (let x = 2; x < end; x += 4) box(rgb(a.seat), x, 95, 2, FLOOR - 95);
  }
  function pendant(x: number, y: number) {
    glow(x, y + 5, 26, 0.35);
    b.line(NIGHT, x, Y(0) - up, x, Y(y), 0.5);
    b.shape(ramp(a.metal), [[x - 1.5, Y(y)], [x + 1.5, Y(y)], [x + 6, Y(y + 5)], [x - 6, Y(y + 5)]]);
    box(rgb(a.globe), x - 5, y + 5, 10, 1.2);
  }

  function snugLamps() {
    const end = barStart(W) - 14;
    const many = Math.max(3, Math.round(end / 52));
    return Array.from({ length: many + 1 }, (_, i) => 8 + ((end - 14) * i) / many);
  }
  /** Painted panels, a print in each, and a round lamp between them. */
  function panelled() {
    const lamps = snugLamps();
    const mould = (x0: number, y0: number, x1: number, y1: number) => {
      box(mix(wall, NIGHT, 0.45), x0, y0, x1 - x0, 0.7);
      box(mix(wall, NIGHT, 0.45), x0, y0, 0.7, y1 - y0);
      box(mix(rail, light, 0.2), x0, y1 - 0.6, x1 - x0, 0.6);
      box(mix(rail, light, 0.2), x1 - 0.6, y0, 0.6, y1 - y0);
    };
    lamps.slice(0, -1).forEach((l, i) => {
      const [x0, x1] = [l + 6, lamps[i + 1] - 6];
      mould(x0, 42, x1, 84);
      const mid = (x0 + x1) / 2;
      const last = i === lamps.length - 2;
      if (last) return dartboard(mid, 62, 11.5);
      if (i % 3 === 2) return hung(mid - 9, 48, 18, 25, 6, 'shirt');
      const w = Math.min(x1 - x0 - 4, 32);
      hung(mid - w / 2, 48, w, 25, i, i % 3 ? 'print' : 'horse');
    });
    for (const x of lamps) {
      glow(x, 54, 30, 0.5);
      box(metal, x - 1, 53, 2, 9);
      b.limb([mix(light, metal, 0.5), light, rgb(a.globe), WHITE, WHITE], x, Y(53), 3.8, x, Y(53), 3.8);
    }
    // The long leather bench, buttoned all the way along
    const leather = ramp(a.seat);
    const end = bar - 14;
    fill(0, 91, end, FLOOR, (px, py, x, y) => {
      const roll = py < 95.4;
      const [i, j] = [(px + (Math.floor((py - 95) / 6) % 2) * 4) % 8, (py - 95) % 6];
      const tuft = roll ? 0.9 - Math.abs(py - 92.6) * 0.35 : -1.1 * Math.max(0, 1 - Math.hypot(i - 4, j - 3) / 2.2);
      return step(leather, 1.9 + tuft + (noise(px / 5, py / 4) - 0.5) * 0.7, x, y);
    });
    for (let x = 3; x < end; x += 2.4) box(metal, x, 95, 0.8, 0.8, 0.8);
    // Something green in a pot, where the bench ends
    const px = bar - 9;
    b.shape(ramp('#23242C'), [[px - 5, Y(108)], [px + 5, Y(108)], [px + 4, Y(FLOOR + 4)], [px - 4, Y(FLOOR + 4)]]);
    const leaf = ramp(a.leaf);
    for (let i = 0; i < 13; i++) {
      const lean = (i - 6) * 2.1;
      const high = 34 - Math.abs(i - 6) * 2.4 + hash(i, 2) * 5;
      b.line(leaf[1 + (i % 3)], px, Y(108), px + lean * 0.5, Y(108 - high * 0.65), 1.1);
      b.line(leaf[2 + (i % 2)], px + lean * 0.5, Y(108 - high * 0.65), px + lean, Y(108 - high + Math.abs(lean) * 0.6), 1);
    }
  }

  function theBar() {
    const [l, wide] = [bar, W - bar];
    // Shelves of bottles with a light behind them
    planks(wood, l - 2, TOP + 6, W, 94, 1.3);
    fill(l + 2, TOP + 12, W, 88, (px, py, x, y) => step([shelf[0], shelf[1], shelf[2], shelf[3], light], 2.3 - Math.abs((((px - l) % 27) - 13.5) / 13.5) * 0.9 - ((py - TOP) / 60) * 0.7 + (noise(px / 6, py / 6) - 0.5) * 0.5, x, y));
    for (let x = l + 1; x < W; x += 27) { planks(wood, x, TOP + 9, x + 2, 92, 1.9); box(mix(wood[3], light, 0.2), x, TOP + 9, 0.5, 92 - TOP - 9); }
    for (const [row, y] of [61, 76, 90].entries()) {
      box(wood[0], l, y + 1, wide, 1);
      box(wood[3], l, y, wide, 1);
      for (let x = l + 4.4, i = 0; x < W; x += 4.2, i++) {
        if (((x - l) % 27) > 25 || ((x - l) % 27) < 3 || hash(i, row + 13) < 0.1) continue;
        const t = ramp(['#3E8A58', '#D59A48', '#A34A35', '#E6D3A4', '#6B97B0', '#7F5632', '#C9CED6'][Math.floor(hash(i, row + 3) * 7)]);
        const high = 6.4 + hash(i, row + 33) * 3;
        box(t[1], x - 1.4, y - high * 0.66, 2.8, high * 0.66);
        box(t[3], x - 1.4, y - high * 0.66, 0.8, high * 0.66);
        box(t[2], x - 0.6, y - high, 1.2, high * 0.4);
        box(mount, x - 1.4, y - high * 0.42, 2.8, 1.5, 0.85);
      }
    }
    planks(wood, l - 3, TOP + 3, W, TOP + 11, 2);
    box(mix(wood[3], light, 0.3), l - 3, TOP + 3, wide + 3, 0.7);
    box(NIGHT, l - 3, TOP + 11, wide + 3, 1.2, 0.5);
    // Glasses hanging in a row over the bar
    if (!bright) for (let x = l + 6; x < W; x += 7) { box(WHITE, x, 47, 0.6, 2.4, 0.7); b.shape(mix(WHITE, light, 0.3), [[x - 1.6, Y(49)], [x + 2.2, Y(49)], [x + 1.6, Y(53)], [x - 1, Y(53)]], undefined, 0.55); }
    if (bright) screen(W - 35, 39, 27);
    glow(l + wide / 2, 66, 58, 0.22);
    // The bar itself
    planks(counter, l - 7, 95, W, 98.4, 2.3);
    box(counter[4], l - 7, 95, wide + 7, 0.6);
    box(NIGHT, l - 7, 98.4, wide + 7, 1.4, 0.55);
    planks(wood, l - 4, 99.4, W, 139, 1.5);
    for (let x = l; x < W; x += 24) {
      box(wood[0], x, 104, 20, 0.8); box(wood[0], x, 104, 0.8, 27);
      box(wood[3], x, 130.4, 20, 0.6); box(wood[3], x + 19.4, 104, 0.6, 27);
    }
    b.line(metal, l - 4, Y(134), W, Y(134), 1.3);
    // Pumps and taps. What is in them is nobody's business
    for (let i = 0, x = l + 20; x < W - 12 && i < 6; x += 9 + (i % 2 ? 6 : 0), i++) {
      box(wood[0], x - 1.6, 92.4, 3.2, 2.6);
      box(metal, x - 0.6, 85.4, 1.2, 7.4);
      b.limb(ramp(a.cloth[(i * 2 + 1) % a.cloth.length]), x, Y(84.6), 1.7, x, Y(82), 1.5);
      b.line(metal, x, Y(89.6), x - 2.4, Y(90.6), 0.7);
    }
    for (const x of [l + 4, l + 9]) glass(x, 95, 'pint', 0.9);
  }
  /** Something to drink, standing on y. */
  function glass(x: number, y: number, what: 'pint' | 'lemonade' | 'squash', s = 1) {
    const [drink, top] = { pint: ['#D98E2B', '#FFF6DE'], lemonade: ['#EFE9B4', '#FBF9E4'], squash: ['#F08A2C', '#F6B064'] }[what].map(rgb);
    b.shape(mix(drink, NIGHT, 0.35), [[x - 2.4 * s, Y(y - 7.2 * s)], [x + 2.4 * s, Y(y - 7.2 * s)], [x + 1.9 * s, Y(y)], [x - 1.9 * s, Y(y)]]);
    b.shape(drink, [[x - 1.9 * s, Y(y - 6.4 * s)], [x + 1.9 * s, Y(y - 6.4 * s)], [x + 1.5 * s, Y(y - 0.6)], [x - 1.5 * s, Y(y - 0.6)]]);
    box(top, x - 2 * s, y - 7.2 * s, 4 * s, 1.4 * s);
    box(WHITE, x + 0.7 * s, y - 5.4 * s, 0.6 * s, 4 * s, 0.6);
    if (what === 'lemonade') b.line(rgb('#C5393A'), x + 0.4, Y(y - 6 * s), x + 2.6 * s, Y(y - 10.4 * s), 0.7);
  }

  function people() {
    const LIGHT = { light: evening(bright ? 0.9 : 0.2), tip: 0.1 };
    // Two of the other side, over by the bar
    [[bar + 22, 141, 9.9], [bar + 46, 144, 10.1]].forEach(([x, y, s], i) => {
      const look = theirs.looks[i];
      if (!look) return;
      b.shape(NIGHT, Array.from({ length: 16 }, (_, n): [number, number] => [x + Math.cos(n / 2.55) * 12, Y(y) + Math.sin(n / 2.55) * 2.6]), undefined, 0.3);
      drawPerson(b, x, Y(y), s, STANDING[i], theirs.kit, look, LIGHT);
    });
    const many = Math.min(ours.looks.length, places(W));
    const gap = (tableEnd(W) - 4 - (mascot ? MASCOT : 0)) / Math.max(1, many);
    ours.looks.slice(0, many).forEach((look, i) => drawPerson(b, 2 + gap * (i + 0.5), Y(SEATED.foot), SEATED.size, SITTING[i], ours.kit, look, LIGHT));
  }
  /** One long table, with whatever has not been eaten yet. */
  function table() {
    const end = tableEnd(W);
    const top = ramp(a.table);
    const { back, front, foot } = TABLE;
    fill(0, back, end + 4, front, (px, py, x, y) => {
      if (px > end - 6 + ((py - back) / (front - back)) * 8) return null;
      const near = (py - back) / (front - back);
      return step(top, 2.2 + (noise(px / 16, py * 1.1) - 0.5) * 1.5 + near * 0.3, x, y);
    });
    box(top[4], 0, back, end - 6, 0.5, 0.7);
    planks(top, 0, front, end + 2, foot - 3.4, 0.9);
    box(top[4], 0, front, end + 2, 0.6);
    box(NIGHT, 0, foot - 3.4, end + 2, 3, 0.4);
    // Under the table
    for (let y = Math.round(Y(foot - 3) * d); y < b.h; y++) for (let x = 0; x < (end - 2) * d; x++) b.dot(x, y, NIGHT, clamp(0.82 - (y / d - Y(foot)) / 90, 0.3, 0.82));
    for (const x of [16, end * 0.5, end - 16]) planks(top, x, foot - 3.4, x + 5, 168, 0.5);

    const drinks = ['pint', 'lemonade', 'squash', 'pint', 'lemonade'] as const;
    const many = Math.max(3, Math.floor(end / 42));
    for (let i = 0; i < many; i++) {
      const x = 14 + ((end - 40) * i) / (many - 1);
      glass(x - 9, 115.6 + (i % 2), drinks[i % drinks.length]);
      glass(x + 10, 114.4 + (i % 2) * 1.6, drinks[(i + 2) % drinks.length], 0.95);
      if (i % 2) sweets(x, 117, i);
      else crisps(x, 117.4, i);
    }
    if (mascot) {
      b.shape(NIGHT, Array.from({ length: 16 }, (_, n): [number, number] => [end - 13 + Math.cos(n / 2.55) * 8, Y(114.6) + Math.sin(n / 2.55) * 1.6]), undefined, 0.35);
      drawArty(b, end - 13, Y(115), 8.6);
    }
  }
  /** A bag of crisps torn open flat, as is only right when they are for everybody. */
  function crisps(x: number, y: number, seed: number) {
    const bag = ['#4C8A3E', '#7A3E8E', '#C5393A'][(seed / 2) % 3];
    b.shape(ramp(bag), [[x - 8, Y(y - 3)], [x + 7, Y(y - 4)], [x + 8.6, Y(y + 0.8)], [x - 6.6, Y(y + 1.2)]]);
    b.shape(rgb('#D9DDE2'), [[x - 6.4, Y(y - 2.6)], [x + 5.8, Y(y - 3.4)], [x + 7, Y(y + 0.2)], [x - 5.4, Y(y + 0.5)]]);
    for (let i = 0; i < 16; i++) {
      const [cx, cy] = [x - 4.4 + hash(i, seed + 1) * 9.4, Y(y - 2.8 + hash(i, seed + 2) * 2.6)];
      b.rect(rgb(i % 3 ? '#F2C458' : '#D99A34'), cx, cy, 1.7, 0.9);
    }
  }
  function sweets(x: number, y: number, seed: number) {
    b.shape(ramp('#E9E4DA'), [[x - 6.4, Y(y - 4)], [x + 6.4, Y(y - 4)], [x + 4, Y(y)], [x - 4, Y(y)]]);
    for (let i = 0; i < 22; i++) {
      const r = hash(i, seed + 5);
      b.rect(rgb(['#E8483E', '#F2B632', '#3FA35A', '#EF7FA8', '#F5F0E4', '#6A4AA0'][i % 6]), x - 5.4 + r * 10.4, Y(y - 4.6 - (1 - Math.abs(r - 0.5) * 2) * 2.2 * hash(i, seed)), 1.5, 1.2);
    }
  }
}
