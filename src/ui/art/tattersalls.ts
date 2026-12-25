import { Brush, clamp, hash, mix, noise, ramp, rgb, step, type Rgb } from './paint';
import { drawArty } from './people';
import { shopfront, TALL, WIDE, type Size, type Write } from './shopfront';

/** Colours and words for the tavern, from data/venues.json. */
export interface TavernArt {
  front: string; shade: string; letters: string; tiles: string; beam: string; plinth: string; lamp: string; brass: string; leaves: string; basket: string;
  stone: string; paving: string; kerb: string; road: string; concrete: string; brick: string; horse: string;
  signs: { name: string; door: string; hanging: string[] };
}
type Point = [number, number];
const WHITE = rgb('#F6F2E8');
const NIGHT = rgb('#12151E');

/** The Tattersalls Tavern from across the road: a teal front under terracotta tiles, on the corner of a covered way. */
export function tattersalls(b: Brush, { width: W, height: H }: Size, a: TavernArt, write: Write, mascot: boolean) {
  const { d } = b;
  const up = H - TALL;
  const [front, shade, cream, beam, plinth, lamp, brass, stone] = [a.front, a.shade, a.letters, a.beam, a.plinth, a.lamp, a.brass, a.stone].map(rgb);
  const { X, Y, box, wood, panel, light } = shopfront(b, { width: W, height: H }, front, shade);
  const deep = mix(shade, NIGHT, 0.5);
  const [HEAD, FOOT] = [32, 146];

  /** Every pixel between two uprights whose top and bottom may slope. u runs 0 to 1 across. */
  const slope = (x0: number, x1: number, top: Point, foot: Point, paint: (u: number, v: number, x: number, y: number) => Rgb) => {
    const [l, r] = [Math.round(X(x0) * d), Math.round(X(x1) * d)];
    for (let x = Math.max(0, l); x < Math.min(b.w, r); x++) {
      const u = (x + 0.5 - l) / (r - l);
      const [t, f] = [Y(top[0] + (top[1] - top[0]) * u), Y(foot[0] + (foot[1] - foot[0]) * u)];
      for (let y = Math.max(0, Math.round(t * d)); y < Math.min(b.h, Math.round(f * d)); y++) b.dot(x, y, paint(u, (y / d - t) / (f - t), x, y));
    }
  };

  // Shadow under everything, for the slanting edges round the corner
  b.rect(ramp(a.paving)[0], 0, 0, W, H);

  // Big square tiles above, turning the corner into the wall on the left
  const tiles = ramp(a.tiles);
  const tile = (px: number, py: number, wide: number, dim: number, x: number, y: number) => {
    const [i, j] = [Math.floor(px / wide), Math.floor(py / 13)];
    const [u, v] = [px - i * wide, py - j * 13];
    if (u < 0.6 || v < 0.6) return mix(tiles[0], tiles[1], 0.35);
    return step([tiles[1], mix(tiles[1], tiles[2], 0.5), tiles[2], mix(tiles[2], tiles[3], 0.6), tiles[4]], 1.7 - dim + (hash(i, j) - 0.5) * 0.9 + (noise(px / 7, py / 9) - 0.5) * 1.1 + (v < 1.4 ? 0.7 : 0), x, y);
  };
  slope(34, WIDE, [-up - 1, -up - 1], [24, 24], (_, __, x, y) => tile(x / d - X(34), y / d - Y(24) + 1300, 17, 0, x, y));
  slope(0, 36, [-up - 1, -up - 1], [FOOT + 3, FOOT], (u, _, x, y) => {
    // The joints lean towards the corner
    const py = y / d - Y(60) + (1 - u) * (y / d - Y(100)) * 0.1;
    return tile((1 - (1 - u) ** 1.15) * 54, py + 1300, 18, 1, x, y);
  });
  box(NIGHT, 34.4, -up - 1, 36, 24, 0.35);

  // The dark beam along the top of the front
  box(beam, 35, 23, WIDE, HEAD);
  box(mix(beam, WHITE, 0.24), 35, 23, WIDE, 23.7);
  box(mix(beam, WHITE, 0.12), 35, 26.4, WIDE, 27);
  box(NIGHT, 35, 30.6, WIDE, HEAD, 0.7);

  // The covered way on the right: a ribbed ceiling, daylight at the far end, and a brick wall
  const concrete = ramp(a.concrete);
  slope(276, WIDE, [HEAD, HEAD], [96, 82], (u, v, x, y) => {
    const rib = (v * 7.4 + u * 0.4) % 1;
    return step([NIGHT, concrete[0], concrete[1], concrete[2]], (rib < 0.42 ? 0.4 : 1.5) + v * 1.1 + noise(x / d / 3, y / d / 2) * 0.6, x, y);
  });
  const brick = ramp(a.brick);
  slope(282, WIDE, [96, 80], [134, 141], (u, v, x, y) => {
    const [px, py] = [x / d, y / d - up + 300];
    const row = Math.floor(py / 2.4);
    if (py % 2.4 < 0.45 || (px + (row % 2) * 2.4) % 4.8 < 0.45) return mix(brick[0], brick[1], 0.7);
    return step([brick[0], brick[1], brick[2], brick[3]], 0.7 + u * 0.7 + v * 0.5 + (hash(Math.floor((px + (row % 2) * 2.4) / 4.8), row) - 0.5) * 0.8, x, y);
  });
  for (let i = 0; i < 40; i++) {
    // Daylight coming in beyond, on the ground by the wall
    b.rect(mix(lamp, WHITE, 0.5), X(284 + hash(i, 3) * 34), Y(135 + hash(i, 4) * 5), 2 + hash(i, 5) * 4, 0.6, 0.35);
  }

  // The front, from the beam to the plinth
  wood(front, 36, HEAD, 262, FOOT);
  box(plinth, 36, 140.6, 262, FOOT);
  box(mix(plinth, WHITE, 0.14), 36, 140.6, 262, 141.2);
  box(deep, 36, HEAD, 262, HEAD + 1.6, 0.6);
  // Round the corner, further from the light
  slope(259, 283, [HEAD, 40], [FOOT, 138.6], (u, v, x, y) => (v > 0.955 ? plinth : step([shade, mix(shade, front, 0.55), front], 1.1 - u * 0.5 + (noise(x / d / 3, y / d / 9) - 0.5) * 0.9, x, y)));
  slope(265, 278, [80, 83], [122, 119], (u, v, x, y) => (u < 0.08 || u > 0.9 || v < 0.03 || v > 0.96 || Math.abs(u - 0.5) < 0.05 ? mix(front, shade, 0.2) : step([NIGHT, rgb('#26303F'), rgb('#5A7486')], 0.3 + noise(x / d / 4, y / d / 8) * 1.5, x, y)));
  slope(263.4, 280, [123, 120.4], [125, 122.2], () => mix(light, front, 0.3));
  slope(265, 279, [127, 124], [137, 133.6], (u, v, x, y) => (u < 0.06 || v < 0.08 ? shade : v > 0.93 ? light : step([shade, front], 0.6 + noise(x / d / 3, y / d / 6) * 0.5, x, y)));

  // The board with the name on it, standing proud of the front
  box(deep, 42.6, 56.6, 233.4, 58.4, 0.75);
  box(light, 41.4, 34.4, 232.6, 35.2);
  box(mix(front, shade, 0.4), 41.4, 35.2, 232.6, 56.8);
  wood(front, 43, 36.4, 231, 55.4);
  box(shade, 44.6, 38, 229.4, 38.6);
  box(shade, 44.6, 38, 45, 54);
  box(light, 44.6, 53.6, 229.4, 54.1);
  box(light, 229, 38, 229.4, 54);
  // A rail right across, with upright mouldings below
  box(light, 36, 60.6, 259, 61.2);
  box(shade, 36, 61.2, 259, 62.2);
  for (const x of [120, 175.2, 237.6, 259]) { box(shade, x + 0.7, 62, x + 1.3, 140.6); box(light, x, 62, x + 0.5, 140.6); }

  /** A flat panel with a moulded edge, for the walls between things. */
  for (const [x0, y0, x1, y1] of [[38.6, 84, 58.6, 120], [38.6, 123.6, 58.6, 138], [88.6, 123.6, 117, 138], [242, 66, 255, 112], [242, 116, 255, 138]]) panel(x0, y0, x1, y1);
  panel(184.6, 126.6, 234.8, 138);

  // The side door
  box(deep, 61.6, 82, 85.8, FOOT);
  box(light, 62.4, 82.8, 85, FOOT);
  box(shade, 63.2, 83.6, 84.2, FOOT);
  box(rgb('#1C2634'), 65, 85, 82.4, 92.4);
  b.shape(rgb('#4A6274'), [[X(68), Y(92.4)], [X(72.6), Y(85)], [X(76), Y(85)], [X(71.4), Y(92.4)]]);
  wood(front, 64.4, 94.4, 83, FOOT);
  for (const [x0, x1] of [[66, 73.2], [74.4, 81.6]]) { panel(x0, 97.6, x1, 113.6); panel(x0, 121, x1, 141); }
  const door = X(73.8);
  b.rect(brass, door - 3, Y(116.4), 6, 2.2);
  b.rect(mix(brass, NIGHT, 0.5), door - 2.2, Y(117.2), 4.4, 0.8);
  b.limb(ramp(a.brass), X(81.4), Y(118), 0.8, X(81.4), Y(118), 0.8);
  box(stone, 61, 144.4, 86.4, FOOT + 0.6);

  // A menu painted straight on the wall. Nobody can read it.
  panel(91.6, 82.6, 103.2, 119.6);
  for (let i = 0; i < 9; i++) {
    const w = (i ? 2.4 + hash(i, 8) * 2.2 : 4.4) * 0.5;
    const at = X(97.4);
    b.rect(mix(cream, front, 0.15), at - w, Y(86 + i * 3.5 + (i ? 1 : 0)), w * 2, 0.9);
  }

  // The way in, set back from the front, with WELCOME over it
  box(shade, 121.4, 62, 175, FOOT);
  wood(front, 122.6, 63.4, 174, 78.6);
  box(light, 122.6, 78, 174, 78.6);
  box(deep, 124.6, 78.6, 172, FOOT);
  wood(mix(front, shade, 0.55), 125.4, 80, 129.4, FOOT);
  wood(mix(front, shade, 0.3), 168, 80, 171.6, FOOT);
  const glass = (x0: number, y0: number, x1: number, y1: number, seed: number) => {
    for (let y = Math.round(Y(y0) * d); y < Math.round(Y(y1) * d); y++) for (let x = Math.round(X(x0) * d); x < Math.round(X(x1) * d); x++) {
      const [px, py] = [x / d, y / d - up];
      const glow = clamp(1 - Math.hypot((px - X((x0 + x1) / 2)) / 16, (py - y0 - 7) / 10), 0, 1);
      const streak = Math.abs(((px + py * 0.8 + seed * 7) % 37) - 12) < 2 ? 0.7 : 0;
      b.dot(x, y, step([NIGHT, rgb('#2A2226'), rgb('#5B3A25'), rgb('#A66A35'), lamp], glow * 2.7 + noise(px / 4, py / 5 + seed) * 1.1 + streak, x, y));
    }
  };
  glass(130, 80.6, 167.4, 87, 2);
  box(front, 130, 87, 167.4, 89.4);
  box(light, 130, 87, 167.4, 87.5);
  for (const [x0, x1] of [[130, 144], [144.8, 158.8], [159.8, 167.4]]) {
    wood(front, x0, 89.4, x1, 143);
    glass(x0 + 2, 92, x1 - 2, 118, x0);
    box(light, x0 + 2, 118, x1 - 2, 118.6);
    panel(x0 + 2, 122, x1 - 2, 135.4);
    if (x1 < 160) { box(brass, x0 + 1, 137.6, x1 - 1, 142); box(mix(brass, WHITE, 0.4), x0 + 1, 137.6, x1 - 1, 138.2); }
  }
  box(deep, 144, 89.4, 144.8, 143);
  for (const x of [142.4, 146]) box(brass, x - 0.3, 108, x + 0.5, 122);
  // Lamplight on the step
  box(stone, 122, 143, 174.6, 145.4);
  box(mix(stone, lamp, 0.45), 131, 143, 166, 144.2);
  box(mix(stone, NIGHT, 0.4), 122, 145.4, 174.6, 147.4);

  // A framed menu and a small plaque by the door
  box(NIGHT, 177, 95, 183.4, 109);
  box(WHITE, 177.8, 96, 182.6, 108);
  for (let i = 0; i < 6; i++) box(rgb('#8C8A88'), 178.6, 97.6 + i * 1.7, 180 + hash(i, 2) * 1.8, 98.2 + i * 1.7);
  box(mix(brass, NIGHT, 0.45), 177.4, 111.4, 183, 116.4);
  box(brass, 178.2, 113, 182.2, 113.6);

  // The big window, with the bar beyond it
  const [w0, w1, wt, wb] = [187, 233, 80, 121.6];
  box(shade, w0 - 1.8, wt - 1.8, w1 + 1.8, wb + 1);
  box(light, w0 - 0.8, wt - 0.8, w1 + 0.8, wb);
  for (let y = Math.round(Y(wt) * d); y < Math.round(Y(wb) * d); y++) for (let x = Math.round(X(w0) * d); x < Math.round(X(w1) * d); x++) {
    const [px, py] = [x / d, y / d - up];
    const lamps = Math.max(...[196, 210, 224].map((l) => 1 - Math.hypot((px - X(l)) / 1.2, (py - 92) / 1.1) / 13));
    b.dot(x, y, step([NIGHT, rgb('#231C22'), rgb('#4A2F24'), rgb('#8A5630'), mix(lamp, WHITE, 0.1)], 0.5 + clamp(lamps, 0, 1) * 2.4 + noise(px / 5, py / 4) * 0.9, x, y));
  }
  // Shelves of bottles, then three lamps, and the bar with its taps
  for (const [y, seed] of [[101.6, 3], [110, 9]]) {
    box(rgb('#7A4A2A'), w0, y, w1, y + 0.8);
    const many = Math.floor((X(w1) - X(w0)) / 2.7);
    for (let i = 0; i < many; i++) {
      const pick = hash(i, seed);
      if (pick < 0.2) continue;
      const t = ramp(['#3C8A5A', '#C98A3A', '#93402F', '#D9C9A0', '#5B87A8', '#6F4A2C'][Math.floor(hash(i, seed + 1) * 6)]);
      const [bx, high] = [X(w0) + 1 + i * 2.7, 2.8 + pick * 1.8];
      b.rect(t[2], bx, Y(y) - high, 1.6, high);
      b.rect(t[4], bx, Y(y) - high, 0.5, high);
      b.rect(t[1], bx + 0.5, Y(y) - high - 1.4, 0.7, 1.4);
    }
  }
  for (const x of [196, 210, 224]) {
    b.line(rgb('#0C0D12'), X(x), Y(wt), X(x), Y(88.6), 0.5);
    b.shape(ramp('#E8DCC0'), [[X(x) - 1, Y(88)], [X(x) + 1, Y(88)], [X(x) + 3.6, Y(91.6)], [X(x) - 3.6, Y(91.6)]]);
    b.rect(rgb('#FFF6D8'), X(x) - 1.4, Y(91.6), 2.8, 0.9);
  }
  box(rgb('#8A5630'), w0, 116.6, w1, 118);
  box(rgb('#B9783F'), w0, 116.6, w1, 117.1);
  box(shade, w0, 118, w1, wb);
  for (const x of [203, 207, 211, 215]) { b.rect(brass, X(x), Y(112.6), 0.9, 4); b.rect(cream, X(x) - 0.4, Y(110.2), 1.7, 2.6); }
  // The street in the glass
  for (const [x, w] of [[193, 6], [201, 2], [222, 4]]) b.shape(rgb('#C9DCE2'), [[X(x) + 9, Y(wt)], [X(x) + 9 + w, Y(wt)], [X(x) + w - 7, Y(wb)], [X(x) - 7, Y(wb)]], undefined, 0.13);
  box(stone, w0 - 3, wb + 1, w1 + 3, wb + 3);
  box(WHITE, w0 - 3, wb + 1, w1 + 3, wb + 1.6, 0.7);
  box(deep, w0 - 3, wb + 3, w1 + 3, wb + 3.8);

  // The awning, rolled up over the left half
  box(NIGHT, 36, 62.6, 178, 68.4);
  box(rgb('#3A3B45'), 36, 62.6, 178, 63.4);
  box(rgb('#262730'), 36, 65.4, 178, 68.4);
  for (let x = 37; x < 177; x += 6) box(NIGHT, x, 68.4, x + 4.4, 69.4);
  box(rgb('#4B4C56'), 176.4, 62, 179, 71);
  box(deep, 36, 69.4, 121, 71.6, 0.45);

  // Black lamps on swan necks, leaning out over the name
  for (const x of [61, 111, 161, 211]) {
    const cx = X(x);
    const arm: Point[] = [[cx + 7, Y(35.6)], [cx + 4.4, Y(31)], [cx + 3, Y(26.4)], [cx + 0.6, Y(24.4)], [cx - 2, Y(25.4)], [cx - 2.6, Y(28)]];
    for (let i = 1; i < arm.length; i++) b.line(rgb('#0E0F15'), ...arm[i - 1], ...arm[i], 1);
    b.rect(rgb('#0E0F15'), cx + 5.6, Y(35), 3, 1.6);
    b.shape(rgb('#FFF0C4'), [[cx - 6, Y(33)], [cx + 0.8, Y(33)], [cx + 9, Y(47)], [cx - 14, Y(47)]], undefined, 0.09);
    b.shape(ramp('#2B2C37'), [[cx - 4.2, Y(27.4)], [cx - 1, Y(27.4)], [cx + 1.2, Y(32.4)], [cx - 6.4, Y(32.4)]]);
    b.rect(lamp, cx - 5.4, Y(32.4), 5.6, 0.8);
  }

  // Lanterns either side of the way in
  for (const x of [117.4, 179.6]) {
    const [cx, cy] = [X(x), Y(87)];
    for (const [r, alpha] of [[9, 0.07], [6, 0.1], [4, 0.14]]) b.shape(lamp, Array.from({ length: 16 }, (_, i): Point => [cx + Math.cos(i / 2.546) * r, cy + 2 + Math.sin(i / 2.546) * r]), undefined, alpha);
    b.line(NIGHT, cx + 3.4, cy - 6, cx, cy - 7, 1);
    b.line(NIGHT, cx, cy - 7, cx, cy - 4, 1);
    b.shape(ramp('#23242E'), [[cx - 1, cy - 4.6], [cx + 1, cy - 4.6], [cx + 3.4, cy - 0.8], [cx - 3.4, cy - 0.8]]);
    b.limb(ramp('#FFE2A0'), cx, cy + 1, 2.6, cx, cy + 2, 2.2);
    b.rect(WHITE, cx - 0.6, cy, 1.4, 1.6);
  }

  const leaf = ramp(a.leaves);
  /** Leaves scattered over a shape, lit from the right like everything else. */
  const foliage = (cx: number, cy: number, n: number, seed: number, at: (r: number, t: number) => Point) => {
    for (let i = 0; i < n; i++) {
      const [x, y] = at(hash(i, seed), hash(i, seed + 50));
      const tone = clamp(Math.floor(2.1 + x / 3.4 - y / 14 + (hash(i, seed + 90) - 0.5) * 2.4), 0, 4);
      b.rect(leaf[tone], cx + x - 0.5, cy + y - 0.5, 1, 1);
    }
  };
  // Hanging baskets, spilling over
  for (const [x, seed] of [[45, 2], [93.6, 5], [248.6, 8]]) {
    const [cx, cy] = [X(x), Y(78.6)];
    for (const s of [-1, 1]) b.line(NIGHT, cx, Y(70), cx + s * 5, cy - 1, 0.4);
    b.shape(ramp(a.basket), [[cx - 6, cy - 1], [cx + 6, cy - 1], [cx + 4, cy + 3.6], [cx, cy + 5], [cx - 4, cy + 3.6]]);
    for (const y of [0.8, 2.6]) b.rect(mix(rgb(a.basket), NIGHT, 0.4), cx - 4.8, cy + y, 9.6, 0.5);
    foliage(cx, cy - 1.6, 130, seed, (r, t) => [(t - 0.5) * 16, (r - 0.62) * 7 * (1 - Math.abs(t - 0.5)) + Math.abs(t - 0.5) * 5]);
    for (let i = 0; i < 9; i++) b.line(leaf[3 + (i % 2)], cx + (i - 4) * 0.6, cy - 2, cx + (i - 4) * 1.9, cy - 7.4 + Math.abs(i - 4) * 0.8, 0.4);
    for (let i = 0; i < 5; i++) b.rect(rgb(i % 2 ? '#F2E6EC' : '#E58FB0'), cx - 6 + hash(i, seed) * 12, cy - 3 + hash(i, seed + 7) * 3, 1, 1);
  }

  // Setts, a kerb and the road
  const [kerb, road] = [160, 166];
  const slabs = ramp(a.paving);
  const [edge, tar] = [ramp(a.kerb), ramp(a.road)];
  for (let y = Math.round(Y(138.4) * d); y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const [px, py] = [x / d, y / d - up];
    // Behind the corner the ground starts further off
    if (py < FOOT && !(px > X(262) && py > FOOT - ((px - X(262)) / (X(283) - X(262))) * 7.4)) continue;
    if (py < kerb) {
      const v = (py - 138) / (kerb - 138);
      const row = Math.floor(v ** 0.8 * 9);
      const across = (px - W / 2) / (0.7 + v * 0.5) + (row % 2) * 4;
      const joint = (((across % 8) + 8) % 8) < 0.7 || (v ** 0.8 * 9) % 1 < 0.14;
      const covered = px > X(268) ? clamp((px - X(268)) / 22, 0, 1) * clamp((152 - py) / 8, 0, 1) * 1.1 : 0;
      const by = py < FOOT + 2.4 && px < X(262) ? 0.9 : 0;
      b.dot(x, y, step(slabs, 2.2 - covered - by + (hash(Math.floor(across / 8), row) - 0.5) * 0.9 + (noise(px / 9, py / 3) - 0.5) * 1.2 - (joint ? 0.9 : 0), x, y));
    } else if (py < road) {
      const v = (py - kerb) / (road - kerb);
      b.dot(x, y, (((px - W / 2 + 6) % 28) + 28) % 28 < 0.8 ? edge[0] : step(edge, (v < 0.35 ? 3 : 1.2) + noise(px / 1.1, py / 1.1) * 0.9 - (v > 0.86 ? 0.8 : 0), x, y));
    } else {
      const v = (py - road) / (TALL - road);
      b.dot(x, y, v > 0.2 && v < 0.27 ? mix(tar[2], rgb('#E9C24E'), 0.6) : step(tar, 1.6 + noise(px / 2.6, py / 1.2) * 1.1, x, y));
    }
  }

  // Clipped trees in black planters
  for (const [x, foot, seed] of [[108, 150, 11], [255, 151, 23]]) {
    const [cx, y] = [X(x), Y(foot)];
    b.shape(rgb('#4A4350'), [[cx - 9, y - 1], [cx + 7, y - 1], [cx + 4, y + 2], [cx - 14, y + 2]], undefined, 0.5);
    b.shape(ramp('#23242C'), [[cx - 6.4, y - 15], [cx + 6.4, y - 15], [cx + 5.4, y], [cx - 5.4, y]]);
    b.rect(rgb('#474955'), cx - 6.6, y - 15.4, 13.2, 1);
    b.limb(leaf, cx, y - 18, 7.6, cx, y - 48, 1.4);
    foliage(cx, y - 14, 520, seed, (r, t) => { const v = r ** 1.5; return [(t - 0.5) * 2 * (8.6 - v * 7.4), -v * 38]; });
    b.line(leaf[3], cx, y - 50, cx + 0.4, y - 54, 0.6);
  }

  // The hanging sign, with a horse on it
  const [sx, sy] = [X(284), Y(60)];
  b.line(NIGHT, X(262), Y(46), sx + 13, Y(46), 1.4);
  b.line(NIGHT, X(262), Y(55), sx - 4, Y(46.6), 0.8);
  for (const dx of [-10, 10]) b.line(NIGHT, sx + dx, Y(46), sx + dx, sy - 10, 0.7);
  b.rect(NIGHT, sx - 15.4, sy - 10.4, 31.6, 39.4);
  b.rect(front, sx - 16, sy - 11, 31.6, 39.4);
  b.rect(light, sx - 16, sy - 11, 31.6, 0.7);
  b.rect(rgb('#F1ECDD'), sx - 14.2, sy - 9.2, 28, 35.8);
  b.rect(rgb('#D5D2C0'), sx - 14.2, sy + 9, 28, 5);
  for (const [dx, w, h] of [[-12, 8, 6], [-3, 5, 4], [3, 9, 5]]) b.rect(rgb('#CFCBBE'), sx + dx, sy + 9 - h - 6, w, h + 6, 0.6);
  b.rect(shade, sx - 14.2, sy + 14.6, 28, 12);
  const coat = ramp(a.horse);
  const [hx, hy] = [sx - 1.6, sy + 2];
  for (const [x1, x2, x3, back] of [[-5, -6.4, -5.8, 1], [4, 5.6, 4.8, 1], [-4, -3.2, -4.2, 0], [5, 4, 4.6, 0]] as const) {
    b.line(coat[back ? 0 : 1], hx + x1, hy + 1, hx + x2, hy + 6, back ? 1 : 1.3);
    b.line(coat[back ? 0 : 1], hx + x2, hy + 6, hx + x3, hy + 10.6, 0.9);
    b.rect(NIGHT, hx + x3 - 0.5, hy + 10.4, 1.4, 0.8);
  }
  b.limb(coat, hx - 4.2, hy - 0.4, 3.3, hx + 4.4, hy - 0.2, 3.1);
  b.limb(coat, hx + 5, hy - 1.6, 2.4, hx + 9, hy - 7, 1.4);
  b.limb(coat, hx + 9, hy - 7.6, 1.6, hx + 12, hy - 5.4, 0.9);
  b.line(coat[1], hx + 8.6, hy - 9, hx + 8.8, hy - 10.4, 0.8);
  b.line(coat[0], hx + 4, hy - 3.6, hx + 8, hy - 8.8, 1);
  b.line(coat[0], hx - 7, hy - 1.6, hx - 8.6, hy + 5, 1.2);
  b.shape(front, [[hx - 5.4, hy - 3.8], [hx + 1.6, hy - 3.6], [hx + 2, hy + 1.6], [hx - 6, hy + 1.2]]);

  if (mascot) drawArty(b, X(88), Y(156), 7);

  write(a.signs.name, X(137), Y(51.6), Math.min(16.4, X(13.8)), a.letters, true);
  write(a.signs.door, X(148.3), Y(76), 6.4, a.letters, true);
  a.signs.hanging.forEach((line, i) => write(line, sx - 0.2, sy + 19.4 + i * 5, 3.6, a.letters, true));
}
