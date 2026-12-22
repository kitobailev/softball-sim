import squad from '../../../data/basemakers.json';
import venues from '../../../data/venues.json';
import { stage } from '../view';
import { Brush, clamp, hash, mix, noise, ramp, rgb, step } from './paint';
import { sky, tree } from './parks';
import { drawArty, drawPerson, lookOf, POSES } from './people';

interface PlaceArt { sky: string[]; sun: { x: number; up: number }; leaves: string[]; pavement: string; glow: string; stone: string; shade: string; cat: string; stripes: string[]; bays: string; blue: string; front: string; brick: string; gold: string; flowers: string[]; shirts: string[] }
const place = (id: string) => venues.venues.find((v) => v.id === id)!;
const artOf = (id: string) => place(id).art as unknown as PlaceArt;
const INK = rgb('#1D1C26');
const WHITE = rgb('#F6F2E8');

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

/** Egyptian art deco: white columns with painted papyrus feet and blue heads, between dark metal windows. */
function office(b: Brush) {
  const a = artOf('office');
  const { width: W, height: H } = stage;
  const floor = H - 36;
  const top = 45;
  const door = Math.round(W * 0.26);
  sky({ b, art: a, W, hor: top + 12 });
  const stone = ramp(a.stone);
  const [shade, glow, bay, frame, blue] = [rgb(a.shade), rgb(a.glow), rgb(a.bays), rgb('#3E5A55'), rgb(a.blue)];
  const [red, blueStripe, green, gold] = a.stripes.map(rgb);
  // The cornice curves out over the front, striped red and blue
  b.rect(stone[4], 0, top, W, 1.4);
  for (let x = 0, n = 0; x < W; x += 2, n++) b.shape([red, stone[4], blueStripe, stone[4]][n % 4], [[x, top + 1.4], [x + 2, top + 1.4], [x + 2, top + 6], [x, top + 6]]);
  b.rect(shade, 0, top + 5.6, W, 1);
  b.rect(stone[3], 0, top + 6.6, W, floor - top - 6.6);
  for (let x = 0; x < W; x += 1.6) b.rect(x % 3.2 < 1.6 ? red : blueStripe, x, top + 8, 0.8, 0.9);
  const pitch = 23;
  const first = (door % pitch) - pitch * 1.5;
  // Windows
  for (let x = first; x < W + pitch; x += pitch) {
    b.rect(bay, x + 4, top + 20, pitch - 8, floor - top - 26);
    for (let y = top + 21.5, n = 0; y < floor - 14; y += 14.2, n++) {
      const [l, w] = [x + 5.6, pitch - 11.2];
      const on = hash(Math.round(x), n) > 0.42;
      for (let v = 0; v < 10; v += 0.5) b.rect(on ? mix(glow, rgb('#E39A56'), v / 14) : mix(rgb('#8FA8B8'), rgb('#4B6470'), v / 10), l, y + v, w, 0.5);
      for (let i = 0; i <= 4; i++) b.rect(frame, l + (w * i) / 4 - 0.25, y, 0.5, 10);
      for (const v of [0, 3.2, 6.5, 9.7]) b.rect(frame, l, y + v, w, 0.5);
    }
    // The black cat roundels
    const m = x + pitch;
    b.limb(ramp('#E7D6B2'), m, top + 14, 3.9, m, top + 14, 3.9);
    b.limb(ramp(a.cat), m, top + 14.6, 2.3, m, top + 14.6, 2.3);
    for (const s of [-1, 1]) {
      b.shape(rgb(a.cat), [[m + s * 2.3, top + 14], [m + s * 1.9, top + 11], [m + s * 0.3, top + 12.6]]);
      b.rect(gold, m + s * 0.95 - 0.3, top + 14, 0.6, 0.6);
    }
  }
  // Columns
  for (let x = first; x < W + pitch; x += pitch) {
    const m = x;
    if (Math.abs(m - door) < 20) continue;
    const y0 = top + 20;
    const y1 = floor - 5;
    b.shape(rgb('#181A2C'), [[m + 5, y0], [m + 7.5, y0], [m + 7.5, y1], [m + 5, y1]], undefined, 0.28);
    b.shape(stone, [[m - 4.6, y0 + 16], [m + 4.6, y0 + 16], [m + 5.2, y1], [m - 5.2, y1]], (u, _v, t) => (Math.abs((u * 2.5) % 1) < 0.16 ? stone[Math.max(0, t - 1)] : null));
    // Blue bell of petals
    const bell = ramp(a.blue);
    b.shape(bell, [[m - 5.4, y0], [m + 5.4, y0], [m + 6, y0 + 9], [m + 4.6, y0 + 12], [m - 4.6, y0 + 12], [m - 6, y0 + 9]], (u, _v, t) => (Math.abs((u * 2) % 1) < 0.14 ? bell[Math.max(0, t - 1)] : null));
    for (let i = -2; i <= 2; i++) b.shape(i % 2 ? green : red, [[m + i * 2.2 - 1.1, y0 + 12], [m + i * 2.2, y0 + 8], [m + i * 2.2 + 1.1, y0 + 12]]);
    [red, green, stone[4], red].forEach((c, i) => b.rect(c, m - 4.8, y0 + 12 + i * 1.1, 9.6, 1.1));
    for (let i = -2; i <= 2; i++) b.rect(i % 2 ? red : blue, m + i * 1.9 - 0.6, y0 + 16.4, 1.2, 6);
    // Painted leaves at the foot
    for (const [i, tall] of [[-2, 13], [2, 13], [-1, 17], [1, 17], [0, 20]]) {
      const l = m + i * 2.2;
      for (const [c, w, h] of [[green, 2, 1], [red, 1.25, 0.8], [blue, 0.6, 0.6]] as const) b.shape(c, [[l - w, y1 - 3], [l - w * 0.85, y1 - 3 - tall * h * 0.5], [l, y1 - 3 - tall * h], [l + w * 0.85, y1 - 3 - tall * h * 0.5], [l + w, y1 - 3]]);
    }
    b.rect(stone[4], m - 5.6, y1 - 3, 11.2, 3);
    b.rect(red, m - 5.6, y1 - 2.2, 11.2, 0.9);
    b.rect(stone[2], m - 6.6, y1, 13.2, 6);
    b.rect(stone[4], m - 6.6, y1, 13.2, 0.8);
  }
  // The way in, framed in white with a twisted rope moulding
  b.rect(stone[2], door - 18, top + 22, 36, floor - top - 22);
  b.rect(stone[4], door - 20, top + 20, 40, 4.5);
  for (let x = -19; x < 19; x += 2) b.rect(x % 4 ? blueStripe : red, door + x, top + 25.2, 1.1, 1.2);
  for (const side of [-1, 1]) for (let y = top + 28; y < floor; y += 2) b.rect(y % 4 < 2 ? shade : stone[4], door + side * 14.5 - 0.8, y, 1.6, 1.2);
  b.rect(INK, door - 12.5, top + 29, 25, floor - top - 29);
  for (let y = top + 30; y < floor; y += 0.5) b.rect(mix(glow, rgb('#D98A4C'), (y - top - 30) / (floor - top - 20)), door - 11.5, y, 23, 0.5);
  for (const x of [-11.5, -4.2, 3.4, 10.7]) b.rect(frame, door + x, top + 30, 0.8, floor - top - 30);
  b.rect(frame, door - 11.5, top + 43, 23, 0.9);
  pavement(b, a.pavement, floor, a.glow);
  for (let i = 0; i < 3; i++) b.shape(stone[3 - i], [[door - 16 - i * 2.5, floor + i * 2.2], [door + 16 + i * 2.5, floor + i * 2.2], [door + 17 + i * 2.5, floor + 2.2 + i * 2.2], [door - 17 - i * 2.5, floor + 2.2 + i * 2.2]]);
  for (const s of [-1, 1]) {
    const x = door + s * 33;
    b.shape(rgb('#181A2C'), [[x - 13, floor + 14], [x + 13, floor + 14], [x - 4, floor + 20], [x - 34, floor + 20]], undefined, 0.35);
    b.shape(ramp('#2B2A33'), [[x - 12, floor - 2], [x + 12, floor - 2], [x + 12.6, floor + 14], [x - 12.6, floor + 14]]);
    b.rect(rgb('#5A5764'), x - 12.4, floor - 2.4, 24.8, 0.9);
    b.rect(rgb('#5A5764'), x + 5, floor + 3, 5, 0.6);
    cat(b, x, floor - 2, 66, a.cat, '#9FB4D8');
  }
  // Someone is ready for softball
  drawPerson(b, door + 5, floor + 15, 5, POSES.stand, squad.kit.home, lookOf('anyone'));
  drawArty(b, door - 8, floor + 15, 6);
  // A plane tree at the kerb
  tree({ b, art: a, W }, W + 6, floor + 10, 128, 104, a.leaves.map(rgb), 77);
}

