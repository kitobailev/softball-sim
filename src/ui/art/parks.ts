import squad from '../../../data/basemakers.json';
import venues from '../../../data/venues.json';
import { matchTuning, type Ground } from '../../sim/config';
import { BATTING, project, stage, type Camera } from '../view';
import { bayer, Brush, clamp, hash, mix, noise, ramp, rgb, step, type Rgb } from './paint';
import { drawArty, drawPerson, lookOf, POSES } from './people';

/** One thing in a park. Which park has what is listed in data/venues.json. */
interface Grove { at: number; height: number; width: number; poplar?: boolean; stems?: number }
interface Feature { type: string; at?: number; x?: number; y?: number; height?: number; color?: string; colors?: string[]; side?: string }
export interface ParkArt {
  sky: string[];
  sun: { x: number; up: number };
  grass: string[];
  dirt: string[];
  treesFar: string[];
  treesMid: string[];
  treesNear: string[];
  /** The trees along the skyline: where across the picture, height, width, and whether it is a clump of poplars. */
  trees: Grove[];
  /** Heaped clouds: where across, how high as a part of the sky, and how wide. Without any, the sky has long thin banks. */
  heaps?: { at: number; up: number; size: number }[];
  /** Cloud colours, underside first. */
  cloud?: string[];
  /** Greener patches in dry grass. */
  patches?: string[];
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

export function sky({ b, art, W, hor }: { b: Brush; art: Pick<ParkArt, 'sky' | 'sun' | 'heaps' | 'cloud'>; W: number; hor: number }) {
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
      const thick = art.heaps ? 0 : cloud(lx, ly) - 0.53;
      if (thick > 0) {
        // Lit on the side facing the sun, in shadow on the other
        const lit = cloud(lx, ly) - cloud(lx + clamp((sx - lx) / 30, -2.5, 2.5), ly + 2.2);
        t += clamp(thick * 14, 0, 1) * (0.55 + lit * 17) - clamp(thick * 6 - 0.55, 0, 0.8);
      }
      let c = step(tones, t, x, y);
      if (far < 9) c = mix(c, [255, 248, 214], far < 4.2 ? 1 : (9 - far) / 7.5);
      b.dot(x, y, c);
    }
  art.heaps?.forEach((h, i) => heap(b, h.at * W, hor * (1 - h.up), h.size * Math.min(1.15, hor / 62), art.cloud!.map(rgb), [sx, sy], i * 17));
}
/** One heaped cloud: domes piled on a flat base, bright round the edge with a grey underside. */
function heap(b: Brush, cx: number, base: number, size: number, tones: Rgb[], [sx, sy]: [number, number], seed: number) {
  const { d } = b;
  const tall = size * 0.22;
  const domes = Array.from({ length: 22 }, (_, i) => {
    const u = (i / 21) * 2 - 1 + (hash(i, seed) - 0.5) * 0.12;
    const pile = Math.pow(Math.max(0, 1 - u * u), 0.7) * (0.55 + noise(u * 2.2 + seed, 5) * 0.9);
    const r = size * (0.055 + hash(i, seed + 1) * 0.055) * (0.5 + pile);
    return { x: cx + (u * size) / 2, y: base - r * 0.4 - hash(i, seed + 2) * pile * tall, r };
  });
  const [l, r] = [cx - size * 0.62, cx + size * 0.62].map((v) => Math.round(v * d));
  const lean = clamp((sx - cx) / size, -1, 1);
  for (let y = Math.max(0, Math.round((base - tall * 2) * d)); y < (base + size * 0.05) * d; y++)
    for (let x = Math.max(0, l); x < Math.min(b.w, r); x++) {
      const [lx, ly] = [x / d, y / d];
      const puff = (noise(lx / 2.6 + seed, ly / 2.2) - 0.5) * 0.5 + (noise(lx / 1.1, ly + seed) - 0.5) * 0.26;
      let deep = -1;
      let lit = 0;
      for (const m of domes) {
        const [nx, ny] = [(lx - m.x) / m.r, (ly - m.y) / (m.r * (ly > m.y ? 0.55 : 0.95))];
        const q = 1 - Math.hypot(nx, ny) + puff;
        if (q > deep) [deep, lit] = [q, nx * lean * 0.5 - ny * 0.7];
      }
      if (deep < 0) continue;
      const height = (base - ly) / (tall * 1.1);
      // Thin edges let the light through
      const edge = clamp(1 - deep * 2.6, 0, 1);
      const near = Math.max(0, 1 - Math.hypot(lx - sx, ly - sy) / 130);
      const t = 0.35 + height * 1.7 + lit * 0.9 + edge * (1.9 + near) + puff * 1.6;
      if (deep < 0.1 && bayer(x, y) > deep * 10) continue;
      b.dot(x, y, step(tones, t, x, y));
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
  const patches = art.patches?.map(rgb);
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
      const green = patches && noise(gx / 19 + 7, gy / 23) * 0.65 + noise(gx / 5, gy / 6 + 30) * 0.35 > 0.55 + bayer(x, y) * 0.12;
      let c = step(green ? patches : grass, t, x, y);

      const rough = (noise(gx / 1.4, gy / 1.8) - 0.5) * 0.9;
      let worn = -1;
      if (gy < 125) {
        const path = Math.min(toLine(gx, gy, 0, 0, half, half), toLine(gx, gy, 0, 0, -half, half), toLine(gx, gy, half, half, 0, half * 2), toLine(gx, gy, -half, half, 0, half * 2));
        if (clay) {
          const corner = Math.min(Math.hypot(gx - half, gy - half), Math.hypot(gx, gy - half * 2), Math.hypot(gx + half, gy - half));
          // Feet have worn the edges soft
          worn = Math.max(2.4 - path, 10.5 - Math.hypot(gx, gy * 1.1), 5 - corner, 5.5 - Math.hypot(gx, gy - 50)) * 0.42 + rough + (noise(gx / 4, gy / 4 + 11) - 0.5) * 1.1;
        } else worn = Math.max(1 - Math.hypot(gx, gy * 1.2) / 6.5, 1 - Math.hypot(gx, gy - 50) / 5, 0.62 - path / 4.4) + rough;
      }
      // Summer: bald patches spread until the whole park is baked
      if (bare > 0 && !clay) worn = Math.max(worn, (noise(gx / 13 + 40, gy / 17) * 0.7 + noise(gx / 3, gy / 4 + 9) * 0.3 - 1 + bare * 1.05) * 3);
      if (worn > 0.28 + bayer(x, y) * 0.16) c = step(dirt, 1.4 + (noise(gx * 1.3, gy * 1.3) - 0.5) * (clay ? 1.5 : 2.4 - bare * 1.1) + far * 1.4 + speck * 0.7, x, y);

      const line = Math.abs(Math.abs(gx) - gy);
      if (gy > 2.5 && gy < (clay ? 160 : 235) && line < Math.max(0.17, 0.28 / s) && (clay || noise(gx, gy) > 0.2)) c = CHALK;
      b.dot(x, y, mix(c, haze, far * far * 0.24));
    }
  }
}

