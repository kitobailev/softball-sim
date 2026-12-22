import squad from '../../../data/basemakers.json';
import venues from '../../../data/venues.json';
import { stage } from '../view';
import { Brush, clamp, hash, mix, noise, ramp, rgb, step, type Ramp, type Rgb } from './paint';
import { drawArty, drawPerson, lookOf, POSES } from './people';

interface PlaceArt { sky: string[]; pavement: string; glow: string; stone: string; shade: string; cat: string; stripes: string[]; front: string; frontDark: string; brick: string; gold: string; shirts: string[] }
const place = (id: string) => venues.venues.find((v) => v.id === id)!;
const artOf = (id: string) => place(id).art as unknown as PlaceArt;
const INK = rgb('#1D1C26');
const WHITE = rgb('#F6F2E8');

function evening(b: Brush, colours: string[], bottom: number) {
  const tones = colours.map(rgb);
  for (let y = 0; y < bottom * b.d; y++)
    for (let x = 0; x < b.w; x++) {
      const cloud = noise(x / b.d / 26, y / b.d / 5) * 0.7 + noise(x / b.d / 9, y / b.d / 3) * 0.3;
      b.dot(x, y, step(tones, (y / b.d / bottom) * (tones.length - 1.4) + Math.max(0, cloud - 0.55) * 6, x, y));
    }
}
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

/** One of the giant black cats, sitting with its feet at x, y. */
function cat(b: Brush, x: number, y: number, h: number, colour: string, gold: Rgb) {
  const fur = ramp(colour);
  const limb = (ax: number, az: number, ar: number, bx: number, bz: number, br: number, t: Ramp = fur) => b.limb(t, x + ax * h, y - az * h, ar * h, x + bx * h, y - bz * h, br * h);
  limb(-0.13, 0.13, 0.13, -0.1, 0.2, 0.12);
  limb(0.13, 0.13, 0.13, 0.1, 0.2, 0.12);
  limb(0, 0.2, 0.17, 0, 0.55, 0.12);
  limb(-0.06, 0.42, 0.055, -0.065, 0.04, 0.045);
  limb(0.06, 0.42, 0.055, 0.065, 0.04, 0.045);
  for (const s of [-1, 1]) b.shape(fur, [[x + s * 0.13 * h, y - 0.78 * h], [x + s * 0.115 * h, y - 0.99 * h], [x + s * 0.015 * h, y - 0.86 * h]]);
  limb(-0.02, 0.77, 0.125, 0.02, 0.77, 0.125);
  limb(0, 0.71, 0.06, 0, 0.7, 0.05);
  b.rect(gold, x - 0.105 * h, y - 0.61 * h, 0.21 * h, 0.03 * h);
  b.limb(ramp('#E9BD55'), x, y - 0.56 * h, 0.03 * h, x, y - 0.56 * h, 0.03 * h);
  for (const s of [-1, 1]) {
    b.limb(ramp('#D8E05A'), x + s * 0.035 * h, y - 0.785 * h, 0.022 * h, x + s * 0.07 * h, y - 0.795 * h, 0.018 * h);
    b.rect(INK, x + s * 0.052 * h - 0.006 * h, y - 0.81 * h, 0.012 * h, 0.04 * h);
  }
  b.rect(rgb('#C98A8A'), x - 0.012 * h, y - 0.735 * h, 0.024 * h, 0.014 * h);
}