/** A two-storey London pub in yellow brick, with a dark green front and far too many flowers. */
function pub(b: Brush, write: (text: string, x: number, y: number, size: number, colour: string) => void) {
  const a = artOf('pub');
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
  drawArty(b, tx, ty - 16.4, 7);
  // Blackboard
  const sign = left + 14;
  b.shape(ramp('#7A4F2E'), [[sign - 7, floor + 1], [sign + 7, floor + 1], [sign + 8.5, floor + 19], [sign - 8.5, floor + 19]]);
  b.shape(rgb('#26302F'), [[sign - 5.6, floor + 2.4], [sign + 5.6, floor + 2.4], [sign + 6.8, floor + 16.5], [sign - 6.8, floor + 16.5]]);
  for (const [y, w] of [[5, 7], [8, 9], [11, 6], [13.6, 8]]) b.rect(rgb('#E9E2D0'), sign - w / 2, floor + y, w, 0.8);
  tree({ b, art: a, W }, -4, floor + 6, 134, 92, a.leaves.map(rgb), 31);
  write(place('pub').name, middle + 8, board + 9.6, 7, a.gold);
}

/** A picture of a place, filling the screen behind a menu. Redrawn if the phone is turned. */
export function backdrop(id: 'office' | 'pub'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = 'backdrop';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', place(id).name);
  const paint = () => {
    const b = new Brush(stage.width, stage.height, stage.detail);
    canvas.width = b.w;
    canvas.height = b.h;
    const c = canvas.getContext('2d')!;
    const words: (() => void)[] = [];
    const write = (text: string, x: number, y: number, size: number, colour: string) =>
      words.push(() => {
        const { d } = b;
        c.font = `${Math.round(size * d)}px 'Press Start 2P'`;
        c.textAlign = 'center';
        c.fillStyle = '#1D1C26';
        c.fillText(text, Math.round((x + 0.6) * d), Math.round((y + 0.8) * d));
        c.fillStyle = colour;
        c.fillText(text, Math.round(x * d), Math.round(y * d));
      });
    if (id === 'office') office(b);
    else pub(b, write);
    b.to(c);
    void document.fonts.load("8px 'Press Start 2P'").then(() => words.forEach((w) => w()));
  };
  paint();
  const again = () => (canvas.isConnected ? paint() : removeEventListener('stagechange', again));
  addEventListener('stagechange', again);
  return canvas;
}