/** A tree built from overlapping clumps of leaves, each lit from the sun's side. */
export function tree({ b, art, W }: { b: Brush; art: Pick<ParkArt, 'sun'>; W: number }, x: number, base: number, h: number, w: number, tones: Rgb[], seed: number, poplar = false, lean = 0) {
  const { d } = b;
  const sun = clamp((art.sun.x * W - x) / 60, -0.85, 0.85);
  const rise = -Math.sqrt(1 - sun * sun * 0.7);
  const bark: Rgb[] = [0.05, 0.15, 0.3, 0.5, 0.75].map((t) => mix(mix(tones[0], [44, 32, 34], 0.75), mix(tones[3], [150, 112, 78], 0.6), t));
  const mid = base - h * (poplar ? 0.53 : 0.575);
  // How far a leaning tree has gone over by this height
  const over = (y: number) => lean * (base - y);
  b.limb(bark, x, base, w * (poplar ? 0.08 : 0.042), x + w * 0.02 + over(mid), mid, w * 0.024);
  if (!poplar) for (const side of [-1, 1]) b.limb(bark, x, base - h * 0.27, w * 0.03, x + side * w * 0.24, base - h * 0.52, w * 0.012);
  const [rx, ry] = poplar ? [w * 0.5, h * 0.48] : [w * 0.5, h * 0.43];
  const clumps = Array.from({ length: poplar ? 46 : 30 }, (_, i) => {
    const a = hash(i, seed) * 6.283;
    const out = Math.sqrt(hash(i, seed + 1)) * 0.82;
    // Up a poplar the leaves are spread evenly, so the tip does not come apart
    const v = poplar ? ((i + hash(i, seed + 5)) / 46) * 1.7 - 0.85 : Math.sin(a) * out;
    // Poplars taper to a point. Other trees are flatter underneath.
    const taper = poplar ? Math.min(1, 0.95 - v * -0.75) : v > 0.3 ? 0.82 : 1;
    const size = poplar ? w * (0.17 + hash(i, seed + 2) * 0.1) * Math.max(0.45, taper) : Math.min(rx, ry) * (0.3 + hash(i, seed + 2) * 0.24);
    const y = mid + v * ry * (poplar ? 1 : v > 0 ? 0.75 : 1);
    return { x: x + over(y) + Math.cos(a) * out * rx * taper, y, r: size, v: v / 0.82, u: Math.cos(a) * out };
  }).sort((m, n) => m.y - n.y);
  const leaf = 1.1 + Math.min(1.6, h / 70);
  for (const c of clumps) {
    const tall = c.r * (poplar ? 2 : 0.88);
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
      const h = art.belt * height * k * (0.75 + hash(i, every) * 0.5) * (art.diamond === 'clay' ? 0.45 + noise(i / 2.3, every) * 1.3 : 1);
      tree(s, x + hash(i, every + 1) * 4, hor + 2.6, h, h * 1.15, belt, i * 13 + every * 100);
    }
  }
  const wide = Math.max(1, W / 390);
  art.trees.forEach((g, i) => {
    if (!g.poplar) return tree(s, g.at * W, hor + 3.5, g.height * k, g.width * k * wide, tones, i * 31 + 900);
    // Poplars grow in clumps of ragged stems, each leaning its own way and thrown about by the wind
    const stems = g.stems ?? 3;
    const each = Array.from({ length: stems }, (_, j) => {
      const at = stems === 1 ? 0 : j / (stems - 1) - 0.5;
      const n = i * 31 + j * 7;
      return { x: g.at * W + (at + (hash(n, 1) - 0.5) * 0.22) * g.width * k * wide, h: g.height * k * (0.66 + hash(n, 2) * 0.34), lean: at * 0.16 + 0.05 + (hash(n, 3) - 0.5) * 0.12, n };
    });
    for (const t of each.sort((a, c) => c.h - a.h)) tree(s, t.x, hor + 3.5, t.h, t.h * (0.2 + hash(t.n, 4) * 0.08), tones, t.n + 900, true, t.lean);
  });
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
const tent = ({ b, at }: Scene, x: number, y: number, color: string) => {
  const t = ramp(color);
  const p = at(x, y);
  const k = p.scale;
  for (const dx of [-5, 4.7]) b.rect(rgb('#D9D6CE'), p.x + dx * k, p.y - 7 * k, 0.3 * k, 7 * k);
  b.shape(t, [[p.x - 5.4 * k, p.y - 7 * k], [p.x, p.y - 11 * k], [p.x + 5.4 * k, p.y - 7 * k]]);
  b.rect(t[1], p.x - 5.4 * k, p.y - 7 * k, 10.8 * k, 1.1 * k);
  b.rect(t[3], p.x + 1 * k, p.y - 7 * k, 4.4 * k, 1.1 * k);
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
  // The tall round tower south of the park: a glass shaft, open galleries, then a drum and a mast
  galleryTower: ['back', (s, f) => {
    const { b, hor, k } = s;
    const x = f.at! * s.W;
    const steel = ['#4F5874', '#6C7690', '#8F98AC', '#BFC1C8', '#F0DDBE'].map((c) => hazy(s, c, 0.3));
    const part = (half: number, from: number, to: number) => b.shape(steel, [[x - half * k, hor - to * k], [x + half * k, hor - to * k], [x + half * k, hor - from * k], [x - half * k, hor - from * k]]);
    part(1.9, 0, 32);
    for (let up = 12; up < 31; up += 1.4) b.rect(steel[1], x - 1.9 * k, hor - up * k, 3.8 * k, 0.45, 0.7);
    // Galleries stand out from a thin core
    part(1.1, 32, 38);
    for (const up of [32, 34, 36, 38]) part(2.7, up, up + 0.7);
    part(2.8, 39, 45);
    for (const up of [40.4, 42, 43.6]) b.rect(rgb('#FFE3A8'), x - 2.6 * k, hor - up * k, 5.2 * k, 0.5, 0.75);
    part(2, 45, 47.5);
    part(1.2, 47.5, 49.5);
    b.line(steel[2], x, hor - 49.5 * k, x, hor - 56 * k, 0.6);
  }],
  // A plain slab of offices beside it
  slab: ['back', (s, f) => {
    const { b, hor, k } = s;
    const x = f.at! * s.W;
    const wall = ['#59627C', '#727C96', '#8A93A8'].map((c) => hazy(s, c, 0.36));
    b.rect(wall[1], x - 5.5 * k, hor - 36 * k, 8 * k, 36 * k);
    b.rect(wall[0], x + 2.5 * k, hor - 36 * k, 3 * k, 36 * k);
    b.rect(wall[2], x - 5.5 * k, hor - 36.8 * k, 11 * k, 0.9 * k);
    for (let up = 34; up > 4; up -= 1.7) for (let i = 0; i < 6; i++) b.rect(hash(up * 10, i) > 0.82 ? rgb('#FFE09A') : wall[0], x + (-4.9 + i * 1.25) * k, hor - up * k, 0.75 * k, 0.8 * k);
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
  // Tall brown-brick Victorian houses. The trees in front hide most of them, so gables and chimneys show in the gaps
  houses: ['back', (s, f) => {
    const { b, W, hor, k } = s;
    const pale = hazy(s, '#B9B4B0', 0.1);
    for (let x = W * (f.x ?? 0) - 6, n = 0; x < W * (f.at ?? 0.8); n++) {
      const w = (13 + hash(n, 3) * 6) * k;
      const top = hor - (17 + hash(n, 4) * 4) * k;
      const brick = hazy(s, ['#5B4036', '#6A4A3B', '#4D3934', '#70503F'][Math.floor(hash(n, 6) * 4)], 0.1);
      const slate = hazy(s, hash(n, 7) > 0.5 ? '#3B3D49' : '#474854', 0.1);
      b.shape(slate, [[x, top + 1], [x + 2 * k, top - 7 * k], [x + w - 2 * k, top - 7 * k], [x + w, top + 1]]);
      b.rect(brick, x, top, w, hor - top + 2);
      const window = (dx: number, dy: number, ww: number, hh: number, i: number) => {
        b.rect(pale, x + (dx - 0.4) * k, top + (dy - 0.4) * k, (ww + 0.8) * k, (hh + 0.8) * k);
        b.rect(hash(n * 7 + i, 31) > 0.86 ? rgb('#FFD98A') : hazy(s, '#2F3648', 0.05), x + dx * k, top + dy * k, ww * k, hh * k);
      };
      // One steep gable or a pair, edged with white boards
      const pair = hash(n, 8) > 0.55;
      for (const [i, dx] of (pair ? [0.6, w / k / 2 + 0.2] : [hash(n, 9) * (w / k - 9)]).entries()) {
        const g = pair ? w / k / 2 - 0.8 : 8.5;
        const peak = top - (pair ? 8 : 10.5) * k;
        b.shape(brick, [[x + dx * k, top + 0.5], [x + (dx + g / 2) * k, peak], [x + (dx + g) * k, top + 0.5]]);
        for (const side of [0, 1]) b.line(pale, x + (dx + side * g) * k, top, x + (dx + g / 2) * k, peak, 0.6 * k);
        window(dx + g / 2 - 0.8, -4, 1.6, 2.6, i);
        window(dx + g / 2 - 2.2, 2, 1.5, 4, i + 2);
        window(dx + g / 2 + 0.7, 2, 1.5, 4, i + 4);
        b.rect(pale, x + (dx + g / 2 - 3) * k, top + 7.5 * k, 6 * k, 0.8 * k);
      }
      const stack = x + (hash(n, 10) > 0.5 ? w - 3 * k : 0.5 * k);
      b.rect(hazy(s, '#54382F', 0.08), stack, top - 12 * k, 3 * k, 8 * k);
      for (const dx of [0.2, 1.7]) b.rect(hazy(s, '#A5674A', 0.08), stack + dx * k, top - 13.4 * k, 0.8 * k, 1.5 * k);
      x += w + (hash(n, 12) > 0.75 ? 5 * k : 0);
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
  // A dark timber fence along the road
  timberFence: ['mid', (s) => {
    const { b, W, hor, k } = s;
    for (let x = 0; x < W; x += 1.3) b.rect(rgb(hash(x * 9, 4) > 0.4 ? '#2B2830' : '#3A3436'), x, hor + 2 - (4.4 + hash(x * 9, 3) * 0.5) * k, 1, 4.6 * k);
  }],
  // Waist-high green railings round the whole ground, with everyone watching from behind them
  rails: ['front', (s, f) => {
    const { b, at } = s;
    const post = ramp(f.color!);
    const half: [number, number][] = [[24, 2], [46, 24], [76, 54], [106, 84], [136, 114], [160, 140], [168, 172], [150, 204], [112, 230], [58, 246], [0, 251]];
    const round = [...half.map(([x, y]): [number, number] => [-x, y]), ...half.slice(0, -1).reverse()];
    const things: { y: number; paint(): void }[] = [];
    round.slice(1).forEach(([x2, y2], i) => {
      const [x1, y1] = round[i];
      const long = Math.hypot(x2 - x1, y2 - y1);
      // Which way is out
      const [ox, oy] = [-(y2 - y1) / long, (x2 - x1) / long];
      const spots = Math.round(long / 9);
      for (let j = 0; j < spots; j++) {
        const spot = (t: number, out: number): [number, number] => [x1 + ((x2 - x1) * (j + t)) / spots + ox * out, y1 + ((y2 - y1) * (j + t)) / spots + oy * out];
        const [a, c] = [spot(0, 0), spot(1, 0)];
        if (a[1] < -30) continue;
        const n = i * 40 + j;
        things.push({ y: Math.min(a[1], c[1]), paint: () => {
          const [p, q, pt, qt] = [at(...a), at(...c), at(...a, 3.4), at(...c, 3.4)];
          b.shape(post[1], [[p.x, p.y], [q.x, q.y], [qt.x, qt.y], [pt.x, pt.y]], undefined, 0.34);
          if (p.scale > 1.6) for (let t = 0; t < 1; t += 0.07) b.line(post[1], p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, pt.x + (qt.x - pt.x) * t, pt.y + (qt.y - pt.y) * t, 0.3, 0.6);
          b.rect(post[1], pt.x - 0.15 * p.scale, pt.y, Math.max(0.5, 0.3 * p.scale), p.y - pt.y);
          b.line(post[2], pt.x, pt.y, qt.x, qt.y, Math.max(0.6, 0.3 * p.scale));
          b.line(post[4], pt.x, pt.y - 0.2, qt.x, qt.y - 0.2, 0.3);
        } });
        // A few stand along the foul lines. Beyond the outfield they sit in one long line.
        const far = a[1] > 190;
        const busy = noise(n / 5.5, 3) - 0.06;
        const group = (t: number, out: number, pose: keyof typeof POSES, id: string) => {
          const [x, y] = spot(t, out);
          things.push({ y, paint: () => person(s, x, y, pose, shirt(Math.round(x * 31 + y * 17)), `${id}-${n}`) });
        };
        if (far) for (let t = 0; t < 1; t += 0.2) if (hash(n, t * 100) < 0.8) group(t + hash(n, t * 90) * 0.1, 4 + hash(n, t * 60) * 5, hash(n, t * 50) > 0.93 ? 'stand' : 'sit', `far${t}`);
        if (!far && busy > 0.44) for (const t of [0.2, 0.65]) if (hash(n, t * 100) < busy * 0.8) group(t + hash(n, t * 90) * 0.2, 1.4 + hash(n, t * 40) * 1.5, hash(n, t * 50) > 0.92 ? 'cheer' : 'stand', `rail${t}`);
        if (!far && busy > 0.5 && hash(n, 61) > 0.6) group(0.4, 7 + hash(n, 60) * 5, 'sit', 'grass');
        if (!far && busy > 0.46 && hash(n, 22) > 0.6) {
          const [x, y] = spot(0.5, 5);
          const bag = ramp(['#2B2D3D', '#3A4668', '#6E3A44', '#4A5A3A'][n % 4]);
          things.push({ y, paint: () => { const p = at(x, y); b.limb(bag, p.x - 0.8 * p.scale, p.y - 0.6 * p.scale, 0.7 * p.scale, p.x + 0.8 * p.scale, p.y - 0.6 * p.scale, 0.6 * p.scale); } });
        }
        if (n % 7 === 4 && far) {
          const [x, y] = spot(0.5, 13);
          things.push({ y, paint: () => tent(s, x, y, f.colors![(n >> 1) % 2]) });
        }
      }
    });
    for (const t of things.sort((m, n) => n.y - m.y)) t.paint();
  }],

  // Tall dark poles, cranked at the top, with a net hanging slack between them
  poleNets: ['front', (s, f) => {
    const { b, W, hor, k } = s;
    const [post, net] = [rgb('#20292F'), rgb('#B9C6D2')];
    const poles = [0, 1, 2, 3, 4].map((i) => {
      const x = (f.at! + i * 0.076 + i * i * 0.007) * W;
      const top = hor - (27 + i * 5 + i * i * 0.9) * k;
      const arm = (i < 2 ? 0 : 1.6 + i * 1.5) * k;
      return { x, top, foot: hor + 4 + i * 1.6, tip: x - arm, tipY: top - arm * 0.22 };
    });
    for (let i = 0; i < 4; i++) {
      const [l, r] = [poles[i], poles[i + 1]];
      const sag = (9 + i * 2) * k;
      const top = (t: number): [number, number] => [l.tip + (r.tip - l.tip) * t, l.tipY + (r.tipY - l.tipY) * t + Math.sin(t * Math.PI) * sag * (0.85 + t * 0.3)];
      const foot = (t: number): [number, number] => [l.x + (r.x - l.x) * t, l.foot + (r.foot - l.foot) * t];
      // The net bellies out a little on its way down
      const hang = (t: number, v: number): [number, number] => {
        const [a, c] = [top(t), foot(t)];
        return [a[0] + (c[0] - a[0]) * v - Math.sin(v * Math.PI) * 1.5 * k, a[1] + (c[1] - a[1]) * v];
      };
      const strand = (at: (q: number) => [number, number]) => { for (let q = 0; q < 1; q += 0.125) b.line(net, ...at(q), ...at(q + 0.125), 0.3, 0.17); };
      for (let t = 0; t <= 1; t += 0.055) strand((q) => hang(t, q));
      for (let v = 0.06; v < 1; v += 0.055) strand((q) => hang(q, v));
      for (let t = 0; t < 1; t += 0.05) b.line(post, ...top(t), ...top(Math.min(1, t + 0.05)), 0.45);
    }
    for (const [i, p] of poles.entries()) {
      const thick = 0.7 + i * 0.16;
      b.rect(post, p.x - thick / 2, p.top, thick, p.foot - p.top);
      if (p.tip < p.x) b.line(post, p.x, p.top, p.tip, p.tipY, thick * 0.8);
    }
  }],

  // Beside the first-base line, in foul ground, so every view shows them
  umpire: ['front', (s) => {
    const p = s.at(21.5, 12.5);
    drawPerson(s.b, p.x, p.y, p.scale, POSES.umpire, { body: '#F2F2EC', pinstripe: '#1D1C26', sleeves: '#F2F2EC', shoulders: '#1D1C26', stripes: true }, lookOf('umpire'));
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
  // Trees and scrub right behind the crowd in the outfield
  thicket: ['front', (s) => {
    const tones = s.art.treesMid.map(rgb);
    for (const [y, step, tall] of [[345, 19, 22], [300, 15, 15]]) for (let x = -400; x <= 400; x += step) {
      const n = x * 3 + y;
      const p = s.at(x + hash(n, 1) * step, y + hash(n, 2) * 16);
      const h = tall * (0.65 + hash(n, 3) * 0.7) * p.scale;
      if (p.x > -h && p.x < s.W + h) tree(s, p.x, p.y + 1, h, h * 1.3, tones, n + 5000);
    }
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
