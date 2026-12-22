import squad from '../../../data/basemakers.json';
import venues from '../../../data/venues.json';
import { matchTuning, type Ground } from '../../sim/config';
import { BATTING, project, stage, type Camera } from '../view';
import { bayer, Brush, clamp, hash, mix, noise, ramp, rgb, step, type Rgb } from './paint';
import { drawArty, drawPerson, lookOf, POSES } from './people';

/** One thing in a park. Which park has what is listed in data/venues.json. */
interface Grove { at: number; height: number; width: number; poplar?: boolean }
interface Feature { type: string; at?: number; x?: number; y?: number; height?: number; color?: string; colors?: string[]; side?: string }
export interface ParkArt {
  sky: string[];
  sun: { x: number; up: number };
  grass: string[];
  dirt: string[];
  treesFar: string[];
  treesMid: string[];
  treesNear: string[];
  /** The trees along the skyline: where across the picture, height, width, and whether it is a poplar. */
  trees: Grove[];
  /** How tall the belt of trees behind them is. */
  belt: number;
  /** worn: grass rubbed away. clay: a proper infield. */
  diamond: string;
  safetyPlate?: string;
  features: Feature[];
}
export const parkArt = (id: string) => venues.venues.find((v) => v.id === id)!.art as unknown as ParkArt;

const half = matchTuning.running.basePath / Math.SQRT2;
const CHALK = rgb('#F0E8CD');
const WHITE = rgb('#FFFAF0');

/** Everything a drawing function needs to know. Positions are in game pixels, or feet through at(). */
interface Scene { b: Brush; art: ParkArt; cam: Camera; W: number; H: number; hor: number; /** Skyline things shrink when there is less sky to put them in. */ k: number; at(x: number, y: number, z?: number): { x: number; y: number; scale: number } }

/** Paints a whole park. density is art pixels to one game pixel. */
export function paintPark(cam: Camera, density: number, venueId: string, ground: Ground): Brush {
  const { width: W, height: H } = stage;
  const b = new Brush(W, H, density);
  const plain = { ...cam, horizon: cam.horizon, zoom: 1, panX: 0, panY: 0 };
  const s: Scene = { b, art: parkArt(venueId), cam: plain, W, H, hor: cam.horizon, k: Math.min(1.15, cam.horizon / 62), at: (x, y, z = 0) => project(x, y, z, plain) };
  sky(s);
  land(s, ground.bare);
  const draw = (when: 'back' | 'mid' | 'front') => {
    for (const f of s.art.features) {
      const [layer, paint] = FEATURES[f.type];
      if (layer === when) paint(s, f);
    }
  };
  draw('back');
  farTrees(s);
  draw('mid');
  treeline(s);
  draw('front');
  bases(s);
  sideline(s);
  if (cam === BATTING) for (const f of s.art.features) if (FEATURES[f.type][0] === 'frame') FEATURES[f.type][1](s, f);
  sunlight(s);
  return b;
}

export function sky({ b, art, W, hor }: { b: Brush; art: Pick<ParkArt, 'sky' | 'sun'>; W: number; hor: number }) {
  const tones = art.sky.map(rgb);
  const last = tones.length - 1;
  const { d } = b;
  const [sx, sy] = [art.sun.x * W, hor - art.sun.up];
  const rows = Math.round((hor + 1) * d);
  // Long flat banks of cloud, breaking up as they get higher
  const cloud = (x: number, y: number) => {
    const deep = hor / Math.max(8, hor - y + 14);
    return noise((x * deep) / 34 + 3, (y * deep) / 7 + 2) * 0.58 + noise((x * deep) / 13, (y * deep) / 3.2 + 8) * 0.28 + noise((x * deep) / 5, (y * deep) / 1.6 + 30) * 0.14;
  };
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < b.w; x++) {
      const [lx, ly] = [x / d, y / d];
      const far = Math.hypot((lx - sx) / 1.8, ly - sy);
      const glow = Math.max(0, 1 - far / 80);
      let t = (ly / hor) * (last - 1.6) + glow * glow * 2.6;
      const thick = cloud(lx, ly) - 0.53;
      if (thick > 0) {
        // Lit on the side facing the sun, in shadow on the other
        const lit = cloud(lx, ly) - cloud(lx + clamp((sx - lx) / 30, -2.5, 2.5), ly + 2.2);
        t += clamp(thick * 14, 0, 1) * (0.55 + lit * 17) - clamp(thick * 6 - 0.55, 0, 0.8);
      }
      let c = step(tones, t, x, y);
      if (far < 9) c = mix(c, [255, 248, 214], far < 4.2 ? 1 : (9 - far) / 7.5);
      b.dot(x, y, c);
    }
}

