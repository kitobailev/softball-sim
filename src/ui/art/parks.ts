import venues from '../../../data/venues.json';
import { matchTuning, type Ground } from '../../sim/config';
import { BATTING, project, stage, type Camera } from '../view';
import { bayer, Brush, clamp, hash, mix, noise, ramp, rgb, step, type Rgb } from './paint';
import { drawArty, drawPerson, lookOf, POSES } from './people';

/** One thing in a park. Which park has what is listed in data/venues.json. */
interface Grove { at: number; height: number; width: number; poplar?: boolean; stems?: number; /** Its own colours, if not the same as the rest. */ colors?: string[] }
interface Feature { type: string; at?: number; x?: number; y?: number; height?: number; color?: string; colors?: string[]; side?: string; /** Smaller than life, for things a long way off. */ size?: number }
export interface ParkArt {
  sky: string[];
  /** Can be off the side of the picture. flare: how much it dazzles. */
  sun: { x: number; up: number; flare?: number };
  /** Colour of distant things. Without it, the sky near the horizon. */
  haze?: string;
  /** How much cloud, from 0 for a clear sky. */
  cover?: number;
  /** Grass at the end of a hot summer. */
  dry?: string[];
  /** People out for a walk beyond the outfield, some with a dog. y and from are in feet, and speed in feet a second. */
  strollers?: { y: number; from: number; speed: number; colour: string; dog?: string }[];
  /** Small white flowers in the grass. */
  daisies?: boolean;
  /** Strength of the long shadows running from the sun. */
  rays?: number;
  /** Trees with the light coming through them, and how far across the picture they start. */
  treesLit?: string[];
  litFrom?: number;
  grass: string[];
  dirt: string[];
  treesFar: string[];
  treesMid: string[];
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
  /** Makes the belt one solid wood, with no trunks or gaps. */
  wood?: boolean;
  /** worn: grass rubbed away at the plate and the pitching spot. clay: a proper infield. */
  diamond: string;
  safetyPlate?: string;
  features: Feature[];
}
const hazeOf = (art: ParkArt) => rgb(art.haze ?? art.sky[art.sky.length - 2]);
export const parkArt = (id: string) => venues.venues.find((v) => v.id === id)!.art as unknown as ParkArt;

const half = matchTuning.running.basePath / Math.SQRT2;
const CHALK = rgb('#F0E8CD');
const WHITE = rgb('#FFFAF0');

/** Everything a drawing function needs to know. Positions are in game pixels, or feet through at(). */
interface Scene { b: Brush; /** Who sits on the cool box. */ mascot: string | null; art: ParkArt; cam: Camera; W: number; H: number; hor: number; /** Skyline things shrink when there is less sky to put them in. */ k: number; at(x: number, y: number, z?: number): { x: number; y: number; scale: number } }

/** Paints a whole park. density is art pixels to one game pixel. Without the infield there are no bases, lines or worn patches, only grass. */
export function paintPark(cam: Camera, density: number, venueId: string, ground: Ground, mascot: string | null = null, infield = true): Brush {
  const { width: W, height: H } = stage;
  const b = new Brush(W, H, density);
  const plain = { ...cam, horizon: cam.horizon, zoom: 1, panX: 0, panY: 0 };
  const own = parkArt(venueId);
  // A high sun still has to fit when there is less sky
  const art = { ...own, sun: { ...own.sun, up: Math.min(own.sun.up, cam.horizon * 0.55) } };
  const s: Scene = { b, mascot, art, cam: plain, W, H, hor: cam.horizon, k: Math.min(1.15, cam.horizon / 62), at: (x, y, z = 0) => project(x, y, z, plain) };
  sky(s);
  land(s, ground.bare, infield);
  const draw = (when: 'back' | 'mid' | 'front') => {
    for (const f of s.art.features) {
      const [layer, paint] = FEATURES[f.type];
      if (layer === when) paint(f.size ? { ...s, k: s.k * f.size } : s, f);
    }
  };
  draw('back');
  farTrees(s);
  draw('mid');
  treeline(s);
  draw('front');
  if (infield) {
    bases(s);
    sideline(s);
  }
  if (cam === BATTING) for (const f of s.art.features) if (FEATURES[f.type][0] === 'frame') FEATURES[f.type][1](s, f);
  sunlight(s);
  return b;
}

