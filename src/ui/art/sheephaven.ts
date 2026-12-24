import { drawArty } from './people';
import { Brush, clamp, hash, mix, noise, ramp, rgb, step, type Rgb } from './paint';
import { sky, tree } from './parks';

/** Colours and words for the pub, from data/venues.json. */
export interface PubArt {
  sky: string[]; sun: { x: number; up: number }; leaves: string[];
  front: string; pillars: string; frames: string; shade: string; fascia: string; letters: string; lamp: string; dark: string;
  brick: string; redBrick: string; shopfront: string; topiary: string; paving: string; kerb: string; road: string; curtain: string; sash: string;
  signs: { number: string; board: string[]; banner: string[] };
}
/** Puts words on the picture, once the lettering has loaded. serif is for a painted sign. */
export type Write = (text: string, x: number, y: number, size: number, colour: string, serif?: boolean) => void;

const WHITE = rgb('#F6F2E8');
/** How far up the picture the pavement starts. Everything else is measured from it, so a taller phone sees more of the wall. */
const TALL = 180;
const WIDE = 320;

/** The Sheephaven Bay from across the road on a bright day: a green front with two open doors, tall brick above, and tables outside. */
export function sheephaven(b: Brush, { width: W, height: H }: { width: number; height: number }, a: PubArt, name: string, write: Write, mascot: boolean) {
  const { d } = b;
  const k = W / WIDE;
  const up = H - TALL;
  const X = (x: number) => x * k;
  const Y = (y: number) => y + up;
  const box = (c: Rgb, x0: number, y0: number, x1: number, y1: number, alpha = 1) => b.rect(c, X(x0), Y(y0), X(x1) - X(x0), y1 - y0, alpha);
  const [front, pillar, frame, shade, navy, cream, lamp, dark] = [a.front, a.pillars, a.frames, a.shade, a.fascia, a.letters, a.lamp, a.dark].map(rgb);
  const deep = mix(shade, dark, 0.45);
  const light = mix(front, WHITE, 0.3);
  const steel = rgb('#3A3F4A');

  /** Painted wood, worn a little, so no part of the front is quite flat. */
  const wood = (c: Rgb, x0: number, y0: number, x1: number, y1: number) => {
    const tones = [mix(c, shade, 0.42), c, mix(c, WHITE, 0.09)];
    for (let y = Math.round(Y(y0) * d); y < Math.round(Y(y1) * d); y++) for (let x = Math.round(X(x0) * d); x < Math.round(X(x1) * d); x++)
      b.dot(x, y, step(tones, 0.5 + noise(x / d / 3.2, y / d / 9) * 1.05, x, y));
  };
  /** A sunken panel: shaded under its top edge, and catching the light along the bottom. */
  const panel = (x0: number, y0: number, x1: number, y1: number, c = front) => {
    box(shade, x0, y0, x1, y1);
    wood(c, x0 + 0.7, y0 + 0.9, x1 - 0.5, y1 - 0.5);
    box(light, x0, y1 - 0.5, x1, y1);
    box(mix(light, front, 0.4), x1 - 0.5, y0 + 0.5, x1, y1);
  };
  const bricks = (colour: string, x0: number, x1: number, y0: number, y1: number, across = 7.6, high = 3) => {
    const t = ramp(colour);
    for (let y = Math.max(0, Math.round(Y(y0) * d)); y < Math.round(Y(y1) * d); y++) for (let x = Math.max(0, Math.round(X(x0) * d)); x < Math.min(b.w, Math.round(X(x1) * d)); x++) {
      const [px, py] = [x / d, y / d - up + 300];
      const row = Math.floor(py / high);
      const at = px + (row % 2) * across * 0.5;
      const [u, v] = [at % across, py % high];
      if (v < 0.5 || u < 0.5) { b.dot(x, y, mix(t[1], t[2], v < 0.5 ? 0.25 : 0.5)); continue; }
      const each = hash(Math.floor(at / across), row);
      b.dot(x, y, step([t[1], mix(t[1], t[2], 0.6), t[2], t[3], t[4]], 1.55 + each * 1.35 + (noise(px / 2.4, py / 1.5) - 0.5) * 0.9 + (v < 1 ? 0.4 : 0), x, y));
    }
  };

  // Sky, and a tree behind the railings of the garden next door
  // Only a strip of it shows, so only that is painted.
  const strip = new Brush(X(28), Y(78), d);
  sky({ b: strip, art: a, W, hor: Y(76) });
  for (let y = 0; y < strip.h; y++) b.data.set(strip.data.subarray(y * strip.w * 4, (y + 1) * strip.w * 4), y * b.w * 4);
  tree({ b, art: a, W }, X(3), Y(139), 92, 58, a.leaves.map(rgb), 31);
  bricks(a.brick, 0, 15.5, 76, 140);
  box(rgb('#E9DEC2'), 0, 74.6, 9, 77);
  for (let x = 7.6; x < 15; x += 2.2) { box(deep, x, 70, x + 0.7, 108); b.shape(deep, [[X(x) - 0.5, Y(70.4)], [X(x) + 0.35, Y(67.6)], [X(x) + 1.2, Y(70.4)]]); }
  for (const y of [73, 104]) box(deep, 7, y, 15, y + 0.8);

  // Yellow stock brick upstairs, and a red brick building with a cream shop next door
  bricks(a.brick, 26.5, 297, -up, 42);
  bricks(a.redBrick, 298, WIDE, -up, 46);
  // The dark gap between the two buildings, and behind the pillar at the other end
  box(rgb('#2B2C38'), 292.5, 41, 303, 141);
  box(deep, 14.5, 60, 28, 141);
  const shop = ramp(a.shopfront);
  box(shop[2], 301, 44, WIDE, 141);
  box(shop[4], 301, 44, WIDE, 46);
  box(shop[1], 301, 50, WIDE, 50.8);
  b.shape(shop, [[X(302), Y(45)], [X(308), Y(45)], [X(306.5), Y(63)], [X(303), Y(63)]]);
  box(rgb('#5E6F7E'), 312, 68, WIDE, 116);
  box(rgb('#8FA6B4'), 313.4, 87, WIDE, 115);
  for (const [x, y, x1, y1] of [[311, 67, WIDE, 68.4], [311, 85, WIDE, 87], [311, 67, 313, 118], [310, 116, WIDE, 118.4]]) box(shop[4], x, y, x1, y1);
  box(shop[1], 311, 122, WIDE, 137);
  box(shop[3], 312.4, 123.4, WIDE, 136);
  box(rgb('#2B2C38'), 296.7, -up, 297.9, 44);

  // Tall sash windows upstairs, with the curtains half drawn
  for (const [x0, x1] of [[131.5, 182], [195, 248]]) {
    const foot = 26;
    const head = Math.min(-2, foot - 58);
    box(shade, x0, head, x1, foot);
    const cuts = [x0 + 1.6, x0 + 12, x1 - 12, x1 - 1.6];
    for (let i = 0; i < 3; i++) {
      const [l, r] = [cuts[i] + 0.7, cuts[i + 1] - 0.7];
      for (let y = Math.max(0, Math.round(Y(head + 1.6) * d)); y < Math.round(Y(foot - 1.4) * d); y++) for (let x = Math.round(X(l) * d); x < Math.round(X(r) * d); x++) {
        const [px, py] = [x / d, y / d - up];
        // The sky in the glass, with a streak of light across it
        let c = step([rgb('#33425F'), rgb('#4B6287'), rgb('#6D8BB0'), rgb('#A9C2D8')], 1.1 + noise(px / 11, py / 9) * 1.3 + (Math.abs(((px + py * 0.7) % 31) - 9) < 2.4 ? 0.7 : 0), x, y);
        const near = Math.min(Math.abs(px - X(cuts[1])), Math.abs(px - X(cuts[2])));
        const fold = i === 1 ? near < 10 + Math.sin(py / 9) * 1.4 : near < 3.5;
        if (fold) c = step([rgb('#8FA3BA'), rgb('#C3CEDA'), rgb(a.curtain), WHITE], 1.2 + Math.sin(px * 1.9) * 1.1 + (noise(px / 2, py / 14) - 0.5), x, y);
        b.dot(x, y, c, 1);
      }
    }
    for (const c of cuts) { box(pillar, c - 0.7, head, c + 0.7, foot); box(light, c - 0.7, head, c - 0.3, foot); }
    box(pillar, x0, foot - 2, x1, foot - 0.6);
    box(pillar, x0 - 2, foot, x1 + 2, foot + 1.9);
    box(light, x0 - 2, foot, x1 + 2, foot + 0.5);
    box(deep, x0 - 2, foot + 1.9, x1 + 2, foot + 2.5);
    box(rgb('#4A3B2C'), x0 - 1, foot + 2.5, x1 + 1, foot + 3.6, 0.35);
  }

  // The front itself, from the lead on top of it down to the dark plinth
  const lead = rgb('#6D7386');
  box(lead, 25, 37, 296, 41);
  box(mix(lead, WHITE, 0.25), 25, 37, 296, 37.6);
  box(frame, 15, 58, 300.5, 137);
  box(steel, 27, 136.4, 293, 140);
  box(rgb('#22242E'), 27, 138.6, 293, 140);

  // Under the cornice: the name in the middle, and the number over each door
  wood(front, 15, 41, 300.5, 60);
  box(shade, 25, 44.6, 292, 46);
  for (const [x0, x1] of [[26, 60.4], [62.2, 254.6], [256.4, 289.4]]) {
    box(deep, x0, 46, x1, 56.2);
    box(navy, x0 + 0.8, 46.8, x1 - 0.8, 55.4);
    box(mix(navy, WHITE, 0.22), x0 + 0.8, 55, x1 - 0.8, 55.4);
    box(light, x0, 55.8, x1, 56.2);
  }
  for (const [x0, x1, y0, y1] of [[24, 292, 41, 43.4], [57, 259, 40.4, 44.6]]) {
    wood(pillar, x0, y0, x1, y1);
    box(light, x0, y0, x1, y0 + 0.6);
    box(shade, x0, y1 - 0.9, x1, y1);
  }
  box(light, 14, 57, 301.4, 57.7);
  wood(pillar, 14, 57.7, 301.4, 59.2);
  box(deep, 14, 59.2, 301.4, 60);
  box(deep, 27, 60, 291, 61.4, 0.45);

  // Pillars, each made up of blocks
  for (const [x0, x1] of [[15, 27], [60, 67.6], [151, 159.4], [162.2, 170], [248.6, 257], [290.4, 300.6]]) {
    wood(pillar, x0, 60, x1, 137);
    box(light, x0, 60, x0 + 0.6, 137);
    box(deep, x1 - 0.6, 60, x1, 137);
    box(deep, x1, 62, x1 + 1, 136, 0.4);
    wood(front, x0 - 0.8, 60, x1 + 0.8, 66);
    box(light, x0 - 0.8, 60.2, x1 + 0.8, 60.8);
    box(shade, x0 - 0.8, 65.4, x1 + 0.8, 66.2);
    const mid = (x0 + x1) / 2;
    b.limb([shade, frame, front, light, light], X(mid), Y(63.2), 1, X(mid), Y(63.2), 1);
    for (let y = 75.6; y < 126; y += 10) { box(shade, x0 + 0.6, y, x1 - 0.6, y + 0.6); box(light, x0 + 0.6, y + 0.6, x1 - 0.6, y + 1); }
    wood(front, x0 - 0.7, 127.4, x1 + 0.7, 137.4);
    box(light, x0 - 0.7, 127.4, x1 + 0.7, 128);
  }
  // Carved brackets at both ends, with a round white finial on each
  for (const [x, s] of [[20, 1], [295.6, -1]] as const) {
    const at = (dx: number, y: number): [number, number] => [X(x) + dx, Y(y)];
    b.shape([deep, shade, frame, front, pillar], [at(-6 * s, 36), at(5.4 * s, 38.6), at(5.4 * s, 57), at(-4 * s, 57), at(-6 * s, 50)]);
    for (let i = -1; i <= 1; i++) { b.line(deep, ...at(i * 3 - s, 41.6), ...at(i * 3 + s * 0.4, 54.6), 0.9); b.line(light, ...at(i * 3 - s + 0.9, 41.6), ...at(i * 3 + s * 0.4 + 0.9, 54.6), 0.5); }
    b.shape(pillar, [at(-7 * s, 35.6), at(6 * s, 38), at(6 * s, 40.4), at(-7 * s, 38.4)]);
    b.line(light, ...at(-7 * s, 35.8), ...at(6 * s, 38.2), 0.6);
    b.limb(ramp('#E4DDCB'), X(x) - 3.4 * s, Y(34.4), 2.9, X(x) - 3.4 * s, Y(34.4), 2.9);
    b.rect(rgb('#A79F90'), X(x) - 3.4 * s - 2, Y(36.8), 4, 0.8);
  }

  // Two open doorways, with lamplight inside
  const doorway = (x0: number, x1: number, o0: number, o1: number) => {
    panel(x0, 62.4, x1, 136, frame);
    panel(x0 + 4, 64, x1 - 4, 79);
    const mid = (o0 + o1) / 2;
    b.rect(WHITE, X(mid) - 4, Y(68), 8, 8);
    b.rect(rgb('#77808A'), X(mid) - 2.7, Y(69.3), 5.4, 5.4);
    for (let i = 0; i < 9; i++) b.rect(i % 2 ? rgb('#A9A596') : rgb('#565E68'), X(mid) - 2.4 + (i % 3) * 1.6, Y(69.7) + Math.floor(i / 3) * 1.6, 1.4, 1.4);
    for (const [l, r] of [[x0 + 1.6, o0 - 2.6], [o1 + 2.6, x1 - 1.6]]) if (r - l > 1.6) { panel(l, 84, r, 108); panel(l, 111, r, 133); }
    box(pillar, o0 - 1.8, 80.4, o1 + 1.8, 137);
    box(light, o0 - 1.8, 80.4, o1 + 1.8, 81);
    box(light, o0 - 1.8, 80.4, o0 - 1.3, 137);
    for (let y = Math.round(Y(82.4) * d); y < Math.round(Y(137.6) * d); y++) for (let x = Math.round(X(o0) * d); x < Math.round(X(o1) * d); x++) {
      const [px, py] = [x / d, y / d - up];
      const from = Math.hypot((px - X(mid)) / 1.1, (py - 93) / 1.5);
      const glow = clamp(1 - from / 13, 0, 1);
      b.dot(x, y, step([dark, mix(dark, rgb('#4A2C1C'), 0.7), rgb('#6B3F22'), mix(rgb('#A5652E'), lamp, 0.4), lamp], glow * 3.3 + noise(px / 3, py / 5) * 0.9, x, y));
    }
    // Pictures along the passage, a lamp, and the lower half of a door folded back
    for (const [dx, y] of [[-3.4, 96], [2.6, 98]]) { b.rect(rgb('#2A1A14'), X(mid) + dx - 1.2, Y(y), 2.6, 4); b.rect(rgb('#A47C48'), X(mid) + dx - 0.7, Y(y + 0.6), 1.6, 2.6); }
    b.limb(ramp('#FFE2A0'), X(mid), Y(90), 1.7, X(mid), Y(92), 1.2);
    b.rect(rgb('#FFF3CE'), X(mid) - 0.6, Y(90), 1.2, 1.6);
    box(rgb('#1C1820'), o0, 113, o1 - 1.4, 137.6);
    box(rgb('#3A2D2C'), o0, 112.4, o1 - 1.4, 113.2);
    box(rgb('#2C2429'), o0 + 1.6, 117, o1 - 3, 133);
    b.rect(rgb('#C9C2B4'), X(o1) - 1.9, Y(106.4), 0.8, 3.4);
    box(dark, o0, 82.4, o0 + 0.7, 137.6);
    // The step
    box(rgb('#B9B0A2'), o0 - 2.4, 137, o1 + 2.4, 138.4);
    box(rgb('#7A726C'), o0 - 2.4, 138.4, o1 + 2.4, 140);
  };
  doorway(28.4, 59, 40, 55);
  doorway(258.2, 289.8, 264, 281.6);

  // Wide windows: big panes along the top for the stickers, small square ones below
  const window = (x0: number, x1: number, bays: number, small: number, seed: number) => {
    const [top, rail, foot] = [65, 78, 114.4];
    box(pillar, x0 - 1.6, 63.2, x1 + 1.6, foot + 1.6);
    box(light, x0 - 1.6, 63.2, x1 + 1.6, 63.8);
    const w = (x1 - x0) / bays;
    for (let y = Math.round(Y(top) * d); y < Math.round(Y(foot) * d); y++) for (let x = Math.round(X(x0) * d); x < Math.round(X(x1) * d); x++) {
      const [px, py] = [x / d, y / d - up];
      const upper = py < rail;
      const c = upper
        ? step([rgb('#10141F'), rgb('#1B2436'), rgb('#33435C')], 0.3 + noise(px / 9, py / 5) * 1.3 + (py - top) / 26, x, y)
        : step([dark, rgb('#211A1E'), rgb('#3A2620'), rgb('#5E3A24')], 0.2 + noise(px / 5, py / 4 + seed) * 2.1, x, y);
      b.dot(x, y, c);
    }
    const [rows, cols] = [4, bays * small];
    const tall = (foot - rail - 1.6) / rows;
    for (let r = 0; r < rows; r++) {
      const base = rail + 1.6 + (r + 1) * tall - 1;
      box(rgb('#6B4128'), x0, base, x1, base + 0.6);
      for (let i = 0; i < cols; i++) {
        const at = X(x0 + ((i + 0.5) * (x1 - x0)) / cols);
        const what = hash(i + seed, r * 7 + 3);
        const g = Y(base);
        if (what > 0.86) {
          // A lamp, with its glow on whatever is near
          b.shape(lamp, [[at - 3.2, g - 6.6], [at + 3.2, g - 6.6], [at + 3.2, g], [at - 3.2, g]], undefined, 0.22);
          b.limb(ramp('#F0B450'), at, g - 4.2, 1.5, at, g - 3, 1.8);
          b.rect(rgb('#FFF6D8'), at - 0.6, g - 4.4, 1.2, 1.6);
        } else if (what > 0.22) for (const s of what > 0.6 ? [-1, 1] : [0]) {
          const tone = ['#2F8F58', '#C98A3A', '#8E3B30', '#58A06A', '#D9C9A0', '#6F4A2C'][Math.floor(hash(i * 3 + s, r + seed) * 6)];
          const t = ramp(tone);
          const x = at + s * 1.5;
          const high = 3.2 + hash(i, s + r * 5) * 1.6;
          b.rect(t[2], x - 0.9, g - high, 1.8, high);
          b.rect(t[4], x - 0.9, g - high, 0.5, high);
          b.rect(t[1], x - 0.35, g - high - 1.7, 0.8, 1.7);
          b.rect(rgb('#EFE3C4'), x - 0.6, g - high * 0.62, 1.3, 1);
        }
      }
    }
    for (let i = 1; i < cols; i++) if (i % small) box(mix(light, WHITE, 0.3), x0 + (i * (x1 - x0)) / cols - 0.25, rail, x0 + (i * (x1 - x0)) / cols + 0.25, foot);
    for (let r = 1; r < rows; r++) box(mix(light, WHITE, 0.3), x0, rail + 1.6 + r * tall - 0.25, x1, rail + 1.6 + r * tall + 0.25);
    for (let i = 0; i <= bays; i++) { const x = x0 + i * w; box(pillar, x - 1.1, top - 1, x + 1.1, foot); box(light, x - 1.1, top - 1, x - 0.6, foot); box(shade, x + 0.7, top - 1, x + 1.1, foot); }
    box(pillar, x0, rail, x1, rail + 2);
    box(light, x0, rail, x1, rail + 0.6);
    box(shade, x0, rail + 1.6, x1, rail + 2);
    box(pillar, x0 - 2.4, foot, x1 + 2.4, foot + 2.4);
    box(light, x0 - 2.4, foot, x1 + 2.4, foot + 0.6);
    box(deep, x0 - 2.4, foot + 2.4, x1 + 2.4, foot + 3);
  };
  window(70.6, 148.6, 4, 3, 5);
  window(194.4, 246.4, 2, 5, 19);
  panel(70, 120, 109, 134.6);
  panel(111, 120, 149, 134.6);
  panel(195, 120, 219.6, 134.6);
  panel(222.6, 120, 246, 134.6);
  box(deep, 230, 123, 239, 131);
  for (let y = 123.8; y < 130.6; y += 1.5) box(light, 230.6, y, 238.4, y + 0.7);

  /** A pint or a shamrock, cut out with a white edge and stuck on the glass. */
  const sticker = (x: number, y: number, pint: boolean) => {
    const [cx, cy] = [X(x), Y(y)];
    const one = (c: Rgb) => [c, c, c, c, c];
    if (pint) {
      for (const [r, c] of [[0.8, WHITE], [0, rgb('#4F9BB8')]] as const) { b.limb(one(c), cx + 3, cy - 0.8, 1.5 + r, cx + 3, cy + 1.2, 1.5 + r); b.rect(c, cx - 3.1 - r, cy - 3.8 - r, 6.2 + r * 2, 7.8 + r * 2); }
      b.rect(rgb('#F0B03C'), cx - 2.4, cy - 1.6, 4.8, 5);
      b.rect(rgb('#FFD877'), cx - 1.6, cy - 1.2, 1, 4);
      b.limb(one(WHITE), cx - 1.7, cy - 3, 1.5, cx + 1.7, cy - 3, 1.5);
      return;
    }
    for (const [r, t] of [[0.8, one(WHITE)], [0, ramp('#1FA653')]] as const) {
      b.line(t[2], cx, cy + 1, cx - 1.2, cy + 4.6, 1 + r * 1.6);
      for (const [dx, dy] of [[0, -2.5], [-2.3, 0.8], [2.3, 0.8]]) b.limb(t, cx + dx, cy + dy, 1.95 + r, cx + dx * 0.6, cy + dy * 0.6, 1.3 + r);
    }
  };
  for (const [x, pint] of [[80.3, 1], [119.4, 1], [138.9, 0], [202.6, 1], [213.4, 0], [240.6, 0]]) sticker(x, 71.4, !!pint);

  // The closed door between the windows
  box(deep, 171, 63, 190.4, 139.6);
  box(pillar, 172, 64, 189.4, 139.6);
  box(rgb('#1B2436'), 173.4, 65.6, 188, 77);
  b.shape(rgb('#33435C'), [[X(176), Y(77)], [X(180), Y(65.6)], [X(183), Y(65.6)], [X(179), Y(77)]]);
  wood(front, 173, 79.6, 188.4, 139);
  box(light, 173, 79.6, 188.4, 80.2);
  panel(175, 83, 186.4, 98);
  panel(175, 105.4, 186.4, 128.6);
  b.rect(rgb('#C9C6BC'), X(180.7) - 3, Y(100), 6, 2.6);
  b.rect(rgb('#2A2C36'), X(180.7) - 2.3, Y(100.8), 4.6, 1);
  b.limb(ramp('#D9CBA0'), X(186.4), Y(106), 0.8, X(186.4), Y(106), 0.8);
  box(rgb('#DCDACF'), 173, 131.4, 188.4, 139);
  box(WHITE, 173, 131.4, 188.4, 132);
  box(rgb('#A9A79E'), 173, 135, 188.4, 135.5);

  // Menus in frames by the end doors
  for (const x of [63.4, 253.4]) {
    b.rect(rgb('#A9AAA6'), X(x) - 4, Y(92), 8, 13);
    b.rect(rgb('#1E2B3A'), X(x) - 3.2, Y(92.8), 6.4, 11.4);
    for (let i = 0; i < 10; i++) b.rect(i % 3 ? rgb('#D5DAD6') : rgb('#6E8FA8'), X(x) - 2.6 + (i % 2) * 2.7, Y(93.6) + Math.floor(i / 2) * 2, 1.4 + hash(i, 6) * 1.2, 1.4);
  }
  // The tall board between the windows
  const mid = X(160.7);
  b.rect(rgb('#5A4632'), mid - 10, Y(83.4), 20, 35.4);
  b.rect(navy, mid - 9.2, Y(84.2), 18.4, 33.8);
  a.signs.board.forEach((line, i) => write(line, mid, Y(90 + i * 5.7 + (i ? 1.4 : 0)), 4.4, a.letters, true));
  for (const y of [92.2, 116.2]) b.rect(cream, mid - 3.4, Y(y), 6.8, 0.5);
  // Our own banner over the other window
  const [bl, br] = [X(195.6), X(238)];
  b.shape(rgb('#0E1730'), [[bl + 0.6, Y(79.2)], [br + 0.8, Y(78.4)], [br + 1, Y(100)], [bl + 0.8, Y(100.6)]], undefined, 0.5);
  b.shape(rgb('#243C86'), [[bl, Y(78.4)], [br, Y(77.6)], [br, Y(98.8)], [bl, Y(99.4)]], (u, v) => (noise(u * 5 + 3, v * 3) > 0.62 ? rgb('#1E3272') : null));
  for (const [x, y] of [[bl + 0.8, 79.4], [br - 1.6, 78.8], [bl + 0.8, 97.6], [br - 1.6, 97.2]]) b.rect(cream, x, Y(y), 0.8, 0.8);
  a.signs.banner.forEach((line, i) => write(line, bl + 14, Y(85.4 + i * 5.6), 4, '#F6F2E8'));
  const px = br - 7;
  b.shape(rgb('#5B2A1C'), [[px - 3.6, Y(82)], [px + 3.6, Y(82)], [px + 2.8, Y(96.4)], [px - 2.8, Y(96.4)]]);
  b.shape(rgb('#8A4527'), [[px - 2.6, Y(84)], [px - 1.4, Y(84)], [px - 1.2, Y(95)], [px - 2, Y(95)]]);
  b.limb([0, 1, 2, 3, 4].map(() => rgb('#F3E3C0')), px - 2.4, Y(81.6), 1.6, px + 2.4, Y(81.6), 1.6);

  // Clipped balls hanging along the front
  for (const [x, n] of [[106.8, 1], [180.6, 2], [227.6, 3], [276, 4]]) {
    const [cx, cy] = [X(x), Y(68.6)];
    b.line(rgb('#24303A'), cx, Y(58), cx, cy - 4, 0.5);
    const leaf = ramp(a.topiary);
    b.limb(leaf, cx, cy, 5, cx, cy, 5);
    for (let i = 0; i < 120; i++) {
      const [r, t] = [Math.sqrt(hash(i, n)) * 5.1, hash(i, n + 20) * 6.283];
      const [x1, y1] = [Math.cos(t) * r, Math.sin(t) * r];
      const tone = clamp(Math.floor(2.4 - (x1 + y1 * 1.3) / 3.6 + (hash(i, n + 40) - 0.5) * 1.8), 0, 4);
      b.rect(leaf[tone], cx + x1 - 0.4, cy + y1 - 0.4, 0.8, 0.8);
    }
  }

  // Paving, a chunky kerb, and the road
  const slabs = ramp(a.paving);
  const [from, kerb, road] = [139.6, 154, 161];
  for (let y = Math.round(Y(from) * d); y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const [px, py] = [x / d, y / d - up];
    if (py < kerb) {
      const v = (py - from) / (kerb - from);
      const line = [0.2, 0.52].some((r) => Math.abs(v - r) < 0.035);
      const row = v < 0.2 ? 0 : v < 0.52 ? 1 : 2;
      const lean = (px - W / 2) / (1 + v * 0.28) + row * 9;
      const joint = line || (((lean % 24) + 24) % 24) < 0.6;
      const under = clamp(1 - v * 7, 0, 0.7);
      let c = step(slabs, 2.1 + (hash(Math.floor(lean / 24), row) - 0.5) * 0.7 + (noise(px / 4, py / 1.6) - 0.5) * 1.1 - (joint ? 1.1 : 0), x, y);
      if (under > 0) c = mix(c, rgb('#4A4350'), under);
      b.dot(x, y, c);
    } else if (py < road) {
      const v = (py - kerb) / (road - kerb);
      const t = ramp(a.kerb);
      const joint = (((px - W / 2 + 6) % 28) + 28) % 28 < 0.8;
      const speck = noise(px / 1.1, py / 1.1) * 1.5;
      b.dot(x, y, joint ? t[0] : step(t, v < 0.3 ? 3 + speck * 0.6 : 1 + speck - (v > 0.86 ? 0.8 : 0), x, y));
    } else {
      const v = (py - road) / (TALL - road);
      const t = ramp(a.road);
      const dash = Math.abs(v - 0.62) < 0.045 && (((px - W / 2) % 38) + 38) % 38 < 9;
      b.dot(x, y, dash ? mix(t[2], cream, 0.55) : v < 0.09 ? mix(t[2], slabs[2], 0.6) : step(t, 1.55 + noise(px / 2.6, py / 1.2) * 1.1, x, y));
    }
  }

  // Tables and chairs in dark metal, each with its shadow on the paving
  const metal = ['#23262F', '#343944', '#4B515E', '#6A7280', '#8A93A1'].map(rgb);
  const shadow = (x: number, y: number, w: number) => b.shape(rgb('#4A4350'), [[x - w, y - 0.6], [x + w, y - 0.6], [x + w * 0.7, y + 1.2], [x - w * 1.25, y + 1.2]], undefined, 0.4);
  const chair = (x: number, y: number, s: number) => {
    shadow(x, y, 6);
    b.line(metal[1], x - 4 * s, y - 21, x - 3 * s, y - 9, 0.9);
    b.line(metal[1], x - 3 * s, y - 9, x - 5 * s, y, 0.9);
    b.line(metal[0], x + 3 * s, y - 9, x + 5 * s, y, 0.9);
    b.line(metal[0], x - 1 * s, y - 9, x + 1 * s, y - 1.4, 0.7);
    b.line(metal[1], x - 0.4 * s, y - 20.4, x - 0.2 * s, y - 9, 0.7);
    for (let i = 0; i < 4; i++) b.line(metal[i ? 2 : 3], x - 4 * s + i * 0.25 * s, y - 20.6 + i * 2.6, x - 0.4 * s, y - 20 + i * 2.6, 0.9);
    b.shape(metal[3], [[x - 3.8, y - 9.6], [x + 3.8, y - 9.6], [x + 4.4, y - 8.2], [x - 4.4, y - 8.2]]);
    b.rect(metal[1], x - 4.4, y - 8.2, 8.8, 0.7);
  };
  const table = (x: number, y: number, r: number) => {
    shadow(x, y, r);
    b.rect(metal[1], x - 0.7, y - 17, 1.4, 14);
    b.rect(metal[3], x - 0.7, y - 17, 0.5, 14);
    for (const s of [-1, 0, 1]) b.line(metal[1], x, y - 4.4, x + s * r * 0.55, y + (s ? 0 : 0.8), 1);
    for (const [dy, c, w] of [[0.9, metal[0], r], [0, metal[2], r], [-0.5, metal[4], r - 1.2]] as const) b.shape(c, Array.from({ length: 20 }, (_, i): [number, number] => [x + Math.cos(i / 3.183) * w, y - 18 + dy + Math.sin(i / 3.183) * 1.5]));
  };
  const pint = (x: number, y: number) => {
    b.shape(ramp('#D8962E'), [[x - 1.6, y - 5.4], [x + 1.6, y - 5.4], [x + 1.2, y], [x - 1.2, y]]);
    b.rect(WHITE, x - 1.6, y - 6.4, 3.2, 1.5);
  };
  const [t1, t2, t3] = [X(90), X(114), X(139)];
  chair(t1 - 11, Y(142), 1);
  table(t1 + 1, Y(142.4), 6.4);
  chair(t3 - 9, Y(142.6), 1);
  table(t3 + 1, Y(142.4), 7);
  chair(t3 + 14, Y(142.6), -1);
  table(t2, Y(145), 13);
  for (const x of [-10, 9.4]) pint(t2 + x, Y(127));
  pint(t3 + 2, Y(124.4));
  if (mascot) drawArty(b, t2, Y(127), 5.4);

  // A chalkboard on the pavement. Nobody can read the writing.
  const s = X(11);
  b.shape(rgb('#4A4350'), [[s - 14, Y(139)], [s + 13, Y(139)], [s + 9, Y(142)], [s - 16, Y(142)]], undefined, 0.45);
  b.shape(rgb('#1A1B22'), [[s - 5, Y(108)], [s - 14, Y(137)], [s - 3, Y(139)], [s + 1, Y(110)]]);
  b.shape(ramp('#6B5645'), [[s - 7, Y(106.6)], [s + 7, Y(107.4)], [s + 13, Y(139)], [s - 1, Y(141)]]);
  b.shape(rgb('#1D232E'), [[s - 5.4, Y(108.4)], [s + 6, Y(109)], [s + 11, Y(137.4)], [s + 0.4, Y(139)]]);
  for (let i = 0; i < 6; i++) for (let x = 0; x < 8; x += 0.5) {
    const y = 112.4 + i * 4.2;
    if (hash(Math.floor(x / 1.6), i) > 0.22) b.rect(rgb('#DDE3E2'), s - 4 + i * 0.95 + x, Y(y + Math.sin(x * 4 + i * 2) * 0.9 + x * 0.05), 0.6, 0.8);
  }

  write(name, X(158.4), Y(53.6), 9.4, a.letters, true);
  for (const x of [43.2, 272.9]) write(a.signs.number, X(x), Y(53.4), 7.6, a.letters, true);
}