const toLine = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => {
  const t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1);
  return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
};
function land({ b, art, cam, W, hor }: Scene, bare: number) {
  const { d } = b;
  const grass = art.grass.map(rgb);
  const dirt = art.dirt.map(rgb);
  const clay = art.diamond === 'clay';
  const sunX = art.sun.x * W;
  const haze = rgb(art.sky[art.sky.length - 2]);
  // Shadows on the ground fan out from under the sun
  const shadow = (lx: number, down: number) => {
    const x = sunX + ((lx - sunX) * 4) / (down + 4);
    let dark = 0;
    for (const g of art.trees) dark = Math.max(dark, 1 - Math.abs(x - g.at * W) / (g.width * (g.poplar ? 0.8 : 0.42)));
    return clamp(dark * 3, 0, 1);
  };
  for (let y = Math.round(hor * d); y < b.h; y++) {
    const s = Math.max(0.02, ((y + 0.5) / d - hor) / cam.height);
    const gy = cam.focal / s - cam.back;
    const far = clamp(gy / 260, 0, 1);
    for (let x = 0; x < b.w; x++) {
      const lx = (x + 0.5) / d;
      const gx = (lx - W / 2) / s;
      const speck = hash(x, y) - 0.5;
      let t = 2.3 + (noise(gx / 9, gy / 9) - 0.5) * 1.8 + (noise(gx / 2.1, gy / 3) - 0.5) * 0.9 + far * 1.7;
      if (gy < 90) t += speck * 0.5;
      // Tufts
      if (gy < 60) t += (noise(gx * 1.7, gy * 0.9 + 60) - 0.5) * 1.1;
      // Blades catching the light, close to the camera
      if (s * d > 7 && hash(x, Math.floor(y / 3) + 99) > 0.955) t += hash(x, y >> 2) > 0.5 ? 1.2 : -1.3;
      t += Math.max(0, 1 - Math.abs(lx - sunX) / (W * 0.4)) * 0.9 * (0.4 + far);
      const down = (y + 0.5) / d - hor;
      if (gy > 78) t -= shadow(lx, down) * 1.7 * clamp((gy - 78) / 40, 0, 1) * (0.75 + noise(gx / 5, gy / 9) * 0.5);
      if (Math.abs(gx) > gy + 8 && noise(gx / 14, gy / 20 + 4) > 0.55 && gy < 130) t -= 0.8;
      let c = step(grass, t, x, y);

      const rough = (noise(gx / 1.4, gy / 1.8) - 0.5) * 0.9;
      let worn = -1;
      if (gy < 125) {
        const path = Math.min(toLine(gx, gy, 0, 0, half, half), toLine(gx, gy, 0, 0, -half, half), toLine(gx, gy, half, half, 0, half * 2), toLine(gx, gy, -half, half, 0, half * 2));
        if (clay) {
          const corner = Math.min(Math.hypot(gx - half, gy - half), Math.hypot(gx, gy - half * 2), Math.hypot(gx + half, gy - half));
          worn = Math.max(4.6 - path, 13 - Math.hypot(gx, gy), 9 - corner, 7.5 - Math.hypot(gx, gy - 50)) * 1.6 + rough;
        } else worn = Math.max(1 - Math.hypot(gx, gy * 1.2) / 6.5, 1 - Math.hypot(gx, gy - 50) / 5, 0.62 - path / 4.4) + rough;
      }
      // Summer: bald patches spread until the whole park is baked
      if (bare > 0 && !clay) worn = Math.max(worn, (noise(gx / 13 + 40, gy / 17) * 0.7 + noise(gx / 3, gy / 4 + 9) * 0.3 - 1 + bare * 1.05) * 3);
      if (worn > 0.28 + bayer(x, y) * 0.16) c = step(dirt, 1.4 + (noise(gx * 1.3, gy * 1.3) - 0.5) * (clay ? 1.3 : 2.4 - bare * 1.1) + far * 1.4 + speck * 0.7, x, y);

      const line = Math.abs(Math.abs(gx) - gy);
      if (gy > 2.5 && gy < 235 && line < Math.max(0.17, 0.28 / s) && (clay || noise(gx, gy) > 0.2)) c = CHALK;
      b.dot(x, y, mix(c, haze, far * far * 0.24));
    }
  }
}

