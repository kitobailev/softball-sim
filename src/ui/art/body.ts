/**
 * Draws a surface in three dimensions with one light, straight into a Brush. Everything is worked out here
 * in plain numbers, so it needs no graphics card, no pictures and no browser.
 *
 * x runs right across the picture, y away from the viewer and z up, all in feet.
 */
import { clamp, mix, rgb, type Brush, type Rgb } from './paint';

export type Vec = readonly [number, number, number];
export const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const long = (a: Vec) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Vec): Vec => scale(a, 1 / (long(a) || 1));
export const lerp = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** The part of a that is square to n, made one foot long. */
export const square = (a: Vec, n: Vec): Vec => unit(add(a, n, -dot(a, n)));

/** Where the middle joint goes, such as a knee, for a limb that reaches from one end to the other. */
export function joint(from: Vec, to: Vec, upper: number, lower: number, bend: Vec): { mid: Vec; end: Vec } {
  const way = sub(to, from);
  const far = clamp(long(way), Math.abs(upper - lower) + 0.02, upper + lower - 0.012);
  const n = unit(way);
  const along = (upper ** 2 - lower ** 2 + far ** 2) / (2 * far);
  const out = Math.sqrt(Math.max(0, upper ** 2 - along ** 2));
  return { mid: add(add(from, n, along), square(bend, n), out), end: add(from, n, far) };
}

/** The colour at a spot on a surface, or null for a gap. u and v run from 0 to 1. */
export type Paint = (u: number, v: number) => Rgb | null;
/** Which way the sun is: across, away and up. */
export interface Light {
  sun: Vec;
  /** How bright the edge on the sunny side is. 1 is usual. */
  rim?: number;
}
export const DAYLIGHT: Light = { sun: unit([0.72, -0.45, 0.85]) };

interface Mesh {
  pos: Float64Array;
  nor: Float64Array;
  nu: number;
  nv: number;
  paint: Paint;
  gloss: number;
  /** Whether the paint leaves parts of it out. */
  gaps: boolean;
}
const SHADE = rgb('#231F3A');
const GLOW = rgb('#FFD894');
const TONES = 13;
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

/** Collects surfaces, then paints them all at once, nearest in front. */
export class Body {
  private meshes: Mesh[] = [];
  /** fine is art pixels to the foot. Small figures are built from fewer pieces. */
  constructor(readonly fine: number) {}
  /** Where the next surfaces go: everything is made this much bigger, then moved. */
  place = { at: [0, 0, 0] as Vec, size: 1 };