export function sky({ b, art, W, hor }: { b: Brush; art: Pick<ParkArt, 'sky' | 'sun'> & Partial<Pick<ParkArt, 'heaps' | 'cloud' | 'cover'>>; W: number; hor: number }) {
  const tones = art.sky.map(rgb);
  const last = tones.length - 1;
  const { d } = b;
  const [sx, sy] = [art.sun.x * W, hor - art.sun.up];
  const rows = Math.round((hor + 1) * d);
  // Long flat banks of cloud, breaking up as they get higher
  const cover = art.heaps ? 0 : (art.cover ?? 1);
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
      const thick = cover ? cloud(lx, ly) - 0.53 : 0;
      if (thick > 0) {
        // Lit on the side facing the sun, in shadow on the other
        const lit = cloud(lx, ly) - cloud(lx + clamp((sx - lx) / 30, -2.5, 2.5), ly + 2.2);
        t += (clamp(thick * 14, 0, 1) * (0.55 + lit * 17) - clamp(thick * 6 - 0.55, 0, 0.8)) * cover;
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
function land({ b, art, cam, W, hor }: Scene, bare: number, infield: boolean) {
  const { d } = b;
  const dried = clamp((bare - 0.12) / 0.6, 0, 1);
  const grass = art.grass.map((c, i) => (art.dry ? mix(rgb(c), rgb(art.dry[i]), dried) : rgb(c)));
  const dirt = art.dirt.map(rgb);
  const clay = art.diamond === 'clay';
  const patches = art.patches?.map(rgb);
  const sunX = art.sun.x * W;
  const haze = hazeOf(art);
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
      // Broad, soft changes of colour, so that no one patch stands out and nothing seems to repeat
      let t = 2.45 + (noise(gx / 37 + 3, gy / 51) - 0.5) * 1.5 + (noise(gx / 13, gy / 17 + 21) - 0.5) * 0.8 + far * 1.7;
      if (gy < 90) t += speck * 0.5;
      // Tufts, a few inches across however far off they are, fading before they are too small to draw
      const near = clamp((s * d - 1.6) / 4, 0, 1);
      if (near) t += ((noise(gx * 1.9, gy * 0.8 + 60) - 0.5) * 1.3 + (noise(gx / 1.3 + 17, gy / 2.2) - 0.5) * 0.9) * near;
      // Blades catching the light, close to the camera
      if (s * d > 7 && hash(x, Math.floor(y / 3) + 99) > 0.955) t += hash(x, y >> 2) > 0.5 ? 1.2 : -1.3;
      t += Math.max(0, 1 - Math.abs(lx - sunX) / (W * 0.4)) * 0.9 * (0.4 + far);
      const down = (y + 0.5) / d - hor;
      if (gy > 78) t -= shadow(lx, down) * 1.7 * clamp((gy - 78) / 40, 0, 1) * (0.75 + noise(gx / 5, gy / 9) * 0.5);
      if (art.rays) {
        const across = (lx - sunX) / (down + 7);
        const band = noise(across * 5 + 9, 3) * 0.7 + noise(across * 13, 8 + down / 60) * 0.3;
        // Softer round the plate, where the pitch has to be easy to follow
        t -= (clamp((band - 0.47) * 7, 0, 1) * 1.5 - 0.35) * art.rays * (0.45 + clamp((gy - 20) / 70, 0, 1) * 0.55) * (0.7 + noise(gx / 4, gy / 7) * 0.6);
      }
      // Longer and darker outside the lines, coming in gradually
      if (Math.abs(gx) > gy + 6 && gy < 130) t -= clamp((Math.abs(gx) - gy - 6) / 30, 0, 1) * clamp((noise(gx / 14, gy / 20 + 4) - 0.35) * 4, 0, 1) * 0.6;
      const green = patches && noise(gx / 19 + 7, gy / 23) * 0.65 + noise(gx / 5, gy / 6 + 30) * 0.35 > 0.55 + bayer(x, y) * 0.12;
      let c = step(green ? patches : grass, t, x, y);

      const rough = (noise(gx / 1.4, gy / 1.8) - 0.5) * 0.9;
      let worn = -1;
      if (gy < 125 && infield) {
        if (clay) {
          const path = Math.min(toLine(gx, gy, 0, 0, half, half), toLine(gx, gy, 0, 0, -half, half), toLine(gx, gy, half, half, 0, half * 2), toLine(gx, gy, -half, half, 0, half * 2));
          const corner = Math.min(Math.hypot(gx - half, gy - half), Math.hypot(gx, gy - half * 2), Math.hypot(gx + half, gy - half));
          // Feet have worn the edges soft
          worn = Math.max(2.4 - path, 10.5 - Math.hypot(gx, gy * 1.1), 5 - corner, 5.5 - Math.hypot(gx, gy - 50)) * 0.42 + rough + (noise(gx / 4, gy / 4 + 11) - 0.5) * 1.1;
        } else {
          // Where feet have been all summer: both sides of the plate, the pitcher's spot, round each base, and faintly along the way to first
          const corner = Math.min(Math.hypot(gx - half - 0.5, (gy - half - 0.5) * 1.3), Math.hypot(gx, (gy - half * 2 - 0.5) * 1.3), Math.hypot(gx + half + 0.5, (gy - half - 0.5) * 1.3));
          const box = Math.hypot(Math.abs(gx) - 2.6, (gy - 0.4) * 0.9);
          worn = Math.max(1 - Math.hypot(gx, gy * 1.2) / 4.2, 1 - box / 2.6, 1 - Math.hypot(gx, (gy - 50) * 1.2) / 3.4, 1.35 - corner / 3.6, 0.34 - toLine(gx, gy, 0, 0, half, half) / 5) + rough;
        }
      }
      // Through the summer, bald patches spread until the whole park is baked
      if (bare >= 0.3 && !clay) worn = Math.max(worn, (noise(gx / 4.5 + 70, gy / 6) * 0.72 + noise(gx / 1.4, gy / 2 + 5) * 0.28 - 0.7 + bare * 0.1) * 6, (noise(gx / 13 + 40, gy / 17) * 0.7 + noise(gx / 3, gy / 4 + 9) * 0.3 - 1 + bare * 1.05) * 3);
      // In good grass the earth only shows through softly
      const soft = !clay && bare < 0.3;
      const earth = soft ? clamp((worn - 0.05) * 0.95, 0, 0.72) : worn > 0.28 + bayer(x, y) * 0.16 ? 1 : 0;
      if (earth) c = mix(c, step(dirt, (bare > 0 ? 0.4 + bare * 1.1 : 1.4) + (noise(gx * 1.3, gy * 1.3) - 0.5) * (clay ? 1.5 : 2.4 - bare * 1.1) + far * 1.4 + speck * 0.7, x, y), earth);

      // Daisies and clover in drifts, out of the way of the infield
      if (art.daisies && !earth && s * d > 1.1 && s * d < 9 && hash(x, y + 3) > 0.5 && hash(Math.floor(gx * 1.6), Math.floor(gy * 0.7) + 7) > 0.95 && Math.hypot(gx, gy - 46) > 58 && noise(gx / 11 + 31, gy / 13) > 0.6) c = mix(c, WHITE, 0.55);

      const line = Math.abs(Math.abs(gx) - gy);
      if (infield && gy > 2.5 && gy < (clay ? 160 : 235) && line < Math.max(0.17, 0.28 / s) && (clay || noise(gx, gy) > 0.2)) c = CHALK;
      b.dot(x, y, mix(c, haze, far * far * 0.24));
    }
  }
}