/** A tree built from overlapping clumps of leaves, each lit from the sun's side. */
export function tree({ b, art, W }: { b: Brush; art: Pick<ParkArt, 'sun'>; W: number }, x: number, base: number, h: number, w: number, tones: Rgb[], seed: number, poplar = false) {
  const { d } = b;
  const sun = clamp((art.sun.x * W - x) / 60, -0.85, 0.85);
  const rise = -Math.sqrt(1 - sun * sun * 0.7);
  const bark: Rgb[] = [0.05, 0.15, 0.3, 0.5, 0.75].map((t) => mix(mix(tones[0], [44, 32, 34], 0.75), mix(tones[3], [150, 112, 78], 0.6), t));
  const mid = base - h * (poplar ? 0.53 : 0.575);
  b.limb(bark, x, base, w * (poplar ? 0.08 : 0.042), x + w * 0.02, mid, w * 0.024);
  if (!poplar) for (const side of [-1, 1]) b.limb(bark, x, base - h * 0.27, w * 0.03, x + side * w * 0.24, base - h * 0.52, w * 0.012);
  const [rx, ry] = poplar ? [w * 0.5, h * 0.48] : [w * 0.5, h * 0.43];
  const clumps = Array.from({ length: poplar ? 26 : 30 }, (_, i) => {
    const a = hash(i, seed) * 6.283;
    const out = Math.sqrt(hash(i, seed + 1)) * 0.82;
    const v = Math.sin(a) * out;
    // Poplars taper to a point. Other trees are flatter underneath.
    const taper = poplar ? Math.min(1, 0.95 - v * -0.75) : v > 0.3 ? 0.82 : 1;
    const size = poplar ? w * (0.17 + hash(i, seed + 2) * 0.1) * Math.max(0.45, taper) : Math.min(rx, ry) * (0.3 + hash(i, seed + 2) * 0.24);
    return { x: x + Math.cos(a) * out * rx * taper, y: mid + v * ry * (poplar ? 1 : v > 0 ? 0.75 : 1), r: size, v: v / 0.82, u: Math.cos(a) * out };
  }).sort((m, n) => m.y - n.y);
  const leaf = 1.1 + Math.min(1.6, h / 70);
  for (const c of clumps) {
    const tall = c.r * (poplar ? 1.7 : 0.88);
    const [l, r, top, bottom] = [c.x - c.r * 1.25, c.x + c.r * 1.25, c.y - tall * 1.25, c.y + tall * 1.25].map((v) => Math.round(v * d));
    const whole = c.u * sun * 0.9 + c.v * rise * 0.75;
    for (let py = Math.max(0, top); py < Math.min(b.h, bottom); py++)
      for (let px = Math.max(0, l); px < Math.min(b.w, r); px++) {
        const [nx, ny] = [(px / d - c.x) / c.r, (py / d - c.y) / tall];
        const q = nx * nx + ny * ny;
        if (q > 1.5) continue;
        const ragged = noise((px / d) * leaf + seed, (py / d) * leaf * 1.3);
        if (q > 0.55 + ragged * 0.85) continue;
        const t = 1.15 + (nx * sun + ny * rise) * 0.95 + whole + (ragged - 0.5) * 1.3;
        b.dot(px, py, step(tones, t, px, py));
      }
  }
}
/** The hazy mass of trees in the distance. */
function farTrees({ b, art, W, hor, k }: Scene) {
  const { d } = b;
  const haze = rgb(art.sky[art.sky.length - 2]);
  const sunX = art.sun.x * W;
  for (const [layer, height, fade] of [[0, 15, 0.42], [1, 9.5, 0.2]] as const) {
    const tones = art.treesFar.map((c) => mix(rgb(c), haze, fade));
    for (let x = 0; x < b.w; x++) {
      const lx = x / d;
      // A row of rounded treetops
      let top = 0;
      for (let i = Math.floor(lx / 5) - 2; i < lx / 5 + 3; i++) {
        const r = 5 + hash(i, layer + 11) * 4;
        const off = Math.abs(lx - (i + hash(i, layer + 21) * 0.8) * 5) / r;
        if (off < 1) top = Math.max(top, (0.45 + hash(i, layer + 31) * 0.4) * height * k + Math.sqrt(1 - off * off) * r * 0.55 * k);
      }
      top += (noise(lx * 1.6, layer * 5) - 0.5) * 1.6;
      for (let y = Math.max(0, Math.round((hor + 2 - top) * d)); y < (hor + 2) * d; y++) {
        const down = (y / d - (hor + 2 - top)) / top;
        const puff = noise(lx / 3.4 + layer * 7, y / d / 2.6) - 0.5;
        b.dot(x, y, step(tones, 2.7 - down * 2.6 + puff * 2.6 + Math.max(0, 1 - Math.abs(lx - sunX) / 70) * 0.9, x, y));
      }
    }
  }
}
function treeline(s: Scene) {
  const { art, W, hor, k } = s;
  const tones = art.treesMid.map(rgb);
  // A continuous belt of smaller trees, open where the sun and the landmarks are
  const haze = rgb(art.sky[art.sky.length - 2]);
  const open = [[art.sun.x, 13], ...art.features.filter((f) => f.at !== undefined && f.type !== 'houses').map((f) => [f.at!, f.type === 'pavilion' ? 30 : 11])];
  for (const [every, height, fade] of [[8, 0.78, 0.38], [11, 1, 0.16]]) {
    const belt = tones.map((c) => mix(c, haze, fade));
    for (let x = -4, i = 0; x < W + 8; x += every * k, i++) {
      if (open.some(([at, room]) => Math.abs(at * W - x) < room * k)) continue;
      const h = art.belt * height * k * (0.75 + hash(i, every) * 0.5);
      tree(s, x + hash(i, every + 1) * 4, hor + 2.6, h, h * 1.15, belt, i * 13 + every * 100);
    }
  }
  const wide = Math.max(1, W / 390);
  art.trees.forEach((g, i) => tree(s, g.at * W, hor + 3.5, g.height * k, g.width * k * (g.poplar ? 1 : wide), tones, i * 31 + 900, g.poplar));
}

// Features

