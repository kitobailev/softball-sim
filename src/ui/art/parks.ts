import squad from '../../../data/basemakers.json';
import venues from '../../../data/venues.json';
import { matchTuning, type Ground } from '../../sim/config';
import { BATTING, project, stage, type Camera } from '../view';
import { bayer, Brush, clamp, hash, mix, noise, ramp, rgb, step, type Rgb } from './paint';
import { drawArty, drawPerson, lookOf, POSES } from './people';

/** One thing in a park. Which park has what is listed in data/venues.json. */
interface Feature { type: string; at?: number; x?: number; y?: number; height?: number; color?: string; colors?: string[]; side?: string }
export interface ParkArt {
  sky: string[];
  sun: { x: number; up: number };
  grass: string[];
  dirt: string[];
  treesFar: string[];
  treesMid: string[];
  treesNear: string[];
  treeShape: string;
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
interface Scene { b: Brush; art: ParkArt; cam: Camera; W: number; H: number; hor: number; at(x: number, y: number, z?: number): { x: number; y: number; scale: number } }

/** Paints a whole park. density is art pixels to one game pixel. */
export function paintPark(cam: Camera, density: number, venueId: string, ground: Ground): Brush {
  const { width: W, height: H } = stage;
  const b = new Brush(W, H, density);
  const plain = { ...cam, horizon: cam.horizon, zoom: 1, panX: 0, panY: 0 };
  const s: Scene = { b, art: parkArt(venueId), cam: plain, W, H, hor: cam.horizon, at: (x, y, z = 0) => project(x, y, z, plain) };
  sky(s);
  land(s, ground.bare);
  const draw = (when: 'back' | 'front') => {
    for (const f of s.art.features) {
      const [layer, paint] = FEATURES[f.type];
      if (layer === when) paint(s, f);
    }
  };
  draw('back');
  treeline(s);
  draw('front');
  bases(s);
  sideline(s);
  if (cam === BATTING) for (const f of s.art.features) if (FEATURES[f.type][0] === 'frame') FEATURES[f.type][1](s, f);
  sunlight(s);
  return b;
}

function sky({ b, art, W, hor }: Scene) {
  const tones = art.sky.map(rgb);
  const { d } = b;
  const [sx, sy] = [art.sun.x * W, hor - art.sun.up];
  const rows = Math.round((hor + 1) * d);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < b.w; x++) {
      const [lx, ly] = [x / d, y / d];
      const far = Math.hypot((lx - sx) / 1.7, ly - sy);
      let t = (ly / hor) * (tones.length - 2.4) + Math.max(0, 1 - far / 75) * 2.4;
      const cloud = noise(lx / 23 + 3, ly / 4.5) * 0.65 + noise(lx / 8.5, ly / 2.2 + 8) * 0.35;
      if (cloud > 0.56) t += (cloud - 0.56) * 9;
      b.dot(x, y, far < 4.5 ? [255, 250, 220] : step(tones, t, x, y));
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
  for (let y = Math.round(hor * d); y < b.h; y++) {
    const s = Math.max(0.02, ((y + 0.5) / d - hor) / cam.height);
    const gy = cam.focal / s - cam.back;
    const far = clamp(gy / 260, 0, 1);
    for (let x = 0; x < b.w; x++) {
      const lx = (x + 0.5) / d;
      const gx = (lx - W / 2) / s;
      const speck = hash(x, y) - 0.5;
      let t = 2.3 + (noise(gx / 9, gy / 9) - 0.5) * 1.8 + (noise(gx / 2.1, gy / 3) - 0.5) * 1.3 + far * 1.9;
      if (gy < 90) t += speck * 1.1;
      // Blades catching the light, close to the camera
      if (s * d > 7 && hash(x, Math.floor(y / 3) + 99) > 0.93) t += hash(x, y >> 2) > 0.5 ? 1.2 : -1.3;
      t += Math.max(0, 1 - Math.abs(lx - sunX) / (W * 0.4)) * 0.9 * (0.4 + far);
      // Long tree shadows across the outfield
      if (gy > 95 && noise(gx / 26 + gy / 40 + 5, gy / 90) > 0.55) t -= 1.6;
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
      if (worn > 0.28 + bayer(x, y) * 0.16) c = step(dirt, 1.4 + (noise(gx * 1.3, gy * 1.3) - 0.5) * (clay ? 1.5 : 2.4) + far * 1.4 + speck * 0.7, x, y);

      const line = Math.abs(Math.abs(gx) - gy);
      if (gy > 2.5 && gy < 235 && line < Math.max(0.17, 0.28 / s) && (clay || noise(gx, gy) > 0.2)) c = CHALK;
      b.dot(x, y, c);
    }
  }
}

function tree({ b }: Scene, x: number, base: number, h: number, w: number, tones: Rgb[], seed: number, poplar = false) {
  const { d } = b;
  const crown = poplar ? 0.5 : 0.66;
  const tall = poplar ? 0.46 : 0.33;
  b.rect(tones[0], x - w * 0.05, base - h * 0.5, w * 0.1, h * 0.5);
  b.rect(tones[2], x + w * 0.02, base - h * 0.45, w * 0.03, h * 0.45);
  const r = 0.8 + h * 0.055 * (poplar ? 0.7 : 1);
  const clumps = Math.round(clamp(w * 2.2 * (poplar ? 2 : 1), 12, 260));
  for (let i = 0; i < clumps; i++) {
    const a = hash(i, seed) * 6.28;
    const far = Math.sqrt(hash(i, seed + 1));
    const cx = x + Math.cos(a) * far * w * 0.46;
    const cy = base - h * crown + Math.sin(a) * far * h * tall;
    const lit = (cx - x) / w - (cy - (base - h * crown)) / h + (hash(i, seed + 2) - 0.5) * 0.4;
    const tone = tones[lit > 0.34 ? 3 : lit > 0.05 ? 2 : lit > -0.25 ? 1 : 0];
    for (let q = 0; q < 9; q++) {
      const turn = hash(q, i + seed) * 6.28;
      const out = hash(q + 9, i + seed) * r;
      const size = Math.max(1 / d, r * 0.45);
      b.rect(tone, cx + Math.cos(turn) * out, cy + Math.sin(turn) * out * 0.7, size, size * 0.7);
    }
  }
}
function treeline(s: Scene) {
  const { art, W, hor } = s;
  const poplar = art.treeShape === 'poplar';
  const [farTones, midTones] = [art.treesFar.map(rgb), art.treesMid.map(rgb)];
  for (let x = -5; x < W + 10; x += 6.5) tree(s, x, hor + 1.5, 11 + hash(x * 2, 1) * 6, 13, farTones, x * 7 + 50);
  // Gaps leave the skyline and the sun showing
  const gaps = [art.sun.x * W, ...art.features.filter((f) => f.at).map((f) => f.at! * W)];
  const gap = poplar ? 21 : 15;
  for (let x = -4; x < W + 15; x += gap) {
    if (gaps.some((g) => Math.abs(x + 3 - g) < 14)) continue;
    const h = hash(x, 2) * 12;
    tree(s, x + hash(x, 3) * 6, hor + 3.5, poplar ? 27 + h : 20 + h, poplar ? 7 : 21, midTones, x * 3 + 900, poplar);
  }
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

const FEATURES: Record<string, ['back' | 'front' | 'frame', Paint]> = {
  tower: ['back', (s, f) => {
    const x = f.at! * s.W;
    for (const [dx, w, h, haze] of [[0, 14, 38, 0.32], [16.5, 8.5, 24, 0.45]]) {
      s.b.rect(hazy(s, '#7D7F98', haze), x + dx, s.hor - h, w, h);
      s.b.rect(hazy(s, '#FFFFFF', haze), x + dx + w - 1, s.hor - h, 1, h);
      for (let y = s.hor - h + 2; y < s.hor - 6; y += 2.5)
        for (let i = x + dx + 1.5; i < x + dx + w - 2; i += 2) s.b.rect(hash(i * 9, y * 9) > 0.72 ? rgb('#FFE39A') : hazy(s, '#59607C', haze), i, y, 1, 1.5);
    }
  }],
  memorial: ['back', (s, f) => {
    const m = f.at! * s.W;
    const { b, hor } = s;
    const [stone, pale, dark, gold] = [hazy(s, '#6D6678', 0.25), hazy(s, '#B9A99A', 0.2), hazy(s, '#3F3A55', 0.2), rgb('#E9BD55')];
    b.rect(stone, m - 7.5, hor - 17, 15, 17);
    b.rect(pale, m + 3, hor - 17, 4.5, 17);
    b.rect(dark, m - 3, hor - 14, 6, 11);
    b.rect(gold, m - 1, hor - 11, 2, 6);
    for (let i = 0; i < 16; i++) b.rect(i % 3 ? stone : gold, m - 7.5 + i / 2, hor - 17 - i * 0.7, 15 - i, 1);
    b.rect(stone, m - 3, hor - 33, 6, 7);
    b.rect(pale, m + 1, hor - 33, 2, 7);
    b.shape(stone, [[m - 2.2, hor - 33], [m + 2.2, hor - 33], [m, hor - 44.5]]);
    b.rect(gold, m - 0.5, hor - 48, 1, 4.5);
    b.rect(gold, m - 1.5, hor - 47, 3, 1);
    for (const k of [-7, 6]) {
      b.rect(stone, m + k, hor - 24, 1.5, 7.5);
      b.rect(gold, m + k + 0.5, hor - 26, 0.5, 2);
    }
  }],
  houses: ['back', (s) => {
    const { b, W, hor } = s;
    for (let x = -6, n = 0; x < W + 10; x += 23, n++) {
      const brick = hazy(s, ['#9A4F3C', '#8A4536', '#A65B43'][n % 3], 0.18);
      const roof = hazy(s, '#4C4658', 0.15);
      const top = hor - 15 - (n % 2) * 2;
      b.rect(roof, x, top - 5, 22, 6);
      b.rect(brick, x, top, 22, 16);
      // The gable
      b.shape(roof, [[x + 2, top + 1], [x + 7.5, top - 9], [x + 13, top + 1]]);
      b.shape(brick, [[x + 3.2, top + 1], [x + 7.5, top - 7], [x + 11.8, top + 1]]);
      b.rect(hazy(s, '#7A4034', 0.2), x + 17, top - 9, 2.5, 5);
      for (const [wx, wy] of [[6.5, -2], [4, 4], [9, 4], [15.5, 4], [4, 9.5], [9, 9.5]]) {
        b.rect(hazy(s, '#EFE8D8', 0.1), x + wx - 0.5, top + wy - 0.5, 3, 4);
        b.rect(hash(n, wx * 3 + wy) > 0.5 ? rgb('#FFE09A') : hazy(s, '#4B5470', 0.1), x + wx, top + wy, 2, 3);
      }
    }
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
  crowd: ['front', (s) => {
    for (let i = 0; i < 64; i++) person(s, -105 + i * 3.4, 246 + (i % 3) * 3, i % 7 === 0 ? 'cheer' : 'sit', shirt(i), `crowd-${i}`);
    outside(24, 104, 5, 20, (x, y, n) => {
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
