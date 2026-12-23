/** Drawing tools for the pixel art. Everything is drawn in code, so it stays sharp at any size. No browser needed. */
export type Rgb = readonly [number, number, number];
/** Five tones, from shade to sunlight. */
export type Ramp = readonly Rgb[];
/** Changes the colour of a pixel. u runs -1 to 1 across the shape, v from 0 to 1 along it. */
export type Pattern = (u: number, v: number, tone: number) => Rgb | null;

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const parsed = new Map<string, Rgb>();
export function rgb(hex: string): Rgb {
  let c = parsed.get(hex);
  if (!c) parsed.set(hex, (c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb));
  return c;
}
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const SHADE = rgb('#262238');
const LIGHT = rgb('#FFD68C');
const ramps = new Map<string, Ramp>();
export function ramp(hex: string): Ramp {
  let r = ramps.get(hex);
  const c = rgb(hex);
  if (!r) ramps.set(hex, (r = [mix(c, SHADE, 0.55), mix(c, SHADE, 0.28), c, mix(c, LIGHT, 0.22), mix(c, LIGHT, 0.46)]));
  return r;
}

// Dithering and noise
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const bayer = (x: number, y: number) => B4[((y & 3) << 2) | (x & 3)];
export function hash(x: number, y: number) {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
const table = new Float32Array(65536);
for (let i = 0; i < 65536; i++) table[i] = hash(i & 255, i >> 8);
/** Smooth noise from 0 to 1. Looked up from a table, because it is used for every pixel. */
export function noise(x: number, y: number) {
  const a = Math.floor(x);
  const b = Math.floor(y);
  let u = x - a;
  let v = y - b;
  u *= u * (3 - 2 * u);
  v *= v * (3 - 2 * v);
  const i = a & 255;
  const i1 = (a + 1) & 255;
  const j = (b & 255) << 8;
  const j1 = ((b + 1) & 255) << 8;
  const top = table[j | i] + (table[j | i1] - table[j | i]) * u;
  return top + (table[j1 | i] + (table[j1 | i1] - table[j1 | i]) * u - top) * v;
}
/** Picks a colour part way along a list, dithering between neighbours. */
export function step(list: readonly Rgb[], t: number, x: number, y: number): Rgb {
  const c = clamp(t, 0, list.length - 1.001);
  const i = Math.floor(c);
  return list[i + (c - i > bayer(x, y) ? 1 : 0)];
}

/** A picture being drawn. Positions are in game pixels; `d` is how many art pixels fit in one. */
export class Brush {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8ClampedArray;
  constructor(width: number, height: number, readonly d = 1) {
    this.w = Math.max(1, Math.round(width * d));
    this.h = Math.max(1, Math.round(height * d));
    this.data = new Uint8ClampedArray(this.w * this.h * 4);
  }
  /** One art pixel. */
  dot(x: number, y: number, c: Rgb, a = 1) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    const p = this.data;
    if (a < 1) c = mix([p[i], p[i + 1], p[i + 2]], c, a);
    p[i] = c[0];
    p[i + 1] = c[1];
    p[i + 2] = c[2];
    p[i + 3] = 255;
  }
  rect(c: Rgb, x: number, y: number, w: number, h: number, a = 1) {
    const { d } = this;
    const l = Math.round(x * d);
    const t = Math.round(y * d);
    const r = Math.max(l + 1, Math.round((x + w) * d));
    const b = Math.max(t + 1, Math.round((y + h) * d));
    for (let j = t; j < b; j++) for (let i = l; i < r; i++) this.dot(i, j, c, a);
  }
  private tone(nx: number, ny: number, x: number, y: number) {
    return clamp(Math.floor(2.05 + nx * 1.7 - ny * 0.9 + (bayer(x, y) - 0.5) * 0.8), 0, 4);
  }
  /** A rounded limb from a to b, lit from the right. Same point twice makes a ball. */
  limb(t: Ramp, ax: number, ay: number, ar: number, bx: number, by: number, br: number, pattern?: Pattern) {
    const { d } = this;
    [ax, ay, ar, bx, by, br] = [ax * d, ay * d, Math.max(0.6, ar * d), bx * d, by * d, Math.max(0.6, br * d)];
    const dx = bx - ax;
    const dy = by - ay;
    const len = dx * dx + dy * dy || 1;
    const R = Math.max(ar, br);
    const top = Math.max(0, Math.floor(Math.min(ay, by) - R));
    const bottom = Math.min(this.h - 1, Math.ceil(Math.max(ay, by) + R));
    const right = Math.min(this.w - 1, Math.ceil(Math.max(ax, bx) + R));
    for (let y = top; y <= bottom; y++)
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - R)); x <= right; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const v = clamp(((px - ax) * dx + (py - ay) * dy) / len, 0, 1);
        const r = ar + (br - ar) * v;
        const nx = (px - ax - dx * v) / r;
        const ny = (py - ay - dy * v) / r;
        if (nx * nx + ny * ny > 1) continue;
        const tone = this.tone(nx, ny, x, y);
        this.dot(x, y, pattern?.(nx, v, tone) ?? t[tone]);
      }
  }
  /** A filled shape. Lit like a barrel unless flat. */
  shape(t: Ramp | Rgb, pts: readonly (readonly [number, number])[], pattern?: Pattern, a = 1) {
    const { d } = this;
    const flat = typeof t[0] === 'number';
    const ys = pts.map((p) => p[1] * d);
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    for (let y = Math.max(0, Math.floor(top)); y <= Math.min(this.h - 1, Math.ceil(bottom)); y++) {
      const cuts: number[] = [];
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length];
        const [y1, y2] = [p[1] * d, q[1] * d];
        if (y1 > y + 0.5 !== y2 > y + 0.5) cuts.push((p[0] + ((q[0] - p[0]) * (y + 0.5 - y1)) / (y2 - y1)) * d);
      });
      cuts.sort((m, n) => m - n);
      for (let k = 0; k + 1 < cuts.length; k += 2) {
        const [l, r] = [Math.round(cuts[k]), Math.round(cuts[k + 1])];
        for (let x = l; x < r; x++) {
          const u = ((x + 0.5 - l) / (r - l)) * 2 - 1;
          const tone = flat ? 2 : this.tone(u * 0.9, 0.1, x, y);
          this.dot(x, y, pattern?.(u, (y + 0.5 - top) / (bottom - top), tone) ?? (flat ? (t as Rgb) : (t as Ramp)[tone]), a);
        }
      }
    }
  }
  /** A thin line. */
  line(c: Rgb, x1: number, y1: number, x2: number, y2: number, width = 0.5, a = 1) {
    const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) * this.d) + 1;
    const w = Math.max(1, Math.round(width * this.d));
    let last = '';
    for (let i = 0; i <= n; i++) {
      const x = Math.round((x1 + ((x2 - x1) * i) / n) * this.d - w / 2);
      const y = Math.round((y1 + ((y2 - y1) * i) / n) * this.d - w / 2);
      if (`${x},${y}` === last) continue;
      last = `${x},${y}`;
      for (let j = 0; j < w; j++) for (let k = 0; k < w; k++) this.dot(x + k, y + j, c, a);
    }
  }
  /** A dark edge around everything drawn so far, tinted by what it surrounds. */
  outline() {
    const { w, h, data } = this;
    const solid = new Uint8Array(w * h);
    for (let i = 0; i < solid.length; i++) solid[i] = data[i * 4 + 3] ? 1 : 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (solid[i]) continue;
        const n = x > 0 && solid[i - 1] ? i - 1 : x < w - 1 && solid[i + 1] ? i + 1 : y > 0 && solid[i - w] ? i - w : y < h - 1 && solid[i + w] ? i + w : -1;
        if (n >= 0) this.dot(x, y, mix([data[n * 4], data[n * 4 + 1], data[n * 4 + 2]], SHADE, 0.78));
      }
  }
  to(c: CanvasRenderingContext2D) {
    c.putImageData(new ImageData(this.data as Uint8ClampedArray<ArrayBuffer>, this.w, this.h), 0, 0);
  }
}
