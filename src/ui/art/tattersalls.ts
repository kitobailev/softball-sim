import { Brush, clamp, hash, mix, noise, ramp, rgb, step, type Rgb } from './paint';
import { shopfront, TALL, WIDE, type Size, type Write } from './shopfront';

/** Colours and words for the tavern, from data/venues.json. */
export interface TavernArt {
  front: string; shade: string; letters: string; tiles: string; beam: string; plinth: string; lamp: string; brass: string; leaves: string; basket: string;
  stone: string; paving: string; ledge: string; bikes: string[]; concrete: string; brick: string; horse: string;
  signs: { name: string; door: string; hanging: string[] };
}
type Point = [number, number];
const WHITE = rgb('#F6F2E8');
const NIGHT = rgb('#12151E');

/** Where the windows, the door and the windowless walls are, across a front laid out 320 wide. */
const WINDOWS = [[42, 112], [158, 213], [222, 255]] as const;
const DOOR = [121, 149] as const;
/** The Tattersalls Tavern on a warm evening: a teal front under brick-coloured tiles, on the corner of a covered way, with every window open and the pub full. Nobody is outside yet. */
export function tattersalls(b: Brush, { width: W, height: H }: Size, a: TavernArt, write: Write) {
  const { d } = b;
  const up = H - TALL;
  const [front, shade, beam, plinth, lamp, brass, stone] = [a.front, a.shade, a.beam, a.plinth, a.lamp, a.brass, a.stone].map(rgb);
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
  for (const x of [38, 115.6, 153.6, 217, 258.4]) { box(shade, x + 0.7, 62, x + 1.3, 140.6); box(light, x, 62, x + 0.5, 140.6); }

  for (const [x0, x1] of WINDOWS) {
    const many = Math.max(1, Math.round((x1 - x0) / 24));
    for (let i = 0; i < many; i++) panel(x0 + ((x1 - x0) * i) / many + 0.8, 128.4, x0 + ((x1 - x0) * (i + 1)) / many - 0.8, 138.6);
  }

  // The sun has gone behind the roofs, so everything but the lamplight is a little blue.
  const dusk = rgb('#2A2350');
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const low = clamp((y / d - Y(24)) / 110, 0, 1);
    b.dot(x, y, dusk, 0.13 + 0.13 * low);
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
  /** Lamplight spilling out over whatever is round it. */
  const halo = (cx: number, cy: number, r: number, most: number) => {
    for (let y = Math.max(0, Math.round((cy - r) * d)); y < Math.min(b.h, (cy + r) * d); y++) for (let x = Math.max(0, Math.round((cx - r) * d)); x < Math.min(b.w, (cx + r) * d); x++) {
      const near = 1 - Math.hypot(x / d - cx, y / d - cy) / r;
      if (near > 0) b.dot(x, y, lamp, near * near * most);
    }
  };

  const WARM = ['#4A2420', '#8A4526', '#C97A32', '#F0AE55', '#FFE3A0'].map(rgb);
  /** The inside of the pub, from top to bottom of an opening: lamps, shelves and a crowd. */
  const inside = (x0: number, x1: number, top: number, foot: number, seed: number) => {
    const [l, r] = [X(x0), X(x1)];
    const many = Math.max(1, Math.round((r - l) / 19));
    const lamps = Array.from({ length: many }, (_, i) => l + ((r - l) * (i + 0.5)) / many);
    for (let y = Math.round(Y(top) * d); y < Math.round(Y(foot) * d); y++) for (let x = Math.round(l * d); x < Math.round(r * d); x++) {
      const [px, py] = [x / d, y / d - up];
      const near = Math.max(...lamps.map((c) => 1 - Math.hypot((px - c) / 1.15, py - top - 11) / 21));
      b.dot(x, y, step(WARM, 1.45 + clamp(near, 0, 1) * 2.5 - ((py - top) / (foot - top)) * 0.7 + (noise(px / 6, py / 5 + seed) - 0.5) * 0.9, x, y));
    }
    // Shelves of bottles along the back
    for (const y of [top + 19, top + 26]) {
      box(rgb('#8A4E2A'), x0, y, x1, y + 0.7);
      for (let i = 0; l + 1.5 + i * 2.6 < r - 1.5; i++) {
        const pick = hash(i, seed + y);
        if (pick < 0.3) continue;
        const t = ramp(['#4C9A63', '#D59A48', '#A34A35', '#E6D3A4', '#6B97B0', '#7F5632'][Math.floor(hash(i, seed + y + 1) * 6)]);
        const high = 2.4 + pick * 1.8;
        b.rect(t[2], l + 1.5 + i * 2.6, Y(y) - high, 1.5, high);
        b.rect(t[4], l + 1.5 + i * 2.6, Y(y) - high, 0.5, high);
      }
    }
    // Domed lamps on long cords
    lamps.forEach((cx, i) => {
      const y = Y(top + 9 + (i % 2) * 2);
      b.line(rgb('#33201E'), cx, Y(top), cx, y - 3, 0.5);
      b.shape(ramp('#3A2A2E'), [[cx - 1.2, y - 3.4], [cx + 1.2, y - 3.4], [cx + 4, y - 1.4], [cx + 4.8, y + 1], [cx - 4.8, y + 1], [cx - 4, y - 1.4]]);
      b.rect(rgb('#FEF3C6'), cx - 4.2, y + 1, 8.4, 1.2);
      b.rect(rgb('#FEF3C6'), cx - 2.4, y + 2.2, 4.8, 0.8, 0.7);
    });
    // People, as shapes against the light. The nearer ones are bigger and darker.
    for (const [tone, edge, base, size, gap] of [['#7E4328', '#B4703A', 35, 0.82, 8.4], ['#3A2022', '#8A5030', 41, 1.05, 11.6]] as const) {
      for (let i = 0; l + 3 + i * gap < r - 1; i++) {
        const pick = hash(i, seed + base);
        if (pick < 0.16) continue;
        const cx = l + 4 + i * gap + (hash(i, seed + base + 3) - 0.5) * 4;
        const y = Y(top + base + (hash(i, seed + base + 5) - 0.5) * 5);
        const [c, e] = [rgb(tone), rgb(edge)];
        const clip = (x: number) => clamp(x, l, r);
        const bottom = Y(foot);
        b.shape(c, [[clip(cx - 5.6 * size), bottom], [clip(cx - 5.2 * size), y + 5.6 * size], [clip(cx - 2.4 * size), y + 3.2 * size], [clip(cx + 2.4 * size), y + 3.2 * size], [clip(cx + 5.2 * size), y + 5.6 * size], [clip(cx + 5.6 * size), bottom]]);
        if (cx - 3 * size < l || cx + 3 * size > r) continue;
        b.limb([e, c, c, c, e], cx, y - 0.6 * size, 2.5 * size, cx, y + 0.7 * size, 2.2 * size);
        // Some with long hair, some with an arm up
        if (pick > 0.7) b.shape(c, [[cx - 2.9 * size, y - 1], [cx + 2.9 * size, y - 1], [cx + 3.2 * size, y + 4 * size], [cx - 3.2 * size, y + 4 * size]]);
        else if (pick < 0.34 && cx + 9 * size < r) b.line(c, cx + 4.4 * size, y + 6 * size, cx + 7.4 * size, y - 3.4 * size, 1.7 * size);
      }
    }
  };
  /** A window folded right back, with a wooden ledge to lean on. */
  const open = ([x0, x1]: readonly [number, number], seed: number) => {
    const [top, foot] = [64.6, 122];
    const dark = mix(deep, NIGHT, 0.3);
    box(dark, x0 - 1.8, top - 1.6, x1 + 1.8, foot + 5);
    box(front, x0 - 1, top - 0.9, x1 + 1, foot);
    inside(x0, x1, top, foot, seed);
    // The panes, folded up at each side
    for (const [at, way] of [[X(x0), 1], [X(x1), -1]]) for (let i = 0; i < 2; i++) {
      const [p, q] = [at + way * i * 2.6, at + way * (i * 2.6 + 2.2)];
      const [left, wide] = [Math.min(p, q), Math.abs(q - p)];
      b.rect(i ? mix(front, WHITE, 0.16) : front, left, Y(top), wide, foot - top);
      b.rect(rgb('#F4C878'), left + 0.7, Y(top + 3), wide - 1.4, foot - top - 6, 0.75);
      b.rect(dark, left, Y(top + 27), wide, 1);
    }
    // Plants hanging in the top corners
    for (const [x, n] of [[X(x0) + 7.4, 1], [X(x1) - 7.4, 2]]) foliage(x, Y(top + 1.6), 70, seed * 3 + n, (r, t) => [(t - 0.5) * 9, r * r * 9 * (1 - Math.abs(t - 0.5))]);
    const ledge = ramp(a.ledge);
    box(ledge[3], x0 - 2.6, foot, x1 + 2.6, foot + 0.9);
    box(ledge[2], x0 - 2.6, foot + 0.9, x1 + 2.6, foot + 2.6);
    box(ledge[0], x0 - 2.6, foot + 2.6, x1 + 2.6, foot + 3.8);
  };
  WINDOWS.forEach((w, i) => open(w, i * 11 + 3));
  // A television with a match on it: grass, dirt and a ball, and nobody's name.
  const [tx, ty] = [X(185.5), Y(83)];
  b.rect(NIGHT, tx - 9, ty - 5.8, 18, 11);
  b.rect(rgb('#5FA35A'), tx - 8, ty - 4.8, 16, 9);
  b.shape(rgb('#C98F58'), [[tx, ty - 2.6], [tx + 5, ty + 0.8], [tx, ty + 4.2], [tx - 5, ty + 0.8]]);
  b.shape(rgb('#5FA35A'), [[tx, ty - 1], [tx + 2.6, ty + 0.8], [tx, ty + 2.6], [tx - 2.6, ty + 0.8]]);
  b.rect(WHITE, tx + 2.6, ty - 3.6, 1, 1);

  // The way in, standing open, with WELCOME over it
  const [e0, e1] = DOOR;
  box(deep, e0 - 3, 62, e1 + 3, FOOT);
  wood(mix(front, dusk, 0.14), e0 - 2, 63.4, e1 + 2, 77.4);
  box(light, e0 - 2, 77, e1 + 2, 77.6);
  box(front, e0 - 1.4, 78.6, e1 + 1.4, FOOT);
  inside(e0, e1, 79.6, FOOT - 1, 47);
  for (const [at, way] of [[X(e0), 1], [X(e1), -1]]) {
    // Each half of the door folded back
    const edge = Math.min(at, at + way * 5);
    b.rect(shade, edge, Y(79.6), 5, FOOT - 80.6);
    b.rect(front, edge + 0.7, Y(80.6), 3.6, FOOT - 82.6);
    b.rect(rgb('#F4C878'), edge + 1.4, Y(83), 2.2, 33, 0.8);
    b.rect(brass, edge + 1.2, Y(138), 2.6, 4.6);
  }
  box(stone, e0 - 3, 144, e1 + 3, 145.6);
  box(mix(stone, lamp, 0.6), e0 + 2, 144, e1 - 2, 144.8);
  box(mix(stone, NIGHT, 0.45), e0 - 3, 145.6, e1 + 3, 147.6);

  // Black lamps on swan necks, leaning out over the name
  for (const x of [61, 111, 161, 211]) {
    const cx = X(x);
    const arm: Point[] = [[cx + 7, Y(35.6)], [cx + 4.4, Y(31)], [cx + 3, Y(26.4)], [cx + 0.6, Y(24.4)], [cx - 2, Y(25.4)], [cx - 2.6, Y(28)]];
    for (let i = 1; i < arm.length; i++) b.line(rgb('#0E0F15'), ...arm[i - 1], ...arm[i], 1);
    b.rect(rgb('#0E0F15'), cx + 5.6, Y(35), 3, 1.6);
    b.shape(rgb('#FFF0C4'), [[cx - 6, Y(33)], [cx + 0.8, Y(33)], [cx + 9, Y(47)], [cx - 14, Y(47)]], undefined, 0.13);
    halo(cx - 2, Y(40), 21, 0.3);
    b.shape(ramp('#2B2C37'), [[cx - 4.2, Y(27.4)], [cx - 1, Y(27.4)], [cx + 1.2, Y(32.4)], [cx - 6.4, Y(32.4)]]);
    b.rect(lamp, cx - 5.4, Y(32.4), 5.6, 0.8);
  }

  // Lanterns either side of the way in
  for (const x of [115.8, 154.2]) {
    const [cx, cy] = [X(x), Y(92)];
    halo(cx, cy + 1, 17, 0.6);
    b.line(NIGHT, cx + 3.4, cy - 6, cx, cy - 7, 1);
    b.line(NIGHT, cx, cy - 7, cx, cy - 4, 1);
    b.shape(ramp('#23242E'), [[cx - 1, cy - 4.6], [cx + 1, cy - 4.6], [cx + 3.4, cy - 0.8], [cx - 3.4, cy - 0.8]]);
    b.limb(ramp('#FFE2A0'), cx, cy + 1, 2.6, cx, cy + 2, 2.2);
    b.rect(WHITE, cx - 0.6, cy, 1.4, 1.6);
  }

  // Hanging baskets, spilling over
  for (const [x, seed] of [[38.4, 2], [217.4, 5], [259, 8]]) {
    const [cx, cy] = [X(x), Y(78.6)];
    for (const s of [-1, 1]) b.line(NIGHT, cx, Y(70), cx + s * 5, cy - 1, 0.4);
    b.shape(ramp(a.basket), [[cx - 6, cy - 1], [cx + 6, cy - 1], [cx + 4, cy + 3.6], [cx, cy + 5], [cx - 4, cy + 3.6]]);
    for (const y of [0.8, 2.6]) b.rect(mix(rgb(a.basket), NIGHT, 0.4), cx - 4.8, cy + y, 9.6, 0.5);
    foliage(cx, cy - 1.6, 130, seed, (r, t) => [(t - 0.5) * 16, (r - 0.62) * 7 * (1 - Math.abs(t - 0.5)) + Math.abs(t - 0.5) * 5]);
    for (let i = 0; i < 9; i++) b.line(leaf[3 + (i % 2)], cx + (i - 4) * 0.6, cy - 2, cx + (i - 4) * 1.9, cy - 7.4 + Math.abs(i - 4) * 0.8, 0.4);
    for (let i = 0; i < 5; i++) b.rect(rgb(i % 2 ? '#F2E6EC' : '#E58FB0'), cx - 6 + hash(i, seed) * 12, cy - 3 + hash(i, seed + 7) * 3, 1, 1);
  }

  // Paving right up to the viewer, warm where the light from the pub falls on it
  const slabs = ramp(a.paving).map((c, i) => mix(c, dusk, 0.3 - i * 0.05));
  const spill = [...WINDOWS, DOOR];
  for (let y = Math.round(Y(138.4) * d); y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const [px, py] = [x / d, y / d - up];
    // Behind the corner the ground starts further off
    if (py < FOOT && !(px > X(262) && py > FOOT - ((px - X(262)) / (X(283) - X(262))) * 7.4)) continue;
    const v = (py - 138) / (TALL - 138);
    const row = Math.floor(v ** 0.8 * 9);
    const across = (px - W / 2) / (0.7 + v * 0.75) + (row % 2) * 5;
    const joint = (((across % 10) + 10) % 10) < 0.6 || (v ** 0.8 * 9) % 1 < 0.1;
    const covered = px > X(268) ? clamp((px - X(268)) / 22, 0, 1) * clamp((152 - py) / 8, 0, 1) * 1.1 : 0;
    const by = py < FOOT + 2 && px < X(262) ? 0.8 : 0;
    const lit = Math.max(...spill.map(([p, q]) => clamp(1 - Math.max(0, X(p) - v * 9 - px, px - X(q) - v * 9) / 11, 0, 1))) * clamp(1.15 - v * 1.05, 0, 1);
    const c = step(slabs, 2.1 - covered - by + lit * 0.9 + (hash(Math.floor(across / 10), row) - 0.5) * 0.8 + (noise(px / 9, py / 3) - 0.5) * 1.1 - (joint ? 0.9 : 0), x, y);
    b.dot(x, y, mix(c, lamp, lit * 0.3));
  }

  /** A bike leaning on the wall. */
  const bike = (x: number, foot: number, colour: string, helmet: boolean) => {
    const paint = ramp(colour);
    const [dark, tyre, steel] = [rgb('#1B1B22'), rgb('#26262E'), rgb('#B9BCC6')];
    const [back, fore, y] = [x - 11, x + 11, foot - 7.6];
    b.shape(NIGHT, [[x - 18, foot - 0.6], [x + 18, foot - 0.6], [x + 14, foot + 2], [x - 23, foot + 2]], undefined, 0.35);
    for (const cx of [back, fore]) {
      for (let i = 0; i < 40; i++) {
        const [p, q] = [(i / 40) * Math.PI * 2, ((i + 1) / 40) * Math.PI * 2];
        b.line(tyre, cx + Math.cos(p) * 7.2, y + Math.sin(p) * 7.2, cx + Math.cos(q) * 7.2, y + Math.sin(q) * 7.2, 1.1);
        if (i % 5 === 0) b.line(steel, cx, y, cx + Math.cos(p) * 6.4, y + Math.sin(p) * 6.4, 0.4, 0.55);
      }
      b.limb(ramp('#8D909C'), cx, y, 0.9, cx, y, 0.9);
    }
    const [crank, seat, head, bars] = [[x - 1, y + 0.6], [x - 4.6, y - 9.4], [x + 7, y - 9.8], [x + 6.4, y - 13]] as const;
    const tube = (p: readonly [number, number], q: readonly [number, number], tone = 2) => b.line(paint[tone], p[0], p[1], q[0], q[1], 1.1);
    tube([back, y], crank, 1);
    tube([back, y], seat, 1);
    tube(crank, seat);
    tube(crank, head);
    tube([seat[0] + 0.3, seat[1] + 1], head, 3);
    tube(head, [fore, y]);
    b.line(steel, seat[0], seat[1], seat[0] - 1, seat[1] - 3, 0.7);
    b.line(dark, seat[0] - 3.6, seat[1] - 3.4, seat[0] + 1.8, seat[1] - 3, 1.5);
    b.line(steel, head[0], head[1], bars[0], bars[1], 0.7);
    b.line(dark, bars[0] - 0.6, bars[1], bars[0] + 3.6, bars[1] + 0.6, 1.1);
    b.limb(ramp('#8D909C'), crank[0], crank[1], 1.5, crank[0], crank[1], 1.5);
    b.line(dark, crank[0], crank[1], crank[0] + 1.6, crank[1] + 3.4, 0.7);
    if (!helmet) return;
    b.line(dark, bars[0] + 3, bars[1] + 1, bars[0] + 3.6, bars[1] + 4, 0.5);
    b.limb(ramp('#E9E4D8'), bars[0] + 1.6, bars[1] + 6, 2.7, bars[0] + 5.6, bars[1] + 6.2, 2.5);
    for (const dx of [2, 4, 6]) b.line(rgb('#7E7A78'), bars[0] + dx, bars[1] + 4.4, bars[0] + dx - 0.5, bars[1] + 7.6, 0.5);
  };
  bike(X(171), Y(149), a.bikes[0], true);
  bike(X(204), Y(148.4), a.bikes[1], false);

  // A clipped tree in a black planter
  for (const [x, foot, seed] of [[257, 151, 23]]) {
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

  write(a.signs.name, X(137), Y(51.6), Math.min(16.4, X(13.8)), a.letters, true);
  write(a.signs.door, X(135), Y(73), Math.min(5.4, X(4.8)), a.letters, true);
  a.signs.hanging.forEach((line, i) => write(line, sx - 0.2, sy + 19.4 + i * 5, 3.6, a.letters, true));
}