/** A round bunch of leaves. u and v say where in the tree it is, from -1 to 1. */
interface Clump { x: number; y: number; r: number; tall: number; u: number; v: number }
interface Leaves { sun: number; rise: number; seed: number; /** How fine the leaves are. */ leaf: number; /** How many gaps the sky shows through. */ airy?: number }
/** Overlapping bunches of leaves, each lit from the sun's side. */
function foliage(b: Brush, clumps: Clump[], tones: Rgb[], { sun, rise, seed, leaf, airy = 0 }: Leaves) {
  const { d } = b;
  for (const c of clumps) {
    const [l, r, top, bottom] = [c.x - c.r * 1.25, c.x + c.r * 1.25, c.y - c.tall * 1.25, c.y + c.tall * 1.25].map((v) => Math.round(v * d));
    const whole = c.u * sun * 0.9 + c.v * rise * 0.75;
    for (let py = Math.max(0, top); py < Math.min(b.h, bottom); py++)
      for (let px = Math.max(0, l); px < Math.min(b.w, r); px++) {
        const [nx, ny] = [(px / d - c.x) / c.r, (py / d - c.y) / c.tall];
        const q = nx * nx + ny * ny;
        if (q > 1.5) continue;
        const ragged = noise((px / d) * leaf + seed, (py / d) * leaf * 1.3);
        if (q > 0.55 + ragged * 0.85) continue;
        if (airy && noise((px / d) * leaf * 0.7 + seed * 3, (py / d) * leaf * 0.8) < airy) continue;
        const t = 1.15 + (nx * sun + ny * rise) * 0.95 + whole + (ragged - 0.5) * 1.3;
        b.dot(px, py, step(tones, t, px, py));
      }
  }
}
interface Shape { poplar?: boolean; lean?: number; /** A big plane: thick pale trunk, limbs that show, and light coming through. */ plane?: boolean }
/** Which side of a tree at x the sun is on, and how far up it lights. */
const lightAt = (art: Pick<ParkArt, 'sun'>, W: number, x: number) => {
  const sun = clamp((art.sun.x * W - x) / 60, -0.85, 0.85);
  return { sun, rise: -Math.sqrt(1 - sun * sun * 0.7) };
};
export function tree({ b, art, W }: { b: Brush; art: Pick<ParkArt, 'sun'>; W: number }, x: number, base: number, h: number, w: number, tones: Rgb[], seed: number, { poplar = false, lean = 0, plane = false }: Shape = {}) {
  const light = lightAt(art, W, x);
  const bark = plane ? ['#22231F', '#33342D', '#47473C', '#66624F', '#8E8568'].map(rgb) : [0.05, 0.15, 0.3, 0.5, 0.75].map((t) => mix(mix(tones[0], [44, 32, 34], 0.75), mix(tones[3], [150, 112, 78], 0.6), t));
  const mid = base - h * (poplar ? 0.53 : 0.575);
  // How far a leaning tree has gone over by this height
  const over = (y: number) => lean * (base - y);
  b.limb(bark, x, base, w * (poplar ? 0.08 : plane ? 0.034 : 0.042), x + w * 0.02 + over(mid), mid, w * 0.024);
  if (plane) {
    // Limbs leave the trunk at different heights and fork on the way up
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 1 : -1;
      const [from, out] = [0.26 + i * 0.05, side * w * (0.36 - i * 0.03 + hash(i, seed + 8) * 0.06)];
      const [kx, ky] = [x + out * 0.55, base - h * (from + 0.17)];
      b.limb(bark, x, base - h * from, w * 0.026, kx, ky, w * 0.016);
      b.limb(bark, kx, ky, w * 0.016, x + out, base - h * (from + 0.36), w * 0.007);
      b.limb(bark, kx, ky, w * 0.013, x + out * 0.4, base - h * (from + 0.42), w * 0.006);
    }
  } else if (!poplar) for (const side of [-1, 1]) b.limb(bark, x, base - h * 0.27, w * 0.03, x + side * w * 0.24, base - h * 0.52, w * 0.012);
  const [rx, ry] = poplar ? [w * 0.5, h * 0.48] : [w * 0.5, h * 0.43];
  const count = poplar ? 46 : plane ? 64 : 30;
  const clumps = Array.from({ length: count }, (_, i) => {
    const a = hash(i, seed) * 6.283;
    const out = Math.sqrt(hash(i, seed + 1)) * 0.82;
    // Up a poplar the leaves are spread evenly, so the tip does not come apart
    const v = poplar ? ((i + hash(i, seed + 5)) / count) * 1.7 - 0.85 : Math.sin(a) * out;
    // Poplars taper to a point. Other trees are flatter underneath.
    const taper = poplar ? Math.min(1, 0.95 - v * -0.75) : v > 0.3 ? 0.82 : 1;
    const r = poplar ? w * (0.17 + hash(i, seed + 2) * 0.1) * Math.max(0.45, taper) : Math.min(rx, ry) * (0.3 + hash(i, seed + 2) * 0.24) * (plane ? 0.62 : 1);
    const y = mid + v * ry * (poplar ? 1 : v > 0 ? 0.75 : 1);
    return { x: x + over(y) + Math.cos(a) * out * rx * taper, y, r, tall: r * (poplar ? 2 : 0.88), v: v / 0.82, u: Math.cos(a) * out };
  }).sort((m, n) => m.y - n.y);
  foliage(b, clumps, tones, { ...light, seed, leaf: 1.1 + Math.min(1.6, h / 70), airy: plane ? 0.31 : 0 });
}
/** Trees turn from their own colours to the lit ones across the picture. */
const litAt = (art: ParkArt, across: number) => (art.litFrom === undefined ? 0 : clamp((across - art.litFrom) / 0.16, 0, 1));
const toLit = (art: ParkArt, tones: Rgb[], across: number) => {
  const t = litAt(art, across);
  return t ? tones.map((c, i) => mix(c, rgb(art.treesLit![Math.min(i, art.treesLit!.length - 1)]), t)) : tones;
};
/** A solid bank of trees with an uneven top. crowns: how wide each treetop is. */
function wood({ b, art, W, hor, k }: Scene, colors: string[], seed: number, height: number, crowns: number, fade: number, near = false) {
  const { d } = b;
  const sunX = art.sun.x * W;
  const tones = colors.map((c) => mix(rgb(c), hazeOf(art), fade));
  let own = tones;
  for (let x = 0; x < b.w; x++) {
    const lx = x / d;
    if (x % 8 === 0) own = toLit(art, tones, lx / W);
    let top = 0;
    for (let i = Math.floor(lx / crowns) - 2; i < lx / crowns + 3; i++) {
      const r = crowns * (1 + hash(i, seed + 11) * 0.8);
      const off = Math.abs(lx - (i + hash(i, seed + 21) * 0.8) * crowns) / r;
      if (off < 1) top = Math.max(top, (0.45 + hash(i, seed + 31) * 0.4) * height * k + Math.sqrt(1 - off * off) * Math.min(r * 0.55, height * 0.45) * k);
    }
    // Real woods have tall stretches and dips. Close ones are smoother inside.
    if (near) top *= 0.8 + noise(lx / 21 + seed * 9, 4) * 0.4;
    top += (noise(lx * 1.6, seed * 5) - 0.5) * 1.6;
    for (let y = Math.max(0, Math.round((hor + 2 - top) * d)); y < (hor + 2) * d; y++) {
      const down = (y / d - (hor + 2 - top)) / top;
      const puff = noise(lx / 3.4 + seed * 7, y / d / 2.6) - 0.5;
      b.dot(x, y, step(own, 2.7 - down * 2.6 + puff * (near ? 1.3 : 2.6) + Math.max(0, 1 - Math.abs(lx - sunX) / 70) * 0.9, x, y));
    }
  }
}
/** The hazy mass of trees in the distance. */
function farTrees(s: Scene) {
  wood(s, s.art.treesFar, 0, 15, 5, 0.42);
  wood(s, s.art.treesFar, 1, 9.5, 5, 0.2);
}
function treeline(s: Scene) {
  const { art, W, hor, k } = s;
  const tones = art.treesMid.map(rgb);
  // A continuous belt of smaller trees, open where the sun and the landmarks are
  const haze = hazeOf(art);
  const open = [[art.sun.x, art.sun.up > 20 ? 0 : 13], ...art.features.filter((f) => f.at !== undefined && f.type !== 'houses' && !f.size).map((f) => [f.at!, 11])];
  if (art.wood) {
    wood(s, art.treesMid, 2, art.belt, 7, 0.14, true);
    wood(s, art.treesMid, 3, art.belt * 0.7, 6, 0.02, true);
  } else for (const [every, height, fade] of [[8, 0.78, 0.38], [11, 1, 0.16]]) {
    const belt = tones.map((c) => mix(c, haze, fade));
    for (let x = -4, i = 0; x < W + 8; x += every * k, i++) {
      if (open.some(([at, room]) => Math.abs(at * W - x) < room * k)) continue;
      const h = art.belt * height * k * (0.75 + hash(i, every) * 0.5) * (art.diamond === 'clay' ? 0.45 + noise(i / 2.3, every) * 1.3 : 1);
      tree(s, x + hash(i, every + 1) * 4, hor + 2.6, h, h * 1.15, toLit(art, belt, x / W), i * 13 + every * 100);
    }
  }
  const wide = Math.max(1, W / 390);
  art.trees.forEach((g, i) => {
    if (!g.poplar) return tree(s, g.at * W, hor + 3.5, g.height * k, g.width * k * wide, g.colors ? g.colors.map(rgb) : toLit(art, tones, g.at), i * 31 + 900);
    // Poplars grow in clumps of ragged stems, each leaning its own way and thrown about by the wind
    const stems = g.stems ?? 3;
    const each = Array.from({ length: stems }, (_, j) => {
      const at = stems === 1 ? 0 : j / (stems - 1) - 0.5;
      const n = i * 31 + j * 7;
      return { x: g.at * W + (at + (hash(n, 1) - 0.5) * 0.22) * g.width * k * wide, h: g.height * k * (0.66 + hash(n, 2) * 0.34), lean: at * 0.16 + 0.05 + (hash(n, 3) - 0.5) * 0.12, n };
    });
    for (const t of each.sort((a, c) => c.h - a.h)) tree(s, t.x, hor + 3.5, t.h, t.h * (0.2 + hash(t.n, 4) * 0.08), tones, t.n + 900, { poplar: true, lean: t.lean });
  });
}