type Paint = (s: Scene, f: Feature) => void;
const hazy = (s: Scene, hex: string, t: number) => mix(rgb(hex), rgb(s.art.sky[s.art.sky.length - 2]), t);
const person = (s: Scene, x: number, y: number, pose: keyof typeof POSES, body: string, id: string, sleeves = body) => {
  const p = s.at(x, y);
  drawPerson(s.b, p.x, p.y, p.scale, POSES[pose], { body, pinstripe: body, sleeves, shoulders: sleeves }, lookOf(id));
};
const SHIRTS = ['#D9553F', '#E8D9B0', '#3F6FA0', '#5B8A56', '#D8A23C', '#8A5C94', '#EDEAE2', '#3A3F55'];
const shirt = (n: number) => SHIRTS[Math.floor(hash(n, 71) * SHIRTS.length)];
/** Calls back for spots down both sides of the pitch, safely outside the foul lines. */
const outside = (from: number, to: number, every: number, off: number, run: (x: number, y: number, n: number) => void) => {
  for (let y = from, n = 0; y < to; y += every) for (const side of [-1, 1]) run(side * (y + off), y, n++);
};

const FEATURES: Record<string, ['back' | 'mid' | 'front' | 'frame', Paint]> = {
  // The concrete barracks tower: narrow ribs, with a heavier crown at the top
  tower: ['back', (s, f) => {
    const { b, hor, k } = s;
    const x = f.at! * s.W;
    const q = (dx: number, up: number, w: number, h: number, c: Rgb) => b.rect(c, x + dx * k, hor - up * k, w * k, h * k);
    const [body, lit, shade, glass] = [hazy(s, '#8A8796', 0.3), hazy(s, '#E8D3B4', 0.2), hazy(s, '#5F6078', 0.3), hazy(s, '#4B5370', 0.25)];
    q(-6, 47, 12, 47, body);
    q(-6, 47, 2, 47, f.at! > s.art.sun.x ? lit : shade);
    q(4, 47, 2, 47, f.at! > s.art.sun.x ? shade : lit);
    for (let up = 40; up > 5; up -= 1.9) for (let i = 0; i < 4; i++) q(-3.6 + i * 1.95, up, 1.2, 1, hash(i + 40, up * 7) > 0.8 ? rgb('#FFE39A') : glass);
    q(-7.2, 50, 14.4, 7.5, body);
    q(-7.2, 50, 14.4, 0.8, lit);
    for (let i = 0; i < 6; i++) q(-6 + i * 2.15, 48.4, 1.2, 4.8, glass);
    q(-7.2, 43.2, 14.4, 0.7, shade);
    q(-3, 53, 6, 3, shade);
    // Lower wing and the hotel beyond
    q(7, 20, 15, 20, hazy(s, '#8E7F88', 0.5));
    for (let up = 18; up > 6; up -= 2.4) q(8, up, 13, 1, hazy(s, '#5B6080', 0.5));
  }],
  // The Albert Memorial: a gabled canopy on four pillars, under a thin spire with a gold cross
  memorial: ['back', (s, f) => {
    const { b, hor } = s;
    const k = s.k * 0.93;
    const m = f.at! * s.W;
    const q = (dx: number, up: number, w: number, h: number, c: Rgb) => b.rect(c, m + dx * k, hor - up * k, w * k, h * k);
    const p = (c: Rgb, pts: [number, number][]) => b.shape(c, pts.map(([dx, up]) => [m + dx * k, hor - up * k] as const));
    const [stone, pale, dark, gold] = [hazy(s, '#6A5F70', 0.16), hazy(s, '#CDB79C', 0.12), hazy(s, '#40384F', 0.12), rgb('#F2C75C')];
    const east = f.at! > s.art.sun.x ? -1 : 1;
    q(-13, 12, 26, 12, stone);
    q(-13, 12, 26, 0.8, pale);
    // Inside the canopy, with the gilded figure
    q(-6.5, 27, 13, 15, dark);
    p(rgb('#FFE08A'), [[-1.6, 13], [1.6, 13], [1.2, 18], [0.6, 20.5], [-0.6, 20.5], [-1.2, 18]]);
    for (const dx of [-8.4, 6]) {
      q(dx, 28, 2.4, 16, stone);
      q(dx + (east > 0 ? 1.6 : 0), 28, 0.8, 16, pale);
      p(stone, [[dx - 0.4, 28], [dx + 2.8, 28], [dx + 1.2, 37]]);
      q(dx + 0.9, 39, 0.6, 2.5, gold);
    }
    p(stone, [[-8, 26], [8, 26], [0, 38]]);
    p(dark, [[-5, 24], [5, 24], [3.6, 28], [0, 31], [-3.6, 28]]);
    q(-6.5, 24.4, 3, 0.9, pale);
    q(3.5, 24.4, 3, 0.9, pale);
    b.line(gold, m - 8 * k, hor - 26 * k, m, hor - 38 * k, 0.6);
    b.line(gold, m + 8 * k, hor - 26 * k, m, hor - 38 * k, 0.6);
    // Spire, in three narrowing stages
    p(stone, [[-3.4, 35], [3.4, 35], [2.6, 43], [-2.6, 43]]);
    p(pale, [[east * 1, 35], [east * 3.4, 35], [east * 2.6, 43], [east * 1, 43]]);
    for (const up of [36.5, 42.6]) q(-3.2, up, 6.4, 0.7, gold);
    p(stone, [[-2, 43], [2, 43], [0.4, 54], [-0.4, 54]]);
    p(pale, [[east * 0.4, 43], [east * 2, 43], [east * 0.4, 54]]);
    q(-1.3, 48.5, 2.6, 0.6, gold);
    q(-0.35, 59, 0.7, 5.5, gold);
    q(-1.5, 57.4, 3, 0.7, gold);
  }],
  // Red-brick mansion blocks showing over the trees
  mansions: ['back', (s) => {
    const { b, W, hor, k } = s;
    for (let x = W * 0.36, n = 0; x < W * 1.02; x += 19 * k, n++) {
      const top = hor - (21 + hash(n, 5) * 5) * k;
      const brick = hazy(s, n % 2 ? '#A8614C' : '#95523F', 0.34);
      const stone = hazy(s, '#F0DEC2', 0.22);
      b.rect(hazy(s, '#5B5468', 0.36), x, top - 3 * k, 18.6 * k, 4 * k);
      b.rect(brick, x, top, 18.6 * k, hor - top);
      for (const g of [2.5, 11]) {
        b.shape(brick, [[x + g * k, top], [x + (g + 5) * k, top], [x + (g + 4.4) * k, top - 4 * k], [x + (g + 2.5) * k, top - 7 * k], [x + (g + 0.6) * k, top - 4 * k]]);
        b.line(stone, x + g * k, top - 0.5, x + (g + 2.5) * k, top - 7 * k, 0.5);
        b.line(stone, x + (g + 5) * k, top - 0.5, x + (g + 2.5) * k, top - 7 * k, 0.5);
        b.rect(hash(n, g) > 0.5 ? rgb('#FFE09A') : hazy(s, '#5A5F7C', 0.2), x + (g + 1.8) * k, top - 3 * k, 1.5 * k, 2 * k);
      }
      for (let up = 2; up < 14; up += 4) {
        b.rect(stone, x, top + (up + 2.8) * k, 18.6 * k, 0.5);
        for (let i = 1.4; i < 17; i += 3.3) b.rect(hash(n * 9 + i, up) > 0.68 ? rgb('#FFE09A') : hazy(s, '#5A5F7C', 0.2), x + i * k, top + up * k, 1.5 * k, 2.2 * k);
      }
      if (n % 3 === 1) b.shape(hazy(s, '#6C7C80', 0.3), [[x + 6.5 * k, top - 6 * k], [x + 12 * k, top - 6 * k], [x + 9.2 * k, top - 13 * k]]);
    }
  }],
  // The Hub: a low glass pavilion under a pale disc of a roof, on its own mound
  pavilion: ['mid', (s, f) => {
    const { b, hor, k } = s;
    const x = f.at! * s.W;
    const grass = s.art.grass.map(rgb);
    b.shape(grass[4], [[x - 48 * k, hor + 3.4], [x - 26 * k, hor - 2.4 * k], [x + 26 * k, hor - 2.4 * k], [x + 48 * k, hor + 3.4]], (u, v) => (v > 0.55 ? grass[3] : u < 0 ? grass[5] : null));
    const y = hor - 2.2 * k;
    b.rect(rgb('#FFE2A0'), x - 19 * k, y - 6.4 * k, 38 * k, 6.4 * k);
    b.rect(rgb('#E9B565'), x - 19 * k, y - 2 * k, 38 * k, 2 * k);
    for (let i = -19; i <= 19; i += 3.8) b.rect(rgb('#5F6574'), x + i * k, y - 6.4 * k, 0.5, 6.4 * k);
    const roof = ['#6F7488', '#9DA3B4', '#C9CCD4', '#F3E9D6', '#FFF6DE'].map(rgb);
    b.shape(roof, [[x - 24 * k, y - 6.6 * k], [x - 15 * k, y - 8.8 * k], [x, y - 10.2 * k], [x + 15 * k, y - 8.8 * k], [x + 24 * k, y - 6.6 * k], [x + 19 * k, y - 5.8 * k], [x - 19 * k, y - 5.8 * k]]);
    b.rect(rgb('#FFF6DE'), x - 14 * k, y - 9 * k, 28 * k, 0.5);
  }],
  // A long Victorian terrace, with pale bay windows and a road in front
  houses: ['back', (s, f) => {
    const { b, W, hor, k } = s;
    const pale = hazy(s, '#F3E7D2', 0.1);
    const lamp = rgb('#FFD98A');
    for (let x = -4, n = 0; x < W * (f.at ?? 0.8); x += 12.5 * k, n++) {
      const top = hor - 19 * k;
      const brick = hazy(s, ['#8F4C3C', '#7F4236', '#99563F'][n % 3], 0.14);
      const slate = hazy(s, '#4A475C', 0.12);
      b.shape(slate, [[x, top + 1], [x + 1.5 * k, top - 5.5 * k], [x + 11.4 * k, top - 5.5 * k], [x + 12.6 * k, top + 1]]);
      b.rect(brick, x, top, 12.6 * k, 20 * k);
      b.rect(pale, x, top, 12.6 * k, 0.7);
      // A gable over the bay
      b.shape(brick, [[x + 0.8 * k, top], [x + 4 * k, top - 7.5 * k], [x + 7.2 * k, top]]);
      b.line(pale, x + 0.8 * k, top, x + 4 * k, top - 7.5 * k, 0.6);
      b.line(pale, x + 7.2 * k, top, x + 4 * k, top - 7.5 * k, 0.6);
      b.rect(pale, x + 1.2 * k, top + 2 * k, 5.6 * k, 13 * k);
      const window = (dx: number, dy: number, w: number, i: number) => b.rect(hash(n * 5 + i, 31) > 0.52 ? lamp : hazy(s, '#424A68', 0.08), x + dx * k, top + dy * k, w * k, 3.4 * k);
      for (const [i, dy] of [3, 9.6].entries()) for (const [j, dx] of [1.8, 3.5, 5.2].entries()) window(dx, dy, 1.1, i * 3 + j);
      window(3.2, -3.6, 1.6, 7);
      window(8.8, 3, 2, 8);
      b.rect(hazy(s, ['#2F5D7A', '#7A2F35', '#2F5D46'][n % 3], 0.1), x + 8.8 * k, top + 9.8 * k, 2 * k, 6 * k);
      b.rect(hazy(s, '#6E3A30', 0.12), x + 10.8 * k, top - 9.5 * k, 2.4 * k, 6 * k);
      for (const dx of [11, 12.3]) b.rect(hazy(s, '#C98A5E', 0.1), x + dx * k, top - 10.8 * k, 0.7 * k, 1.5 * k);
    }
  }],
  // The newer flats at the end of the road
  flats: ['back', (s, f) => {
    const { b, hor, k } = s;
    [[0, 34, 20], [21, 26, 17], [39, 38, 16], [56, 30, 20]].forEach(([dx, h, w], n) => {
      const x = f.at! * s.W + dx * k;
      b.rect(hazy(s, n % 2 ? '#B7A48E' : '#8D7F86', 0.32), x, hor - h * k, w * k, h * k);
      b.rect(hazy(s, '#FFE6BE', 0.2), x, hor - h * k, w * k, 0.7);
      for (let up = h - 3; up > 6; up -= 4) for (let i = 1.5; i < w - 2; i += 3.6) b.rect(hash(i + n * 9, up) > 0.6 ? rgb('#FFD98A') : hazy(s, '#525A78', 0.25), x + i * k, hor - up * k, 2.2 * k, 2 * k);
    });
  }],
  bus: ['mid', (s, f) => {
    const { b, hor, k } = s;
    const x = f.at! * s.W;
    b.rect(rgb('#C23A34'), x, hor - 8 * k, 17 * k, 8 * k);
    b.rect(rgb('#E8695A'), x, hor - 8 * k, 17 * k, 0.7);
    for (const up of [6.6, 3.4]) b.rect(rgb('#FFE2A0'), x + 1 * k, hor - up * k, 15 * k, 1.7 * k);
    for (let i = 4; i < 16; i += 3) b.rect(rgb('#8F2A2A'), x + i * k, hor - 6.6 * k, 0.5, 5 * k);
  }],
  railings: ['front', (s, f) => {
    const { b, W, hor } = s;
    const c = rgb(f.color!);
    for (let x = 0; x < W; x += 1.5) b.rect(c, x, hor + 0.5, 0.5, 5);
    for (const y of [1, 4.6]) b.rect(c, 0, hor + y, W, 0.6);
    for (let x = 6; x < W; x += 18) b.rect(c, x, hor - 0.5, 1, 6.5);
  }],
  gazebos: ['front', (s, f) => {
    const tent = (x: number, y: number, color: string) => {
      const { b, at } = s;
      const t = ramp(color);
      const p = at(x, y);
      const k = p.scale;
      for (const dx of [-5, 4.7]) b.rect(rgb('#D9D6CE'), p.x + dx * k, p.y - 7 * k, 0.3 * k, 7 * k);
      b.shape(t, [[p.x - 5.4 * k, p.y - 7 * k], [p.x, p.y - 11 * k], [p.x + 5.4 * k, p.y - 7 * k]]);
      b.rect(t[1], p.x - 5.4 * k, p.y - 7 * k, 10.8 * k, 1.1 * k);
      b.rect(t[3], p.x + 1 * k, p.y - 7 * k, 4.4 * k, 1.1 * k);
    };
    [-78, -52, -22, 30, 56, 84].forEach((x, i) => tent(x, 262 + (i % 2) * 8, f.colors![i % 2]));
    outside(48, 100, 26, 34, (x, y, n) => tent(x, y, f.colors![(n >> 1) % 2 ^ (n % 2)]));
  }],
  // Tall poles along the first-base side, with netting sagging between them
  poleNets: ['front', (s, f) => {
    const { b, W, hor, k } = s;
    const [post, net] = [rgb('#26343A'), rgb('#C9D2D6')];
    const poles = [0, 1, 2, 3, 4].map((i) => ({ x: (f.at! + i * 0.083 + i * i * 0.004) * W, top: hor - (30 + i * 4.5) * k, foot: hor + 5 + i * 1.6 }));
    for (let i = 0; i < 4; i++) {
      const [l, r] = [poles[i], poles[i + 1]];
      const edge = (t: number) => l.top + (r.top - l.top) * t + Math.sin(t * Math.PI) * 6 * k;
      const foot = (t: number) => l.foot + (r.foot - l.foot) * t;
      for (let x = l.x; x < r.x; x += 2) b.line(net, x, edge((x - l.x) / (r.x - l.x)), x, foot((x - l.x) / (r.x - l.x)), 0.4, 0.13);
      for (let v = 0; v < 1; v += 0.06) b.line(net, l.x, l.top + (l.foot - l.top) * v, r.x, r.top + (r.foot - r.top) * v, 0.4, 0.13);
      for (let t = 0; t < 1; t += 0.1) b.line(post, l.x + (r.x - l.x) * t, edge(t), l.x + (r.x - l.x) * (t + 0.1), edge(t + 0.1), 0.45);
    }
    for (const p of poles) b.rect(post, p.x - 0.5, p.top - 1.5, 1.1, p.foot - p.top + 1.5);
  }],
  crowd: ['front', (s) => {
    for (let i = 0; i < 64; i++) person(s, -105 + i * 3.4 + hash(i, 8) * 2, 244 + hash(i, 9) * 12, i % 7 === 0 ? 'cheer' : 'sit', shirt(i), `crowd-${i}`);
    outside(24, 104, 5, 20, (at, line, n) => {
      const x = at + Math.sign(at) * hash(n, 14) * 5;
      const y = line + hash(n, 15) * 3;
      person(s, x + Math.sign(x) * 4, y + 2, n % 9 === 0 ? 'cheer' : 'stand', shirt(n + 200), `row-${n}`);
      person(s, x, y, 'sit', shirt(n + 100), `side-${n}`);
    });
  }],
  umpire: ['front', (s) => {
    const p = s.at(62, 47);
    drawPerson(s.b, p.x, p.y, p.scale, POSES.stand, { body: '#F2F2EC', pinstripe: '#1D1C26', sleeves: '#1D1C26', shoulders: '#1D1C26' }, lookOf('umpire'));
  }],
  otherMatches: ['front', (s) => {
    // Kept beyond the outfield, on their own pitches
    [[-132, 285], [-108, 315], [-84, 290], [-60, 330], [98, 300], [122, 275], [150, 320], [176, 296], [28, 345], [-14, 350]].forEach(([x, y], i) =>
      person(s, x, y, (['stand', 'run0', 'crouch', 'run3'] as const)[i % 4], i % 2 ? '#F0DFC0' : '#D96A3A', `other-${i}`));
  }],
  shadeTree: ['front', (s, f) => {
    const p = s.at(f.x!, f.y!);
    const h = f.height! * p.scale;
    s.b.shape(rgb(s.art.grass[0]), [[p.x - h * 0.7, p.y + 1], [p.x + h * 0.5, p.y + 0.5], [p.x + h * 0.3, p.y + 2.5], [p.x - h, p.y + 3]], undefined, 0.7);
    tree(s, p.x, p.y + 1, h, h * 1.05, s.art.treesMid.map(rgb), Math.abs(f.x!) * 11);
  }],
  picnics: ['front', (s) => {
    [[-118, 236], [-60, 275], [62, 285], [104, 262]].forEach(([x, y], i) => {
      const p = s.at(x, y);
      s.b.shape(rgb(['#C5574A', '#4F7FA8', '#E0C46A', '#D98A6A'][i]), [[p.x - 5 * p.scale, p.y], [p.x + 5 * p.scale, p.y], [p.x + 7 * p.scale, p.y + 1.4], [p.x - 7 * p.scale, p.y + 1.4]]);
      for (const dx of [-4, 0.5, 4.5]) person(s, x + dx, y - 1, 'sit', shirt(i * 5 + dx * 2), `picnic-${i}-${dx}`);
    });
  }],
  bikes: ['front', (s) => {
    for (const [x, y, color] of [[-20.5, 13, '#2F8F86'], [-25, 15.5, '#C5574A']] as const) bike(s, x, y, color);
  }],
  frame: ['frame', (s, f) => {
    const near = s.art.treesNear.map(rgb);
    if (f.side !== 'right') tree(s, -5, s.hor + 16, 96, 74, near, 4242);
    if (f.side !== 'left') tree(s, s.W + 16, s.hor + 12, 76, 60, near, 777);
  }],
  netting: ['frame', (s) => {
    // The backstop is behind the camera, so only its wings show
    const { b, W, H } = s;
    const [post, net] = [rgb('#3C4A44'), rgb('#DADFD8')];
    for (const side of [0, 1]) {
      const x = (v: number) => (side ? W - v : v);
      for (let i = -H; i < H; i += 5) {
        b.line(net, x(0), i, x(26), i + 26, 0.5, 0.26);
        b.line(net, x(0), i + 26, x(26), i, 0.5, 0.26);
      }
      b.rect(post, x(26) - 0.8, 0, 1.6, H);
      b.rect(ramp('#3C4A44')[4], x(26) + 0.4, 0, 0.5, H);
    }
  }],
};

