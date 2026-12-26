import type mapData from '../../../data/map.json';
import { Brush, clamp, hash, mix, noise, ramp, rgb, step, type Rgb } from './paint';
import type { OnMap } from '../../sim/outings';
import type { Size } from './shopfront';

export type MapArt = typeof mapData;
/** Somewhere we go, and how it is drawn. A park has a size: half as wide and half as deep as it is. */
export type Stop = OnMap;
type Point = readonly [number, number];

/** A place on the map, in game pixels on this phone. */
export const spotOn = ({ width: W, height: H }: Size, x: number, y: number): Point => [(x * W) / 320, (y * H) / 180];

/** London from above, squashed to fit. summer runs from 0 in spring to 1 when the grass has had enough. */
export function london(b: Brush, size: Size, { colours: c, river, canal, landmarks }: MapArt, stops: Stop[], summer: number) {
  const { d } = b;
  const { width: W, height: H } = size;
  const at = (x: number, y: number) => spotOn(size, x, y);
  const [land, street, water, shine, ink, stone, gold] = [c.land, c.street, c.water, c.shine, c.ink, c.stone, c.gold].map(rgb);
  const parks = stops.filter((s) => s.kind === 'park').map((s) => ({ at: at(s.x, s.y), r: [((s.size?.[0] ?? 24) * W) / 320, ((s.size?.[1] ?? 12) * H) / 180] }));
  /** How far inside a park somewhere is: 1 in the middle, 0 at the railings. */
  const grass = (x: number, y: number) => Math.max(...parks.map((p) => 1 - (Math.abs((x - p.at[0]) / p.r[0]) ** 3 + Math.abs((y - p.at[1]) / p.r[1]) ** 3) ** (1 / 3) - (noise(x / 5, y / 5) - 0.5) * 0.16));
  /** Nothing in this row is near a park, or this column. */
  const near = (x: number, y: number) => parks.some((p) => Math.abs(x - p.at[0]) < p.r[0] * 1.15 && Math.abs(y - p.at[1]) < p.r[1] * 1.15);
  const line = (pts: number[][]) => pts.map(([x, y]) => at(x, y));
  const [thames, cut] = [line(river), line(canal)];
  const from = (pts: Point[], x: number, y: number) => Math.min(...pts.slice(1).map(([bx, by], i) => {
    const [ax, ay] = pts[i];
    const t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1);
    return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t);
  }));

  // Streets, leaning a little, with blocks of different sizes between them
  const [bank, bend] = [Math.min(...thames.map((p) => p[1])) - 9, Math.max(...cut.map((p) => p[1])) + 3];
  const turf = ramp(c.park).map((g, i) => mix(g, ramp(c.dry)[i], summer * 0.8));
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const [px, py] = [x / d, y / d];
    const wet = py < bank ? 99 : from(thames, px, py) - (noise(px / 9, py / 9) - 0.5) * 2;
    if (wet < 6.4) {
      b.dot(x, y, wet > 5.6 ? mix(water, ink, 0.35) : noise(px / 7, py / 1.3) > 0.72 ? shine : step([mix(water, ink, 0.18), water, mix(water, shine, 0.4)], 0.6 + noise(px / 16, py / 5) * 1.3, x, y));
      continue;
    }
    if (py < bend && from(cut, px, py) < 1.1) { b.dot(x, y, mix(water, shine, 0.2)); continue; }
    const g = near(px, py) ? grass(px, py) : 0;
    if (g > 0) {
      const worn = clamp(summer * 1.3 - 0.35, 0, 1) * clamp((g - 0.45) * 3, 0, 1) * noise(px / 6, py / 4);
      b.dot(x, y, g < 0.035 ? turf[0] : mix(step(turf, 1.7 + (noise(px / 6, py / 4) - 0.5) * 1.6, x, y), rgb(c.dry), worn));
      continue;
    }
    const [u, v] = [px + py * 0.22 + noise(py / 40, 3) * 14, py - px * 0.07 + noise(px / 50, 9) * 12];
    const road = Math.min(((u % 34) + 34) % 34, ((v % 23) + 23) % 23);
    const lane = Math.min(((u % 11.4) + 11.4) % 11.4, ((v % 7.7) + 7.7) % 7.7);
    b.dot(x, y, road < 1.3 ? street : lane < 0.6 ? mix(land, street, 0.65) : step([mix(land, ink, 0.14), land, mix(land, street, 0.4)], 0.7 + noise(px / 13, py / 11) * 1.2, x, y));
  }

  const clear = [...stops.map((s) => at(s.x, s.y)), ...landmarks.map((l) => at(l.x, l.y))];
  const dry = (x: number, y: number) => from(thames, x, y) > 10 && from(cut, x, y) > 4 && grass(x, y) < -0.12;
  // Rows of houses, wherever there is nothing better
  for (let gy = 5; gy < H; gy += 9) for (let gx = 4; gx < W; gx += 12.5) {
    const [x, y] = [gx + (hash(gx, gy) - 0.5) * 6, gy + (hash(gy, gx) - 0.5) * 3];
    if (hash(gx + 5, gy + 2) < 0.42 || !dry(x, y) || clear.some(([cx, cy]) => Math.abs(x - cx) < 23 && y > cy - 27 && y < cy + 13)) continue;
    const roof = ramp(c.roofs[Math.floor(hash(gx, gy + 40) * c.roofs.length)]);
    const many = 1 + Math.floor(hash(gx + 9, gy) * 3);
    b.rect(ink, x - 0.4, y + 2.2, many * 3.4 + 1.2, 0.8, 0.3);
    for (let i = 0; i < many; i++) {
      const l = x + i * 3.4;
      b.rect(rgb(c.walls), l, y - 0.6, 3.3, 2.9);
      b.shape(roof[2 + (i % 2)], [[l - 0.3, y - 0.5], [l + 1.6, y - 2.6], [l + 3.6, y - 0.5]]);
      b.rect(ink, l + 1.1, y + 0.6, 0.9, 1.7, 0.6);
    }
  }
  const tree = (x: number, y: number, s: number) => {
    b.rect(ink, x - s, y, s * 2.2, 0.7, 0.28);
    b.limb(ramp(c.tree), x, y - s, s, x, y - s * 1.35, s * 0.85);
  };
  // Trees round the edges of the parks, leaving the middle to play on
  const wood: Point[] = [];
  for (let i = 0; i < 900; i++) {
    const [x, y] = [hash(i, 71) * W, hash(i, 72) * H];
    const g = grass(x, y);
    if (g > 0.05 && g < 0.3 && wood.every(([p, q]) => Math.hypot(p - x, (q - y) * 1.6) > 3.6)) wood.push([x, y]);
  }
  wood.sort((p, q) => p[1] - q[1]).forEach(([x, y], i) => tree(x, y, 1.6 + hash(i, 4) * 0.8));

  const box = (k: Rgb, x: number, y: number, w: number, h: number, a = 1) => b.rect(k, x, y, w, h, a);
  const slate = ramp(c.slate);
  const draw: Record<string, (x: number, y: number) => void> = {
    // A grassy hill with a path up it
    hill: (x, y) => {
      b.shape(turf[1], [[x - 17, y + 3], [x - 9, y - 4], [x, y - 7], [x + 8, y - 4], [x + 17, y + 3]]);
      b.shape(turf[2], [[x - 12, y + 3], [x - 4, y - 5], [x + 1, y - 7], [x + 9, y - 3], [x + 17, y + 3]]);
      for (const [p, q, r, s] of [[2, 3, -2, 0], [-2, 0, 2, -3], [2, -3, 0, -7]]) b.line(street, x + p, y + q, x + r, y + s, 0.7);
      tree(x - 9, y + 2, 2); tree(x + 11, y + 2, 1.8); tree(x + 6, y - 1, 1.6);
    },
    // A thin tower with a stack of round floors near the top
    discs: (x, y) => {
      box(ink, x - 3, y, 8, 1, 0.3);
      b.shape(ramp(c.glass), [[x - 1.7, y - 21], [x + 1.7, y - 21], [x + 2, y], [x - 2, y]]);
      for (let i = 0; i < 5; i++) { box(slate[1], x - 3.2, y - 22 + i * 1.9, 6.4, 1.2); box(slate[3], x + 0.6, y - 22 + i * 1.9, 2, 1.2); }
      box(slate[1], x - 1.4, y - 26, 2.8, 4);
      b.line(ink, x, y - 31, x, y - 26, 0.5);
    },
    // A clock on a tall tower, and the long roof beside it
    clock: (x, y) => {
      const brown = ramp('#B9935A');
      box(ink, x - 18, y, 22, 1, 0.3);
      b.shape(brown, [[x - 18, y - 6], [x - 2, y - 6], [x - 2, y], [x - 18, y]]);
      for (let i = 0; i < 7; i++) { box(brown[0], x - 17 + i * 2.2, y - 4.6, 0.8, 3.2); box(brown[3], x - 17.4 + i * 2.2, y - 7.4, 0.6, 1.6); }
      b.shape(brown, [[x - 2, y - 18], [x + 2.4, y - 18], [x + 2.4, y], [x - 2, y]]);
      b.limb([stone, stone, stone, stone, stone], x + 0.2, y - 15.4, 1.7, x + 0.2, y - 15.4, 1.7);
      b.line(ink, x + 0.2, y - 15.4, x + 0.2, y - 16.6, 0.4); b.line(ink, x + 0.2, y - 15.4, x + 1, y - 15, 0.4);
      b.shape(slate, [[x - 2.4, y - 18], [x + 0.2, y - 25], [x + 2.8, y - 18]]);
      box(gold, x - 0.1, y - 26, 0.6, 1.4);
    },
    // A big wheel on the far bank
    wheel: (x, y) => {
      const cy = y - 11;
      b.line(stone, x, cy, x - 4.5, y, 0.9); b.line(stone, x, cy, x + 4.5, y, 0.9);
      for (let i = 0; i < 20; i++) {
        const [p, q] = [(i / 20) * Math.PI * 2, ((i + 1) / 20) * Math.PI * 2];
        b.line(rgb('#F3F1EA'), x + Math.cos(p) * 9.6, cy + Math.sin(p) * 9.6, x + Math.cos(q) * 9.6, cy + Math.sin(q) * 9.6, 0.8);
        if (i % 2) b.line(stone, x, cy, x + Math.cos(p) * 9.6, cy + Math.sin(p) * 9.6, 0.4, 0.55);
        else box(slate[2], x + Math.cos(p) * 10.6 - 0.7, cy + Math.sin(p) * 10.6 - 0.7, 1.5, 1.5);
      }
    },
    // A great dome with a small gold cross
    dome: (x, y) => {
      const s = ramp(c.stone);
      box(ink, x - 12, y, 25, 1, 0.3);
      b.shape(s, [[x - 11, y - 6], [x + 11, y - 6], [x + 11, y], [x - 11, y]]);
      for (let i = 0; i < 8; i++) box(s[0], x - 10 + i * 2.7, y - 4.8, 0.9, 3.6);
      for (const e of [-9, 9]) { box(s[2], x + e - 1.4, y - 12, 2.8, 6.4); b.shape(slate, [[x + e - 1.6, y - 12], [x + e, y - 15], [x + e + 1.6, y - 12]]); }
      box(s[1], x - 5, y - 10.6, 10, 4.8);
      for (let i = 0; i < 5; i++) box(s[3], x - 4.4 + i * 2, y - 10, 0.8, 4);
      b.shape(slate, [[x - 5.6, y - 10.4], [x - 5, y - 14], [x - 2.8, y - 17], [x, y - 18.2], [x + 2.8, y - 17], [x + 5, y - 14], [x + 5.6, y - 10.4]]);
      box(s[3], x - 0.9, y - 20.6, 1.8, 2.6);
      box(gold, x - 0.2, y - 23, 0.6, 2.6); box(gold, x - 0.9, y - 22.2, 2, 0.5);
    },
    // Two towers and a road that lifts
    bridge: (x, y) => {
      const s = ramp('#C9BC9C');
      const blue = rgb('#5D93B5');
      for (const e of [-1, 1]) { b.line(blue, x + e * 8, y - 13, x + e * 20, y - 3, 0.9); for (let i = 1; i < 5; i++) b.line(blue, x + e * (8 + i * 2.4), y - 13 + i * 2, x + e * (8 + i * 2.4), y - 3, 0.4); }
      box(slate[1], x - 20, y - 3.4, 40, 1.5);
      box(blue, x - 7, y - 14, 14, 1); box(stone, x - 7, y - 13, 14, 0.6);
      for (const e of [-7.5, 7.5]) {
        b.shape(s, [[x + e - 2.4, y - 16], [x + e + 2.4, y - 16], [x + e + 2.8, y + 1], [x + e - 2.8, y + 1]]);
        b.shape(slate, [[x + e - 2.6, y - 16], [x + e, y - 21.6], [x + e + 2.6, y - 16]]);
        box(ink, x + e - 0.9, y - 13.6, 1.8, 3, 0.55); box(ink, x + e - 1.1, y - 7, 2.2, 3.4, 0.55);
      }
    },
    // Where we start: a long white front, striped columns and two black cats
    office: (x, y) => {
      const s = ramp('#EDE6D6');
      box(ink, x - 15, y, 31, 1.2, 0.35);
      b.shape(s, [[x - 14, y - 15], [x + 14, y - 15], [x + 14, y], [x - 14, y]]);
      box(s[3], x - 15, y - 17, 30, 2.2);
      for (let i = 0; i < 15; i++) box(rgb(['#B8433F', '#4A66B8', '#4C8A4E', '#E0AE3C'][i % 4]), x - 14.6 + i * 2, y - 14.8, 1.4, 1);
      for (let i = 0; i < 9; i++) if (i !== 4) { box(slate[0], x - 12.6 + i * 3, y - 12, 1.6, 10); box(rgb('#FFD98A'), x - 12.6 + i * 3, y - 9 + (i % 3) * 2, 1.6, 1.3); }
      box(gold, x - 1.7, y - 6.4, 3.4, 6.4); box(ink, x - 0.2, y - 6, 0.5, 6);
      for (const e of [-4.4, 4.4]) {
        b.limb(ramp('#26242F'), x + e, y - 1.6, 1.4, x + e, y - 4.4, 1);
        b.limb(ramp('#26242F'), x + e, y - 6, 1.1, x + e, y - 6.2, 1.1);
        box(ink, x + e - 1.1, y - 8, 0.7, 1.4); box(ink, x + e + 0.5, y - 8, 0.7, 1.4);
      }
    },
  };
  const pub = (x: number, y: number, colour: string) => {
    const [front, brick] = [ramp(colour), ramp('#B98C62')];
    box(ink, x - 8, y, 17, 1.2, 0.35);
    b.shape(brick, [[x - 7, y - 14], [x + 7, y - 14], [x + 7, y - 7], [x - 7, y - 7]]);
    box(slate[1], x - 8, y - 15.4, 16, 1.8);
    for (const e of [-4, 0, 4]) { box(rgb(c.walls), x + e - 1.2, y - 12.4, 2.4, 3.8); box(slate[1], x + e - 0.7, y - 12, 1.4, 3); }
    box(front[2], x - 7.6, y - 7.4, 15.2, 7.4);
    box(front[0], x - 7.6, y - 7.4, 15.2, 1.6); box(gold, x - 5, y - 6.9, 10, 0.6);
    for (const e of [-6, 2.4]) box(rgb('#FFD98A'), x + e, y - 5, 3.6, 3);
    box(front[0], x - 1.4, y - 5, 2.8, 5);
    b.line(ink, x + 7, y - 11.6, x + 11, y - 11.6, 0.5);
    box(front[1], x + 8.4, y - 11, 3.4, 4.2); box(gold, x + 9.3, y - 9.8, 1.6, 1.6);
  };
  /** Four bases on the grass, which is all a park needs. */
  const diamond = (x: number, y: number) => {
    b.shape(mix(rgb('#C98F58'), turf[2], 0.25), [[x, y - 7], [x + 11, y], [x, y + 7], [x - 11, y]]);
    b.shape(turf[3], [[x, y - 4.6], [x + 7.2, y], [x, y + 4.6], [x - 7.2, y]]);
    for (const [i, j] of [[0, -7], [11, 0], [0, 7], [-11, 0]]) box(rgb('#FBF7EC'), x + i - 1.1, y + j - 0.9, 2.2, 1.8);
  };
  const all = [...landmarks.map((l) => ({ at: at(l.x, l.y), draw: draw[l.id] })), ...stops.map((s) => ({ at: at(s.x, s.y), draw: s.kind === 'park' ? diamond : s.kind === 'pub' ? (x: number, y: number) => pub(x, y, s.colour ?? '#2C4A78') : draw.office }))];
  for (const thing of all.sort((p, q) => p.at[1] - q.at[1])) thing.draw(...thing.at);
}