// Features

type Paint = (s: Scene, f: Feature) => void;
const hazy = (s: Scene, hex: string, t: number) => mix(rgb(hex), hazeOf(s.art), t);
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
    const far = f.size ? 0.28 : 0;
    const [stone, pale, dark, gold] = [hazy(s, '#6A5F70', 0.16 + far), hazy(s, '#CDB79C', 0.12 + far), hazy(s, '#40384F', 0.12 + far), hazy(s, '#F2C75C', far)];
    const east = f.at! > s.art.sun.x ? -1 : 1;
    q(-13, 12, 26, 12, stone);
    q(-13, 12, 26, 0.8, pale);
    // Inside the canopy, with the gilded figure
    q(-6.5, 27, 13, 15, dark);
    p(hazy(s, '#FFE08A', far), [[-1.6, 13], [1.6, 13], [1.2, 18], [0.6, 20.5], [-0.6, 20.5], [-1.2, 18]]);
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

  // Kept beyond the outfield, on their own pitches
  otherMatches: ['front', (s, f) => {
    [[-132, 285], [-108, 315], [-84, 290], [-60, 330], [98, 300], [122, 275], [150, 320], [176, 296], [48, 345], [-36, 350]].forEach(([x, y], i) => {
      const own = f.side ? Math.abs(x) * (f.side === 'left' ? -1.7 : 1.7) : x;
      person(s, own, y, (['stand', 'run0', 'crouch', 'run3'] as const)[i % 4], i % 2 ? '#F0DFC0' : '#D96A3A', `other-${i}`);
      if (f.side && i % 3 === 0) {
        const p = s.at(own + 9, y - 3);
        s.b.limb(ramp(shirt(i + 3)), p.x - 0.9 * p.scale, p.y - 0.7 * p.scale, 0.8 * p.scale, p.x + 0.9 * p.scale, p.y - 0.7 * p.scale, 0.7 * p.scale);
      }
    });
  }],
  shadeTree: ['front', (s, f) => {
    const p = s.at(f.x!, f.y!);
    const h = f.height! * p.scale;
    castShadow(s, p.x, p.y, h);
    const tones = s.art.treesMid.map(rgb);
    tree(s, p.x, p.y + 1, h, h * 1.05, toLit(s.art, tones, p.x / s.W), Math.abs(f.x!) * 11);
  }],
  // Big old plane trees standing close behind the outfield. They run together into one ragged wall, over shrubs.
  // at: where the trees are lower, so a landmark behind them shows.
  planes: ['front', (s, f) => {
    const { W } = s;
    const tones = f.colors!.map(rgb);
    const deep = tones.map((c) => mix(c, tones[0], 0.45));
    const row = Array.from({ length: 13 }, (_, i) => ({ x: -160 + i * 42 + (hash(i, 3) - 0.5) * 20, y: 352 - i * 6.5 + (hash(i, 4) - 0.5) * 22, tall: 60 + i * 2.2 + hash(i, 5) * 20, i }));
    const on = (x: number, y: number, tall: number) => { const p = s.at(x, y); return { ...p, h: tall * p.scale }; };
    for (let i = 0; i < 34; i++) {
      const p = on(-172 + i * 17, 392 - i * 2.4, 17 + hash(i, 14) * 13);
      if (p.x - p.h < W) tree(s, p.x, p.y + 1.5, p.h, p.h * 1.7, deep, i * 5 + 61);
    }
    for (const { x, y, tall, i } of row.sort((m, n) => n.y - m.y)) {
      const low = f.at !== undefined && Math.abs(s.at(x, y).x - f.at * W) < 30;
      const p = on(x, y, low ? tall * 0.5 : tall);
      if (p.x - p.h > W) continue;
      castShadow(s, p.x, p.y, p.h * 0.7);
      const tint = hash(i, 9);
      tree(s, p.x, p.y + 1, p.h, p.h * (1.05 + hash(i, 10) * 0.35), tones.map((c) => mix(c, tint > 0.5 ? tones[4] : tones[1], Math.abs(tint - 0.5) * 0.45)), i * 7 + 3, { plane: true });
    }
  }],
  bench: ['front', (s, f) => {
    const { b } = s;
    const p = s.at(f.x!, f.y!);
    const k = p.scale;
    const wood = rgb('#5A4632');
    for (const dx of [-3, 2.6]) b.rect(rgb('#2B2A2C'), p.x + dx * k, p.y - 1.6 * k, 0.4 * k, 1.6 * k);
    b.rect(wood, p.x - 3.4 * k, p.y - 3.2 * k, 6.8 * k, 0.7 * k);
    b.rect(wood, p.x - 3.4 * k, p.y - 1.8 * k, 6.8 * k, 0.6 * k);
    person(s, f.x! + 0.8, f.y! - 0.5, 'sit', shirt(4), 'bench');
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
  bikes: ['front', (s) => {
    for (const [x, y, color] of [[-20.5, 13, '#2F8F86'], [-25, 15.5, '#C5574A']] as const) bike(s, x, y, color);
  }],
  // Plane branches hanging into the top corners. Thin, so the score stays easy to read over them.
  overhang: ['frame', (s, f) => {
    const { b, W, H, art } = s;
    const tones = f.colors!.map(rgb);
    const bark = ['#221E1B', '#2C2722', '#443A30', '#5E5040', '#8A765A'].map(rgb);
    for (const side of [0, 1]) {
      if (f.side === (side ? 'left' : 'right')) continue;
      const x = (v: number) => (side ? W - v : v);
      const reach = W * 0.27;
      for (const [n, [y0, dip]] of ([[-3, 13], [6, 24]] as const).entries()) {
        const long = reach * (n ? 0.5 : 1);
        const spot = (t: number): [number, number] => [x(-4 + t * long), y0 + Math.sin(t * 1.9) * dip * (H / 180)];
        for (let t = 0; t < 1; t += 0.1) b.limb(bark, ...spot(t), 1.5 * (1 - t) + 0.35, ...spot(t + 0.1), 1.5 * (0.9 - t) + 0.35);
        const clumps = Array.from({ length: n ? 16 : 30 }, (_, i) => {
          const t = (i + 0.5) / (n ? 16 : 30);
          const [cx, cy] = spot(t);
          const r = 2.2 + hash(i, n + 60) * 2.2;
          return { x: cx + (hash(i, n + 61) - 0.5) * 7, y: cy + (hash(i, n + 62) - 0.2) * 13, r, tall: r * 0.85, u: (hash(i, 63) - 0.5) * 1.4, v: (hash(i, 64) - 0.5) * 1.4 };
        });
        foliage(b, clumps, tones, { ...lightAt(art, W, x(long / 2)), seed: 300 + side * 40 + n * 9, leaf: 1.15, airy: 0.33 });
      }
    }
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

/** A long soft shadow, thrown away from the sun. */
function castShadow({ b, art, W }: Scene, x: number, y: number, h: number) {
  const away = Math.sign(x - art.sun.x * W);
  b.shape(rgb(art.grass[0]), [[x - away * h * 0.35, y + 0.6], [x + away * h * 0.6, y - 0.2], [x + away * h * 1.5, y + 1.6], [x + away * h * 0.4, y + 2.6]], undefined, 0.6);
}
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

/** The team's things, well outside the foul line, and any mascot watching from the cool box. */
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
  if (s.mascot === 'arty') drawArty(b, x, y - 1.7 * k, k * 0.95);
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
      if (art.sun.flare) {
        // Dazzle, with faint spokes. It stays round the sun so the ball never disappears for long.
        const near = Math.max(0, 1 - Math.hypot(x - sx, y - sy) / (W * d * 0.4));
        // One long streak across it, as a lens gives
        const [ax, ay] = [(x - sx) * 0.22 + (y - sy) * 0.975, (x - sx) * 0.975 - (y - sy) * 0.22];
        const streak = Math.max(0, 1 - Math.abs(ax) / (hor * d * 0.95)) * Math.max(0, 1 - Math.abs(ay) / (2.2 * d)) * 0.7;
        const add = streak * art.sun.flare + near ** 2.6 * art.sun.flare * (1 + 0.3 * Math.cos(Math.atan2(y - sy, x - sx) * 9));
        data[i] += add * 96;
        data[i + 1] += add * 74;
        data[i + 2] += add * 34;
      }
    }
}