function bike({ b, at }: Scene, x: number, y: number, color: string) {
  const p = at(x, y);
  const k = p.scale;
  const q = (a: number, z: number): [number, number] => [p.x + a * k, p.y - z * k];
  const tyre = rgb('#20222E');
  for (const c of [-1.7, 1.8]) for (let i = 0; i < 40; i++) {
    const a = (i / 40) * 6.283;
    b.rect(tyre, q(c + Math.cos(a) * 1.05, 0)[0], q(0, 1.1 + Math.sin(a) * 1.05)[1], 0.16 * k, 0.16 * k);
  }
  const tube = ramp(color)[3];
  for (const [m, n] of [[[-1.7, 1.1], [-0.6, 2.7]], [[-0.6, 2.7], [1.25, 2.7]], [[1.25, 2.7], [0.1, 1.1]], [[0.1, 1.1], [-0.6, 2.7]], [[-1.7, 1.1], [0.1, 1.1]], [[1.8, 1.1], [1.15, 3.2]]]) b.line(tube, ...q(m[0], m[1]), ...q(n[0], n[1]), 0.18 * k);
  b.line(tyre, ...q(-1.1, 2.95), ...q(-0.2, 2.95), 0.22 * k);
  b.line(tyre, ...q(0.8, 3.3), ...q(1.6, 3.2), 0.16 * k);
}