function office(b: Brush) {
  const a = artOf('office');
  const { width: W, height: H } = stage;
  const floor = H - 38;
  const top = 46;
  const door = Math.round(W * 0.26);
  evening(b, a.sky, top + 4);
  const stone = ramp(a.stone);
  const [shade, glow] = [rgb(a.shade), rgb(a.glow)];
  const stripes = a.stripes.map(rgb);
  // The long white front
  b.rect(stone[2], 0, top, W, floor - top);
  b.rect(stone[4], 0, top, W, 1.5);
  b.rect(shade, 0, top + 12, W, 1.5);
  for (let x = 0; x < W; x += 3) b.rect(stripes[Math.floor(x / 3) % stripes.length], x, top + 9.5, 2, 2);
  // A row of cat roundels
  for (let x = door % 30; x < W; x += 30) {
    b.limb(ramp('#2F6FA8'), x, top + 5.5, 3.6, x, top + 5.5, 3.6);
    b.limb(ramp(a.cat), x, top + 6, 2, x, top + 6, 2);
    for (const s of [-1, 1]) b.rect(INK, x + s * 1.5 - 0.5, top + 3, 1, 1.6);
  }
  // Windows between striped columns
  const bay = 15;
  for (let x = (door % bay) - bay - bay / 2; x < W + bay; x += bay) {
    if (Math.abs(x + bay / 2 - door) < 24) continue;
    b.rect(rgb('#3B4058'), x + 4.5, top + 14, bay - 9, floor - top - 18);
    for (let y = top + 16, n = 0; y < floor - 8; y += 9, n++) {
      b.rect(hash(Math.round(x), n) > 0.45 ? glow : rgb('#56607E'), x + 5.3, y, bay - 10.6, 7);
      b.rect(rgb('#3B4058'), x + bay / 2 - 0.3, y, 0.6, 7);
    }
  }
  for (let x = (door % bay) - bay; x < W + bay; x += bay) {
    if (Math.abs(x - door) < 22) continue;
    b.shape(stone, [[x - 4, top + 22], [x + 4, top + 22], [x + 4.4, floor], [x - 4.4, floor]]);
    // The capital opens out like a flower
    b.shape(stone, [[x - 6, top + 14], [x + 6, top + 14], [x + 3.8, top + 25], [x - 3.8, top + 25]]);
    stripes.forEach((c, i) => b.rect(c, x - 5.4 + i * 0.4, top + 15.5 + i * 2, 10.8 - i * 0.8, 1));
    b.rect(stripes[0], x - 4.3, floor - 9, 8.6, 1.2);
    b.rect(stripes[2], x - 4.3, floor - 6.5, 8.6, 1.2);
  }
  // The way in
  b.rect(stone[3], door - 24, top + 13, 48, floor - top - 13);
  b.rect(stripes[1], door - 24, top + 16, 48, 1.4);
  b.rect(stripes[0], door - 24, top + 18.6, 48, 1.4);
  b.rect(INK, door - 14, top + 26, 28, floor - top - 26);
  b.rect(glow, door - 12.5, top + 28, 25, floor - top - 28);
  for (const x of [-12.5, -4.3, 3.7, 11.7]) b.rect(rgb('#6B4A2C'), door + x, top + 28, 0.9, floor - top - 28);
  b.rect(rgb('#6B4A2C'), door - 12.5, top + 42, 25, 1);
  pavement(b, a.pavement, floor, a.glow);
  for (let i = 0; i < 3; i++) b.shape(ramp(a.stone)[3 - i], [[door - 18 - i * 3, floor + i * 2.6], [door + 18 + i * 3, floor + i * 2.6], [door + 19.5 + i * 3, floor + 2.6 + i * 2.6], [door - 19.5 - i * 3, floor + 2.6 + i * 2.6]]);
  for (const s of [-1, 1]) {
    const x = door + s * 36;
    b.shape(rgb('#181A2C'), [[x - 14, floor + 13], [x + 13, floor + 13], [x - 6, floor + 18], [x - 34, floor + 18]], undefined, 0.35);
    b.rect(shade, x - 13, floor + 3, 26, 10);
    b.shape(ramp(a.stone), [[x - 13.5, floor + 2], [x + 13.5, floor + 2], [x + 13.5, floor + 5], [x - 13.5, floor + 5]]);
    b.rect(stripes[0], x - 13, floor + 8, 26, 1);
    cat(b, x, floor + 3, 68, a.cat, rgb('#E9BD55'));
  }
  // Someone is ready for softball
  drawPerson(b, door + 4, floor + 14, 5, POSES.stand, squad.kit.home, lookOf('anyone'));
  drawArty(b, door - 9, floor + 14, 6);
}