  /** A curved sheet. f gives the place in feet for u and v from 0 to 1. */
  surface(nu: number, nv: number, f: (u: number, v: number) => Vec, paint: Paint | Rgb, gloss = 0, gaps = false) {
    const k = this.fine > 24 ? 1 : this.fine > 14 ? 0.7 : 0.45;
    nu = Math.max(6, Math.round(nu * k));
    nv = Math.max(2, Math.round(nv * k));
    const pos = new Float64Array((nu + 1) * (nv + 1) * 3);
    const nor = new Float64Array(pos.length);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.set(add(this.place.at, f(i / nu, j / nv), this.place.size), (j * (nu + 1) + i) * 3);
    const at = (i: number, j: number): Vec => {
      const o = (j * (nu + 1) + i) * 3;
      return [pos[o], pos[o + 1], pos[o + 2]];
    };
    const closed = long(sub(at(0, nv >> 1), at(nu, nv >> 1))) < 1e-6;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const l = i ? i - 1 : closed ? nu - 1 : 0;
      const r = i < nu ? i + 1 : closed ? 1 : nu;
      const across = sub(at(r, j), at(l, j));
      const down = sub(at(i, Math.min(nv, j + 1)), at(i, Math.max(0, j - 1)));
      nor.set(unit(cross(down, across)), (j * (nu + 1) + i) * 3);
    }
    this.meshes.push({ pos, nor, nu, nv, paint: typeof paint === 'function' ? paint : () => paint, gloss, gaps });
  }

  /**
   * A limb through some points, each with a thickness. The curve through them is smooth, so joints bend instead of folding.
   * front is the way round that u = 0 faces. bulge pushes the middle of a ring forwards.
   */
  tube(stops: { at: Vec; r: number; flat?: number; bulge?: number }[], front: Vec, paint: Paint | Rgb, o: { ends?: [boolean, boolean]; round?: number; along?: number; folds?: (angle: number, v: number) => number; gloss?: number } = {}) {
    const n = stops.length - 1;
    const curve = <T,>(v: number, get: (i: number) => T, blend: (a: T, b: T, c: T, d: T, t: number) => T) => {
      const s = clamp(v, 0, 1) * n;
      const i = Math.min(n - 1, Math.floor(s));
      return blend(get(Math.max(0, i - 1)), get(i), get(i + 1), get(Math.min(n, i + 2)), s - i);
    };
    // A gentle curve, tight enough that it never swings wide of the joints
    const num = (a: number, b: number, c: number, d: number, t: number) => {
      const [m, k] = [(c - a) * 0.4, (d - b) * 0.4];
      return ((2 * t ** 3 - 3 * t ** 2 + 1) * b) + ((t ** 3 - 2 * t ** 2 + t) * m) + ((-2 * t ** 3 + 3 * t ** 2) * c) + ((t ** 3 - t ** 2) * k);
    };
    const place = (v: number) => curve<Vec>(v, (i) => stops[i].at, (a, b, c, d, t) => [num(a[0], b[0], c[0], d[0], t), num(a[1], b[1], c[1], d[1], t), num(a[2], b[2], c[2], d[2], t)]);
    const size = (v: number, key: 'r' | 'flat' | 'bulge', usual: number) => curve(v, (i) => stops[i][key] ?? usual, num);
    const [headed, tailed] = o.ends ?? [true, true];
    const rows = (o.along ?? 6) * n + 4;
    const cap = 2 / rows;
    const ring = (v: number) => {
      // The first and last couple of rows close the ends off, like a dome.
      const inner = clamp((v - cap) / (1 - 2 * cap), 0, 1);
      const close = v < cap ? (headed ? Math.sin((v / cap) * Math.PI * 0.5) : 1) : v > 1 - cap ? (tailed ? Math.sin(((1 - v) / cap) * Math.PI * 0.5) : 1) : 1;
      const out = v < cap ? (headed ? Math.cos((v / cap) * Math.PI * 0.5) : 0) : v > 1 - cap ? (tailed ? Math.cos(((1 - v) / cap) * Math.PI * 0.5) : 0) : 0;
      const way = unit(sub(place(Math.min(1, inner + 0.02)), place(Math.max(0, inner - 0.02))));
      const f = square(front, way);
      const r = size(inner, 'r', 0);
      const middle = add(add(place(inner), f, size(inner, 'bulge', 0)), way, (v < cap ? -1 : 1) * out * r * 0.7);
      return { v, inner, middle, f: scale(f, r * close), side: scale(cross(way, f), r * close * size(inner, 'flat', 1)) };
    };
    // Worked out once for each ring, not for every point round it
    let now = ring(0);
    this.surface(o.round ?? 16, rows, (u, v) => {
      if (v !== now.v) now = ring(v);
      const angle = u * Math.PI * 2;
      const wave = 1 + (o.folds?.(angle, now.inner) ?? 0);
      return add(add(now.middle, now.f, Math.cos(angle) * wave), now.side, Math.sin(angle) * wave);
    }, typeof paint === 'function' ? (u, v) => paint(u, clamp((v - cap) / (1 - 2 * cap), 0, 1)) : paint, o.gloss);
  }
  /** An egg shape. The three ways are its half widths. */
  egg(middle: Vec, a: Vec, b: Vec, c: Vec, paint: Paint | Rgb, gloss = 0) {
    this.surface(14, 10, (u, v) => {
      const [t, p] = [u * Math.PI * 2, v * Math.PI];
      return add(add(add(middle, a, Math.cos(t) * Math.sin(p)), b, Math.sin(t) * Math.sin(p)), c, Math.cos(p));
    }, paint, gloss);
  }

  /** Paints everything with the feet at x, y. s is game pixels to the foot, and tip is how far the viewer looks down, in radians. */
  paint(b: Brush, x: number, y: number, s: number, light: Light, tip: number) {
    // Drawn larger, then brought down, so thin parts stay whole.
    const more = this.fine < 14 ? 3 : 2;
    const k = s * b.d * more;
    const [ct, st] = [Math.cos(tip), Math.sin(tip)];
    let [l, r, t, m] = [Infinity, -Infinity, Infinity, -Infinity];
    const flat = this.meshes.map(({ pos }) => {
      const out = new Float64Array(pos.length);
      for (let i = 0; i < pos.length; i += 3) {
        const sx = pos[i] * k;
        const sy = -(pos[i + 2] * ct + pos[i + 1] * st) * k;
        out[i] = sx;
        out[i + 1] = sy;
        out[i + 2] = pos[i + 1] * ct - pos[i + 2] * st;
        if (sx < l) l = sx;
        if (sx > r) r = sx;
        if (sy < t) t = sy;
        if (sy > m) m = sy;
      }
      return out;
    });
    // Whole art pixels, so the small picture lines up with the big one
    const [ox, oy] = [Math.round(x * b.d), Math.round(y * b.d)];
    const left = Math.floor(l / more) - 1;
    const top = Math.floor(t / more) - 1;
    const [w, h] = [Math.ceil(r / more) + 2 - left, Math.ceil(m / more) + 2 - top];
    const [W, H] = [w * more, h * more];
    const deep = new Float32Array(W * H).fill(Infinity);
    const colour = new Float32Array(W * H * 3);
    const lit = new Float32Array(W * H);
    const which = new Uint16Array(W * H);
    const shadow = this.shadows(light.sun);
    const view: Vec = [0, -ct, st];

    // Every part is sorted by what is in front, then each spot that can be seen is lit once.
    const piece = new Int32Array(W * H).fill(-1);
    const share = new Float32Array(W * H * 2);
    const [dx, dy] = [left * more, top * more];
    this.meshes.forEach((mesh, id) => {
      const p = flat[id];
      const { nu, nv } = mesh;
      const across = nu + 1;
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) for (let half = 0; half < 2; half++) {
        const q = j * across + i;
        const a = (half ? q + 1 : q) * 3;
        const c = (half ? q + across + 1 : q + 1) * 3;
        const e = (q + across) * 3;
        const ax = p[a] - dx, ay = p[a + 1] - dy, bx = p[c] - dx, by = p[c + 1] - dy, cx = p[e] - dx, cy = p[e + 1] - dy;
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (area < 1e-9 && area > -1e-9) continue;
        const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
        const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
        for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
          const wb = ((px + 0.5 - ax) * (cy - ay) - (py + 0.5 - ay) * (cx - ax)) / area;
          const wc = ((bx - ax) * (py + 0.5 - ay) - (by - ay) * (px + 0.5 - ax)) / area;
          const wa = 1 - wb - wc;
          if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
          const o = py * W + px;
          const z = p[a + 2] * wa + p[c + 2] * wb + p[e + 2] * wc;
          if (z >= deep[o]) continue;
          // Hair and brims have gaps, which show whatever is behind.
          if (mesh.gaps && !mesh.paint((i + (half ? wa + wb : wb)) / nu, (j + (half ? wb + wc : wc)) / nv)) continue;
          deep[o] = z;
          which[o] = id + 1;
          piece[o] = q * 2 + half;
          share[o * 2] = wb;
          share[o * 2 + 1] = wc;
        }
      }
    });
    for (let o = 0; o < W * H; o++) {
      if (!which[o]) continue;
      const mesh = this.meshes[which[o] - 1];
      const { nu, nv, nor, pos } = mesh;
      const across = nu + 1;
      const half = piece[o] & 1;
      const q = piece[o] >> 1;
      const wb = share[o * 2], wc = share[o * 2 + 1], wa = 1 - wb - wc;
      const a = (half ? q + 1 : q) * 3, c = (half ? q + across + 1 : q + 1) * 3, e = (q + across) * 3;
      const [i, j] = [q % across, Math.floor(q / across)];
      const tint = mesh.paint((i + (half ? wa + wb : wb)) / nu, (j + (half ? wb + wc : wc)) / nv) ?? SHADE;
      // Written out in plain numbers, as this is where nearly all the time goes.
      let nx = nor[a] * wa + nor[c] * wb + nor[e] * wc, ny = nor[a + 1] * wa + nor[c + 1] * wb + nor[e + 1] * wc, nz = nor[a + 2] * wa + nor[c + 2] * wb + nor[e + 2] * wc;
      const size = (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1) * (nx * view[0] + ny * view[1] + nz * view[2] < 0 ? -1 : 1);
      nx /= size;
      ny /= size;
      nz /= size;
      colour[o * 3] = tint[0];
      colour[o * 3 + 1] = tint[1];
      colour[o * 3 + 2] = tint[2];
      const hidden = shadow(pos[a] * wa + pos[c] * wb + pos[e] * wc + nx * 0.05, pos[a + 1] * wa + pos[c + 1] * wb + pos[e + 1] * wc + ny * 0.05, pos[a + 2] * wa + pos[c + 2] * wb + pos[e + 2] * wc + nz * 0.05);
      lit[o] = glow(nx, ny, nz, view, light.sun, hidden, mesh.gloss, light.rim ?? 1);
    }

    const need = more * more * 0.45;
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      let n = 0, R = 0, G = 0, B = 0, L = 0;
      for (let j = 0; j < more; j++) for (let i = 0; i < more; i++) {
        const o = (py * more + j) * W + px * more + i;
        if (!which[o]) continue;
        n++;
        R += colour[o * 3];
        G += colour[o * 3 + 1];
        B += colour[o * 3 + 2];
        L += lit[o];
      }
      if (n < need) continue;
      let light = L / n;
      // A line where one part passes in front of another
      const o = py * more * W + px * more;
      if (this.fine > 9 && which[o]) {
        const d = deep[o] - 0.16;
        if (deep[o - more] < d || deep[o + more] < d || deep[o - more * W] < d || deep[o + more * W] < d) light -= 0.2;
      }
      const gx = ox + left + px;
      const gy = oy + top + py;
      const step = clamp(Math.round(light * TONES + B4[((gy & 3) << 2) | (gx & 3)] * 0.55), 0, TONES) / TONES;
      b.dot(gx, gy, tone([R / n, G / n, B / n], step));
    }
  }

  /** Lays everyone's shadow on flat ground, softer the further it falls. Call it before paint. */
  ground(b: Brush, x: number, y: number, s: number, { sun }: Light, tip: number, dark = 0.5) {
    const k = s * b.d;
    const st = Math.sin(tip);
    const mask = new Float32Array(b.w * b.h);
    for (const { pos, nu, nv } of this.meshes) {
      const flat: [number, number, number][] = [];
      for (let i = 0; i < pos.length; i += 3) {
        const drop = Math.max(0, pos[i + 2]) / sun[2];
        flat.push([x * b.d + (pos[i] - sun[0] * drop) * k, y * b.d - (pos[i + 1] - sun[1] * drop) * st * k, pos[i + 2]]);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const q = j * (nu + 1) + i;
        const four = [flat[q], flat[q + 1], flat[q + nu + 1], flat[q + nu + 2]];
        const [x0, x1] = [Math.floor(Math.min(...four.map((p) => p[0]))), Math.ceil(Math.max(...four.map((p) => p[0])))];
        const [y0, y1] = [Math.floor(Math.min(...four.map((p) => p[1]))), Math.ceil(Math.max(...four.map((p) => p[1])))];
        const deep = 1 - clamp(four[0][2] / 14, 0, 0.6);
        for (let v = Math.max(0, y0); v <= Math.min(b.h - 1, y1); v++) for (let u = Math.max(0, x0); u <= Math.min(b.w - 1, x1); u++) if (mask[v * b.w + u] < deep) mask[v * b.w + u] = deep;
      }
    }
    const r = Math.max(1, Math.round(k * 0.05));
    for (let v = 0; v < b.h; v++) for (let u = 0; u < b.w; u++) {
      let sum = 0;
      for (const [i, j] of [[0, 0], [r, 0], [-r, 0], [0, 1], [0, -1], [2 * r, 0], [-2 * r, 0]]) sum += mask[clamp(v + j, 0, b.h - 1) * b.w + clamp(u + i, 0, b.w - 1)];
      if (sum) b.dot(u, v, SHADE, (sum / 7) * dark);
    }
  }
  /** What the sun cannot reach, because something else is in the way. */
  private shadows(sun: Vec) {
    const across = unit(cross(sun, [0, 0, 1]));
    const up = cross(across, sun);
    const CELL = 0.055;
    let [l, r, b, t] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const { pos } of this.meshes) for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i] * across[0] + pos[i + 1] * across[1] + pos[i + 2] * across[2];
      const y = pos[i] * up[0] + pos[i + 1] * up[1] + pos[i + 2] * up[2];
      if (x < l) l = x;
      if (x > r) r = x;
      if (y < b) b = y;
      if (y > t) t = y;
    }
    const N = Math.ceil((r - l) / CELL) + 9;
    const M = Math.ceil((t - b) / CELL) + 9;
    const near = new Float32Array(N * M).fill(-Infinity);
    const column = (x: number, y: number, z: number) => Math.round((x * across[0] + y * across[1] + z * across[2] - l) / CELL) + 4;
    const row = (x: number, y: number, z: number) => Math.round((x * up[0] + y * up[1] + z * up[2] - b) / CELL) + 4;
    const depth = (x: number, y: number, z: number) => x * sun[0] + y * sun[1] + z * sun[2];
    for (const { pos } of this.meshes) for (let i = 0; i < pos.length; i += 3) {
      const a = column(pos[i], pos[i + 1], pos[i + 2]);
      const c = row(pos[i], pos[i + 1], pos[i + 2]);
      const d = depth(pos[i], pos[i + 1], pos[i + 2]);
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        const o = (c + j) * N + a + k;
        if (a + k >= 0 && a + k < N && c + j >= 0 && c + j < M && d > near[o]) near[o] = d;
      }
    }
    return (x: number, y: number, z: number) => {
      const o = row(x, y, z) * N + column(x, y, z);
      const d = depth(x, y, z) + 0.14;
      return (+(near[o] > d) + +(near[o + N] > d) + +(near[o - N] > d) + +(near[o + 1] > d) + +(near[o - 1] > d)) / 5;
    };
  }
}
/** How bright, from 0 in shade to 1 in full sun. */
function glow(x: number, y: number, z: number, view: Vec, sun: Vec, hidden: number, gloss: number, edge: number) {
  const direct = Math.max(0, x * sun[0] + y * sun[1] + z * sun[2]) * (1 - hidden * 0.8);
  const sky = 0.17 + 0.13 * z;
  // A thin edge of light on the sunny side
  const rim = (1 - Math.max(0, x * view[0] + y * view[1] + z * view[2])) ** 3 * Math.max(0, x * Math.sign(sun[0]) + 0.2) * 0.35 * edge;
  const shine = gloss ? Math.max(0, dot(unit(add(sun, view)), [x, y, z])) ** 24 * gloss * (1 - hidden) : 0;
  return sky + direct * 0.62 + rim + shine;
}
/** The same colour in that much light. Shade leans purple and sun leans gold, as in the parks. */
function tone(c: Rgb, t: number): Rgb {
  // Dark cloth takes less of the glow, or navy would turn grey.
  const pale = 0.3 + (0.7 * (c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15)) / 255;
  return t < 0.58 ? mix(c, SHADE, (0.58 - t) * 1.12) : mix(c, GLOW, (t - 0.58) * 0.95 * pale);
}