function bases({ b, art, at }: Scene) {
  for (const [x, y] of [[half, half], [0, half * 2], [-half, half]]) {
    const p = at(x, y);
    const k = Math.max(p.scale, 1.4);
    b.rect(WHITE, p.x - 0.9 * k, p.y - 0.35 * k, 1.8 * k, 0.6 * k);
    b.rect(rgb('#B3A48C'), p.x - 0.9 * k, p.y + 0.2 * k, 1.8 * k, 0.25 * k);
  }
  const plate = (dx: number, col: Rgb, drop: number) => {
    const q = (x: number, y: number): [number, number] => {
      const p = at(x + dx, y);
      return [p.x, p.y + drop];
    };
    b.shape(col, [q(-0.75, 1.1), q(0.75, 1.1), q(0.75, 0.3), q(0, -0.45), q(-0.75, 0.3)]);
  };
  // Runners use the coloured half, so nobody collides at home
  if (art.safetyPlate) plate(1.7, rgb(art.safetyPlate), 0);
  plate(0, rgb('#8F7F69'), 0.8);
  plate(0, WHITE, 0);
}

/** The team's things, well outside the foul line, with Arty watching from the cool box. */
function sideline(s: Scene) {
  const { b } = s;
  const { x, y, scale } = s.at(-12.4, 3);
  const k = scale * 0.78;
  const limb = (hex: string, ax: number, az: number, ar: number, bx: number, bz: number, br: number) => b.limb(ramp(hex), x + ax * k, y - az * k, ar * k, x + bx * k, y - bz * k, br * k);
  b.shape(rgb('#181A2C'), [[x + 1.4 * k, y - 0.1 * k], [x + 1.2 * k, y + 0.25 * k], [x - 7.5 * k, y + 0.45 * k], [x - 7 * k, y - 0.1 * k]], undefined, 0.42);
  limb('#5C7A3A', -5.2, 0.55, 0.5, -4.4, 0.6, 0.58);
  limb('#3A4668', -3.6, 0.7, 0.62, -2.5, 0.72, 0.7);
  limb('#20222E', -3.4, 1.4, 0.1, -2.7, 1.4, 0.1);
  // A bat leaning on the bags
  limb('#D9A95C', -4.4, 0.3, 0.08, -3.7, 2.3, 0.17);
  b.shape(ramp('#3B6FB0'), [[x - 1.2 * k, y - 1.4 * k], [x + 1.2 * k, y - 1.4 * k], [x + 1.15 * k, y], [x - 1.15 * k, y]]);
  b.shape(ramp('#F2EDE2'), [[x - 1.3 * k, y - 1.8 * k], [x + 1.3 * k, y - 1.8 * k], [x + 1.3 * k, y - 1.35 * k], [x - 1.3 * k, y - 1.35 * k]]);
  if (squad.mascot.id === 'arty') drawArty(b, x, y - 1.7 * k, k * 0.95);
}

/** Warm light from the sun, cooler towards the edges. */
function sunlight({ b, art, W, hor }: Scene) {
  const { data, w, h, d } = b;
  const [sx, sy] = [art.sun.x * W * d, (hor - art.sun.up) * d];
  const reach = W * d * 0.75;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const t = Math.min(1, Math.hypot(x - sx, y - sy) / reach);
      const warm = (1 - t) * (1 - t);
      const i = (y * w + x) * 4;
      data[i] *= 0.93 + warm * 0.24;
      data[i + 1] *= 0.92 + warm * 0.15;
      data[i + 2] *= 0.98 - warm * 0.1;
    }
}