function pub(b: Brush, write: (text: string, x: number, y: number, size: number, colour: string) => void) {
  const a = artOf('pub');
  const { width: W, height: H } = stage;
  const floor = H - 34;
  const board = 54;
  evening(b, a.sky, 14);
  const brick = ramp(a.brick);
  const { d } = b;
  for (let y = Math.round(6 * d); y < board * d; y++) for (let x = 0; x < b.w; x++) {
    const row = Math.floor(y / d / 2.2);
    const joint = (y / d) % 2.2 < 0.5 || (x / d + (row % 2) * 2.5) % 5 < 0.5;
    b.dot(x, y, joint ? brick[1] : step(brick, 1.4 + hash(Math.floor((x / d + (row % 2) * 2.5) / 5), row) * 1.4, x, y));
  }
  b.rect(brick[0], 0, 5, W, 2);
  const [glow, gold] = [rgb(a.glow), rgb(a.gold)];
  for (let x = W / 2 - 40 * Math.ceil(W / 80); x < W; x += 40) {
    b.rect(WHITE, x + 10, 14, 20, 29);
    for (const [dx, dy] of [[1.5, 1.5], [10.5, 1.5], [1.5, 15], [10.5, 15]]) b.rect(hash(Math.round(x), 3) > 0.4 ? glow : rgb('#4B5470'), x + 10 + dx, 14 + dy, 8, 12.3);
    b.rect(brick[3], x + 8, 43, 24, 2.4);
  }
  // The green front
  const green = ramp(a.front);
  const dark = ramp(a.frontDark);
  b.rect(green[2], 0, board, W, floor - board);
  b.rect(dark[2], 0, board, W, 17);
  b.rect(gold, 0, board + 1.4, W, 0.7);
  b.rect(gold, 0, board + 15, W, 0.7);
  b.rect(green[4], 0, board - 1.6, W, 1.8);
  const middle = W / 2;
  const windows: [number, number][] = [[middle - 158, 58], [middle - 88, 58], [middle + 30, 58], [middle + 100, 58]];
  for (const [x, w] of [...windows, [middle - 228, 58], [middle + 170, 58]] as [number, number][]) {
    b.rect(dark[1], x - 1.5, board + 22.5, w + 3, 47);
    // A warm room inside, brighter near the top
    for (let y = 0; y < 44; y += 0.5) b.rect(mix(glow, rgb('#8A4A24'), clamp(y / 52, 0, 1)), x, board + 24 + y, w, 0.5);
    b.rect(rgb('#5A3422'), x, board + 57, w, 11);
    b.rect(rgb('#7A4A2C'), x, board + 56, w, 1.4);
  }
  // Shirts on the walls
  windows.forEach(([x], n) => {
    if (n === 1) return;
    for (let i = 0; i < 3; i++) {
      const t = ramp(a.shirts[(n * 3 + i) % a.shirts.length]);
      const [sx, sy] = [x + 11 + i * 18, board + 30];
      b.shape(t, [[sx - 3.5, sy], [sx + 3.5, sy], [sx + 7, sy + 4], [sx + 5, sy + 6.6], [sx + 3.7, sy + 5.4], [sx + 3.7, sy + 13], [sx - 3.7, sy + 13], [sx - 3.7, sy + 5.4], [sx - 5, sy + 6.6], [sx - 7, sy + 4]]);
      b.rect(mix(t[2], WHITE, 0.7), sx - 1, sy + 5, 2, 4.5);
    }
  });
  // Darts
  const [dx, dy] = [windows[1][0] + 29, board + 39];
  for (const [r, c] of [[10, '#1D1C26'], [8.2, '#E8DDBE'], [6.3, '#C5393A'], [5.2, '#E8DDBE'], [3, '#2F7A4A'], [1.4, '#C5393A']] as const) b.limb([0, 1, 2, 3, 4].map(() => rgb(c)), dx, dy, r, dx, dy, r);
  for (let i = 0; i < 10; i++) b.line(INK, dx, dy, dx + Math.cos(i * 0.628) * 8, dy + Math.sin(i * 0.628) * 8, 0.35, 0.8);
  b.line(gold, dx + 1, dy - 1, dx + 5, dy - 4, 0.7);
  // Regulars
  [[0, 12], [0, 40], [2, 22], [3, 14], [3, 42], [1, 10]].forEach(([n, x], i) => drawPerson(b, windows[n][0] + x, board + 75, 5.4, POSES.stand, { body: a.shirts[(i + 2) % 5], pinstripe: a.shirts[(i + 2) % 5], sleeves: a.shirts[(i + 2) % 5], shoulders: a.shirts[(i + 2) % 5] }, lookOf(`regular-${i}`)));
  for (const [x, w] of [...windows, [middle - 228, 58], [middle + 170, 58]] as [number, number][]) {
    b.rect(green[2], x - 1.5, board + 68, w + 3, floor - board - 68);
    b.rect(dark[1], x + 3, board + 73, w - 6, 13);
    b.rect(green[3], x + 4, board + 74, w - 8, 11);
    for (const f of [1 / 3, 2 / 3]) b.rect(dark[2], x + w * f - 0.6, board + 24, 1.2, 44);
    b.rect(green[4], x - 2.5, board + 67, w + 5, 1.6);
  }
  // Door
  b.rect(dark[1], middle - 17, board + 20, 34, floor - board - 20);
  b.rect(green[1], middle - 14, board + 23, 28, floor - board - 23);
  for (const s of [-1, 1]) {
    b.rect(glow, middle + (s < 0 ? -12 : 2), board + 27, 10, 28);
    b.rect(dark[2], middle + (s < 0 ? -12 : 2), board + 60, 10, 22);
    b.rect(gold, middle + s * 1.6 - 0.5, board + 50, 1, 7);
  }
  for (const x of [middle - 95, middle - 24, middle + 24, middle + 95, middle - 165, middle + 165]) b.shape(green, [[x - 3, board + 17], [x + 3, board + 17], [x + 3, floor], [x - 3, floor]]);
  // Hanging baskets
  for (const x of [middle - 95, middle - 24, middle + 24, middle + 95]) {
    b.line(INK, x, board + 17, x, board + 24, 0.4);
    b.limb(ramp('#3E6B34'), x - 3, board + 28, 4, x + 3, board + 28, 4);
    for (let i = 0; i < 16; i++) b.rect(rgb(['#E85A6B', '#F2C75C', '#F6F2E8', '#B565C2'][i % 4]), x - 7 + hash(i, x | 0) * 13, board + 24 + hash(i + 40, x | 0) * 8, 1.3, 1.3);
  }
  pavement(b, a.pavement, floor, a.glow);
  // The team's table outside
  const [tx, ty] = [middle - 62, floor + 20];
  b.shape(rgb('#181A2C'), [[tx - 30, ty], [tx + 30, ty], [tx + 20, ty + 4], [tx - 40, ty + 4]], undefined, 0.4);
  for (const s of [-1, 1]) b.shape(ramp('#7A4F2E'), [[tx + s * 18 - 1.5, ty - 14], [tx + s * 18 + 1.5, ty - 14], [tx + s * 23 + 1.5, ty + 1], [tx + s * 23 - 1.5, ty + 1]]);
  b.shape(ramp('#A9744A'), [[tx - 27, ty - 17], [tx + 27, ty - 17], [tx + 29, ty - 13], [tx - 29, ty - 13]]);
  for (const x of [-19, -12, 13, 20]) {
    b.shape(ramp('#C98A2C'), [[tx + x - 2, ty - 24], [tx + x + 2, ty - 24], [tx + x + 1.6, ty - 16], [tx + x - 1.6, ty - 16]]);
    b.rect(WHITE, tx + x - 2, ty - 25.4, 4, 1.8);
  }
  drawArty(b, tx, ty - 16, 7.5);
  // Lights along the front
  for (let x = 4; x < W; x += 11) {
    const y = board - 6 + Math.sin(((x % 44) / 44) * Math.PI) * 5;
    b.line(INK, x, y - 1, x + 11, board - 7 + Math.sin((((x + 11) % 44) / 44) * Math.PI) * 5, 0.4, 0.7);
    b.limb(ramp('#FFE9A8'), x, y, 1.2, x, y, 1.2);
  }
  write(place('pub').name, middle, board + 11.6, 8, a.gold);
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
