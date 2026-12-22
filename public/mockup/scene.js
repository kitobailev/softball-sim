// A picture to compare layouts, not game code. The backdrops are saved as PNGs so phones load them quickly.
// Add ?draw to the address to draw them afresh from the code below.
const VIEWS = {
  landscape: { W: 640, H: 360, hor: 128, f: 335, back: 14, eye: 5.6 },
  portrait: { W: 360, H: 640, hor: 222, f: 430, back: 14, eye: 5.6 },
};
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bayer = (x, y) => B4[(y & 3) * 4 + (x & 3)];
const hash = (x, y) => { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const smooth = (t) => t * t * (3 - 2 * t);
const noise = (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = smooth(x - a), v = smooth(y - b); const m = (p, q, t) => p + (q - p) * t; return m(m(hash(a, b), hash(a + 1, b), u), m(hash(a, b + 1), hash(a + 1, b + 1), u), v); };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const css = (c) => `rgb(${c.map(Math.round).join()})`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const SUN = [255, 214, 140], DARK = [38, 34, 58];
const ramp = (hex) => { const c = rgb(hex); return [mix(c, DARK, 0.55), mix(c, DARK, 0.28), c, mix(c, SUN, 0.42)]; };

function build(name) {
  const V = VIEWS[name], { W, H, hor, f } = V;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const P = (x, y, z = 0) => { const s = f / Math.max(2, y + V.back); return { x: W / 2 + x * s, y: hor + (V.eye - z) * s, s }; };
  const px = (c, x, y, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); };
  const sunX = W * 0.74, sunY = hor - 34;

  // Sky and grass, pixel by pixel
  const img = g.createImageData(W, H), D = img.data;
  const put = (x, y, c) => { const i = (y * W + x) * 4; D[i] = c[0]; D[i + 1] = c[1]; D[i + 2] = c[2]; D[i + 3] = 255; };
  const sky = ['#5b6f9e', '#7788ad', '#9a9fb8', '#c4b2b4', '#e8c4a0', '#f7d796', '#ffe9ad'].map(rgb);
  for (let y = 0; y < hor + 2; y++) for (let x = 0; x < W; x++) {
    const d = Math.hypot((x - sunX) / 1.7, y - sunY);
    let t = (y / hor) * 4.6 + Math.max(0, 1 - d / 150) * 2.6;
    const cl = noise(x / 46 + 3, y / 9) * 0.65 + noise(x / 17, y / 4.5 + 8) * 0.35;
    if (cl > 0.56) t += (cl - 0.56) * 9;
    t = clamp(t, 0, 5.99);
    put(x, y, sky[Math.floor(t) + (t % 1 > bayer(x, y) ? 1 : 0)]);
    if (d < 9) put(x, y, [255, 250, 220]);
  }
  const grass = ['#2c3a26', '#3d4a28', '#53602e', '#6d7436', '#8b8a42', '#b3a552', '#d9c46a'].map(rgb);
  const dirt = ['#5b4630', '#7d6140', '#a08154', '#c8a56c'].map(rgb);
  const half = 65 / Math.SQRT2;
  const segDist = (x, y, ax, ay, bx, by) => { const t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1); return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)); };
  for (let y = hor + 1; y < H; y++) for (let x = 0; x < W; x++) {
    const s = (y - hor) / V.eye, gy = f / s - V.back, gx = (x - W / 2) / s;
    const far = clamp(gy / 260, 0, 1);
    let t = 2.3 + (noise(gx / 9, gy / 9) - 0.5) * 1.8 + (noise(gx / 2.1, gy / 3) - 0.5) * 1.3 + far * 1.9;
    if (gy < 90) t += (hash(x, y) - 0.5) * 1.1;
    if (hash(Math.floor(x / 1), Math.floor(y / 3) + 99) > 0.93 && gy < 50) t += hash(x, y >> 2) > 0.5 ? 1.2 : -1.3;
    t += Math.max(0, 1 - Math.abs(x - sunX) / (W * 0.4)) * 0.9 * (0.4 + far);
    // Long shadows of the trees behind us and to the right
    const band = noise(gx / 26 + gy / 40 + 5, gy / 90);
    if (gy > 95 && band > 0.55) t -= 1.7;
    if (gx < -20 && noise(gx / 14, gy / 20 + 4) > 0.55 && gy < 130) t -= 0.8;
    let c = grass[clamp(Math.floor(t) + ((t % 1 + 1) % 1 > bayer(x, y) ? 1 : 0), 0, 6)];
    // Worn earth where people stand and run
    const paths = Math.min(segDist(gx, gy, 0, 0, half, half), segDist(gx, gy, 0, 0, -half, half), segDist(gx, gy, half, half, 0, half * 2), segDist(gx, gy, -half, half, 0, half * 2));
    const wear = Math.max(1 - Math.hypot(gx, gy * 1.2) / 6.5, 1 - Math.hypot(gx, gy - 50) / 5, 0.62 - paths / 4.4) + (noise(gx / 1.4, gy / 1.8) - 0.5) * 0.9;
    if (wear > 0.28 + bayer(x, y) * 0.16) { const k = clamp(1.4 + (noise(gx * 1.3, gy * 1.3) - 0.5) * 2.6 + far * 1.5 + (hash(x, y) - 0.5) * 0.7, 0, 2.99); c = dirt[Math.floor(k) + (k % 1 > bayer(x, y) ? 1 : 0)]; }
    // Foul lines, scuffed
    const line = Math.abs(Math.abs(gx) - gy);
    if (gy > 2.5 && line < Math.max(0.17, 0.55 / s) && noise(gx, gy) > 0.2) c = [240, 232, 205];
    put(x, y, c);
  }
  g.putImageData(img, 0, 0);

  // Skyline
  const haze = (hex, t) => css(mix(rgb(hex), [240, 205, 160], t));
  const block = (x, w, h, c, t) => { px(haze(c, t), x, hor - h, w, h); px(haze('#ffffff', t), x + w - 2, hor - h, 2, h); for (let yy = hor - h + 4; yy < hor - 12; yy += 5) for (let xx = x + 3; xx < x + w - 4; xx += 4) px(hash(xx, yy) > 0.72 ? '#ffe39a' : haze('#59607c', t), xx, yy, 2, 3); };
  block(W * 0.84, 27, 76, '#7d7f98', 0.32); block(W * 0.84 + 33, 17, 48, '#8a8799', 0.45); block(W * 0.47, 22, 42, '#8a8799', 0.5);
  const m = Math.round(W * 0.62), st = haze('#6d6678', 0.25), sl = haze('#b9a99a', 0.2), gd = '#e9bd55';
  px(st, m - 15, hor - 34, 30, 34); px(sl, m + 6, hor - 34, 9, 34); px(haze('#3f3a55', 0.2), m - 6, hor - 28, 12, 22); px(gd, m - 2, hor - 22, 4, 12);
  for (let i = 0; i < 16; i++) px(i % 3 ? st : gd, m - 15 + i, hor - 34 - i * 1.4, 30 - 2 * i, 2);
  px(st, m - 6, hor - 66, 12, 14); px(sl, m + 2, hor - 66, 4, 14); for (let i = 0; i < 22; i++) px(st, m - 4 + i / 5.5, hor - 66 - i, 8 - i / 2.75, 1);
  px(gd, m - 1, hor - 96, 2, 9); px(gd, m - 3, hor - 94, 6, 2); for (const k of [-14, 12]) { px(st, m + k, hor - 48, 3, 15); px(gd, m + k + 1, hor - 52, 1, 4); }

  // Trees made of leafy clumps, lit from the sun's side
  const tree = (x, base, h, w, tones, seed) => {
    const T = tones.map((c) => css(rgb(c)));
    px(T[0], x - w * 0.05, base - h * 0.5, w * 0.1, h * 0.5); px(T[2], x + w * 0.02, base - h * 0.45, w * 0.03, h * 0.45);
    for (let i = 0, n = Math.round(w * 1.1); i < n; i++) {
      const a = hash(i, seed) * 6.28, r = Math.sqrt(hash(i, seed + 1)), cx = x + Math.cos(a) * r * w * 0.46, cy = base - h * 0.66 + Math.sin(a) * r * h * 0.33;
      const lit = (cx - x) / w - (cy - (base - h * 0.66)) / h + (hash(i, seed + 2) - 0.5) * 0.4, k = lit > 0.34 ? 3 : lit > 0.05 ? 2 : lit > -0.25 ? 1 : 0, R = 1.5 + h * 0.055;
      g.fillStyle = T[k]; for (let q = 0; q < 9; q++) { const b = hash(q, i + seed) * 6.28, d = hash(q + 9, i + seed) * R; g.fillRect(Math.round(cx + Math.cos(b) * d), Math.round(cy + Math.sin(b) * d * 0.7), Math.ceil(R * 0.55), Math.ceil(R * 0.4)); }
    }
  };
  const farT = ['#6b6a5c', '#80795f', '#9b8d63', '#c9ab6c'], midT = ['#2c3a35', '#41503a', '#647043', '#b59d50'], nearT = ['#1a2526', '#293a2c', '#44562f', '#9b8c3f'];
  for (let x = -10; x < W + 20; x += 13) tree(x, hor + 3, 24 + hash(x, 1) * 12, 26, farT, x + 50);
  for (let x = -8; x < W + 30; x += 30) if (Math.abs(x - m) > 30 && Math.abs(x - sunX) > 26) tree(x + hash(x, 3) * 12, hor + 7, 40 + hash(x, 2) * 24, 42, midT, x + 900);

  // Building up shaded figures from simple shapes
  const tmp = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  function part(hex, draw, extra) {
    tmp.canvas.width = W; tmp.canvas.height = H; tmp.fillStyle = tmp.strokeStyle = '#fff'; tmp.lineCap = tmp.lineJoin = 'round'; draw(tmp);
    const a = tmp.getImageData(0, 0, W, H).data, on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && a[(y * W + x) * 4 + 3] > 110, R = ramp(hex);
    const out = g.getImageData(0, 0, W, H), o = out.data, set = (x, y, c) => { const i = (y * W + x) * 4; o[i] = c[0]; o[i + 1] = c[1]; o[i + 2] = c[2]; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on(x, y)) {
      let l = x; while (on(l - 1, y)) l--; let r = x; while (on(r + 1, y)) r++;
      for (let i = l; i <= r; i++) {
        const w = r - l + 1, t = (i - l + 0.5) / w + (bayer(i, y) - 0.5) * 0.16; let k = t > 0.84 ? 3 : t > 0.42 ? 2 : t > 0.14 ? 1 : 0; if (w < 4) k = i === r ? 3 : 1;
        let c = R[k]; if (extra) c = extra(i, y, k, c) || c; if ((i === l || !on(i, y + 1)) && w > 5) c = mix(R[0], DARK, 0.45); set(i, y, c);
      }
      x = r;
    }
    g.putImageData(out, 0, 0);
  }
  const limb = (c, pts, w1, w2 = w1) => { for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.ceil(Math.hypot(bx - ax, by - ay)) + 1; for (let k = 0; k <= n; k++) { const t = k / n, q = (i - 1 + t) / (pts.length - 1); c.beginPath(); c.arc(ax + (bx - ax) * t, ay + (by - ay) * t, (w1 + (w2 - w1) * q) / 2, 0, 7); c.fill(); } } };
  const poly = (c, pts) => { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.closePath(); c.fill(); };
  const shadow = (x, y, h) => { const a = P(x, y), b = P(x - h * 1.7, y - h * 0.32); g.fillStyle = 'rgba(24,26,44,.42)'; g.beginPath(); g.moveTo(a.x + a.s * 0.8, a.y); g.lineTo(a.x - a.s * 0.6, a.y - 1); g.lineTo(b.x, b.y - b.s * 0.3); g.lineTo(b.x - b.s * 0.4, b.y + b.s * 0.4); g.closePath(); g.fill(); };
  const KIT = { us: ['#f3efe6', '#c52f2f', '#33384e'], them: ['#4a8fc4', '#2c4f7d', '#262f47'] };

  // Someone facing us, in feet, so they scale with distance
  function person(x, y, team, o = {}) {
    shadow(x, y, 5.6); const b = P(x, y), s = b.s, q = (fx, fz) => [b.x + fx * s, b.y - fz * s], [shirt, sleeve, leg] = KIT[team], skin = o.skin || '#d29a74', hair = o.hair || '#4a3024', cr = o.crouch || 0;
    part(leg, (c) => { limb(c, [q(-0.35, 2.7 - cr), q(-0.8, 1.4 - cr / 2), q(-0.8, 0.25)], 0.62 * s, 0.42 * s); limb(c, [q(0.35, 2.7 - cr), q(0.8, 1.4 - cr / 2), q(0.85, 0.25)], 0.62 * s, 0.42 * s); });
    part('#f4f1ea', (c) => { limb(c, [q(-1, 0.14), q(-0.7, 0.16)], 0.3 * s); limb(c, [q(0.8, 0.14), q(1.1, 0.16)], 0.3 * s); });
    part(skin, (c) => { limb(c, o.up ? [q(-0.8, 4.3), q(-1.5, 4.9), q(-1.3, 5.9)] : [q(-0.8, 4.3 - cr), q(-1.35, 3.5 - cr), q(-1, 2.7 - cr)], 0.36 * s, 0.28 * s); limb(c, [q(0.8, 4.3 - cr), q(1.4, 3.6 - cr), q(1.1, 2.9 - cr)], 0.36 * s, 0.28 * s); });
    part(shirt, (c) => poly(c, [q(-0.85, 4.7 - cr), q(0.85, 4.7 - cr), q(0.72, 2.6 - cr), q(-0.72, 2.6 - cr)]));
    part(sleeve, (c) => { limb(c, [q(-0.8, 4.45 - cr), q(-1.1, o.up ? 4.7 : 3.95 - cr)], 0.5 * s); limb(c, [q(0.8, 4.45 - cr), q(1.12, 3.95 - cr)], 0.5 * s); });
    part('#8a5228', (c) => limb(c, [q(1.1, 2.75 - cr), q(1.35, 2.7 - cr)], 0.72 * s));
    if (o.long) part(hair, (c) => limb(c, [q(-0.3, 5.3 - cr), q(-0.42, 4.5 - cr)], 0.36 * s));
    part(skin, (c) => limb(c, [q(0, 5.45 - cr), q(0, 5.05 - cr)], 0.8 * s, 0.6 * s));
    part(o.cap ? sleeve : hair, (c) => { limb(c, [q(-0.18, 5.72 - cr), q(0.18, 5.72 - cr)], 0.62 * s); if (o.cap) limb(c, [q(-0.4, 5.5 - cr), q(0.4, 5.5 - cr)], 0.16 * s); });
    if (s > 4) { px('#2a2230', b.x - 0.2 * s, b.y - (5.35 - cr) * s, s * 0.09, s * 0.12); px('#2a2230', b.x + 0.13 * s, b.y - (5.35 - cr) * s, s * 0.09, s * 0.12); }
  }

  // Another match in the distance, then the goalpost with Arty on top
  for (const [x, y] of [[-120, 270], [-96, 300], [-70, 260], [96, 280], [122, 255], [150, 300], [20, 320], [-20, 290]]) { const p = P(x, y); px(hash(x, y) > 0.5 ? '#f0dfc0' : '#d96a3a', p.x, p.y - 7, 2, 4); px('#33384e', p.x, p.y - 3, 2, 3); }
  const gp = name === 'landscape' ? -96 : -46, gy = name === 'landscape' ? 168 : 150, G1 = P(gp, gy), G2 = P(gp + 24, gy), gh = 8 * G1.s;
  for (const p of [G1, G2]) { px('#fff8e8', p.x, p.y - gh, 2, gh); px('#a59c96', p.x, p.y - gh, 1, gh); }
  px('#fff8e8', G1.x, G1.y - gh, G2.x - G1.x + 2, 2);
  const ax = Math.round((G1.x + G2.x) / 2), ay = Math.round(G1.y - gh - 9);
  ['0110110', '1111111', '1111111', '1111111', '0111110', '0011100', '0001000'].forEach((r, j) => [...r].forEach((v, i) => +v && px(i > 4 ? '#ff7d5c' : '#d2322f', ax + i, ay + j + 2)));
  px('#fff', ax + 1, ay + 4, 2, 2); px('#fff', ax + 4, ay + 4, 2, 2); px('#222', ax + 2, ay + 5); px('#222', ax + 4, ay + 5); px('#58b8b0', ax + 2, ay, 1, 2); px('#ef9fb0', ax + 4, ay, 1, 2);

  // The fielding side, furthest first
  const F = [[-42, 175, { long: 1 }], [42, 178, { cap: 1 }], [-104, 130, { hair: '#8c5a2b' }], [104, 130, { long: 1, hair: '#c98f4a' }], [19, 86, { cap: 1, skin: '#8d5a3c' }], [-21, 86, { long: 1, hair: '#2a1c18' }], [40, 59, { hair: '#b5652f' }], [-40, 59, { cap: 1 }]];
  for (const [x, y, o] of F) person(x, y, 'them', { crouch: y < 100 ? 0.35 : 0, ...o });
  person(half - 3, half + 1, 'us', { long: 1, hair: '#6b3f22', crouch: 0.2 });
  for (const [x, y] of [[half, half], [0, half * 2], [-half, half]]) { const p = P(x, y); px('#fffdf2', p.x - p.s * 0.8, p.y - p.s * 0.22, p.s * 1.6, p.s * 0.4); px('#b3a48c', p.x - p.s * 0.8, p.y + p.s * 0.16, p.s * 1.6, 1); }
  person(0, 50, 'them', { up: 1, cap: 1, skin: '#c58a64' });

  // Base camp: bags, a bike and a cool box
  const camp = name === 'landscape' ? -21 : -14.5, cy = name === 'landscape' ? 21 : 26;
  { const b = P(camp, cy), s = b.s, q = (x, z) => [b.x + x * s, b.y - z * s]; shadow(camp, cy, 3);
    const wheel = (x) => { g.strokeStyle = '#20222e'; g.lineWidth = Math.max(1, s * 0.14); g.beginPath(); g.arc(...q(x, 1.1), 1.05 * s, 0, 7); g.stroke(); g.strokeStyle = 'rgba(255,226,160,.5)'; g.lineWidth = 1; g.beginPath(); g.arc(...q(x, 1.1), 1.05 * s, -1.2, 0.6); g.stroke(); };
    wheel(-1.7); wheel(1.9); part('#2f8f86', (c) => { const w = Math.max(1.6, 0.17 * s); limb(c, [q(-1.7, 1.1), q(-0.7, 2.7), q(1.3, 2.8), q(0, 1.1), q(-0.7, 2.7)], w); limb(c, [q(-1.7, 1.1), q(0, 1.1)], w); limb(c, [q(1.9, 1.1), q(1.2, 3.2)], w); });
    part('#2b2430', (c) => { limb(c, [q(-1.1, 3), q(-0.4, 3)], 0.26 * s); limb(c, [q(0.9, 3.3), q(1.6, 3.3)], 0.2 * s); });
    part('#3b6fb0', (c) => poly(c, [q(2.9, 1.5), q(5, 1.5), q(5, 0), q(2.9, 0)])); part('#f2ede2', (c) => poly(c, [q(2.8, 1.9), q(5.1, 1.9), q(5.1, 1.4), q(2.8, 1.4)]));
    part('#b8442f', (c) => limb(c, [q(-3.6, 0.7), q(-2.7, 0.75)], 1.3 * s)); part('#5c7a3a', (c) => limb(c, [q(-5, 0.55), q(-4.6, 0.6)], 1.1 * s)); }

  // Home plate
  { const q = (x, y) => { const p = P(x, y); return [p.x, p.y]; }; g.fillStyle = '#8f7f69'; poly(g, [q(-0.75, 1.0), q(0.75, 1.0), q(0.75, 0.2), q(0, -0.55), q(-0.75, 0.2)]); g.fillStyle = '#fffaf0'; poly(g, [q(-0.75, 1.15), q(0.75, 1.15), q(0.75, 0.36), q(0, -0.36), q(-0.75, 0.36)]); }

  // The batter, from behind
  function batter() {
    const x0 = -3, b = P(x0, 0.2), s = b.s * 1.04, q = (x, z) => [b.x + x * s, b.y - z * s], [shirt, red, navy] = KIT.us, skin = '#cf966f';
    g.fillStyle = 'rgba(24,26,44,.45)'; poly(g, [q(-1, 0.1), q(1.3, 0.1), q(-4.5, -0.75), q(-9.5, -1.25), q(-9, -0.85)]);
    part(navy, (c) => limb(c, [q(0.42, 2.9), q(1.12, 1.65), q(1.02, 0.35)], 0.98 * s, 0.56 * s)); part(navy, (c) => limb(c, [q(-0.4, 2.9), q(-0.95, 1.6), q(-0.98, 0.35)], 1.02 * s, 0.58 * s));
    part('#f6f2ea', (c) => { limb(c, [q(-1.15, 0.2), q(-0.8, 0.24)], 0.44 * s); limb(c, [q(0.95, 0.2), q(1.5, 0.2)], 0.42 * s); }); part(red, (c) => { limb(c, [q(-1.2, 0.05), q(-0.75, 0.05)], 0.13 * s); limb(c, [q(0.9, 0.05), q(1.5, 0.05)], 0.13 * s); });
    part(red, (c) => limb(c, [q(0.82, 4.45), q(1.28, 3.85)], 0.66 * s, 0.56 * s)); part(skin, (c) => limb(c, [q(1.3, 3.8), q(1, 4.3)], 0.42 * s, 0.34 * s));
    // Shirt with pinstripes that bend round the back
    const navyC = rgb(navy), num = ['01110', '10001', '10000', '11110', '10001', '10001', '01110'], [nx, ny] = q(-0.42, 4.05), ns = Math.max(2, Math.round(s * 0.15));
    part(shirt, (c) => poly(c, [q(-0.98, 4.75), q(-0.5, 4.98), q(0.5, 4.98), q(0.98, 4.75), q(0.9, 3.7), q(0.78, 2.65), q(-0.78, 2.65), q(-0.92, 3.7)]), (x, y, k) => {
      const z = (b.y - y) / s, u = (x - b.x) / s, i = Math.floor((x - nx) / ns), j = Math.floor((y - ny) / ns);
      if (z > 4.55 - Math.abs(u) * 0.16) return ramp(navy)[k]; if (num[j] && num[j][i] === '1') return ramp(red)[Math.max(1, k)];
      return Math.abs(((Math.asin(clamp(u / 1.05, -1, 1)) * 5 + 50) % 1) - 0.5) < 0.09 ? mix(navyC, rgb(shirt), 0.45) : null; });
    part('#23263a', (c) => limb(c, [q(-0.72, 2.72), q(0.72, 2.72)], 0.2 * s));
    // Bat, then the near arm over it
    part('#d9a95c', (c) => { limb(c, [q(0.75, 4.5), q(0.15, 5.6)], 0.17 * s, 0.24 * s); limb(c, [q(0.15, 5.6), q(-0.75, 7.25)], 0.26 * s, 0.46 * s); }); part('#2b2d3d', (c) => limb(c, [q(0.82, 4.36), q(0.55, 4.86)], 0.2 * s));
    // Head, ponytail and cap
    part(skin, (c) => limb(c, [q(0.06, 5.2), q(0.06, 4.95)], 0.44 * s)); part(skin, (c) => limb(c, [q(0.1, 5.72), q(0.12, 5.52)], 0.92 * s, 0.78 * s)); part('#5a3522', (c) => limb(c, [q(-0.05, 5.62), q(-0.12, 5.4)], 0.74 * s, 0.5 * s));
    part('#6e4128', (c) => limb(c, [q(-0.2, 5.55), q(-0.5, 5.1), q(-0.42, 4.5)], 0.32 * s, 0.14 * s));
    part(red, (c) => { limb(c, [q(-0.06, 5.98), q(0.2, 5.98)], 0.84 * s); poly(c, [q(-0.44, 5.98), q(0.56, 5.98), q(0.56, 5.72), q(-0.4, 5.72)]); }); part('#8f2026', (c) => limb(c, [q(0.5, 5.76), q(0.98, 5.7)], 0.15 * s)); part('#f3efe6', (c) => limb(c, [q(0.08, 6.42), q(0.1, 6.42)], 0.12 * s));
    part(red, (c) => limb(c, [q(-0.82, 4.45), q(-1.12, 3.8)], 0.72 * s, 0.6 * s)); part(skin, (c) => limb(c, [q(-1.1, 3.75), q(0.62, 4.36)], 0.44 * s, 0.34 * s)); part('#2b2d3d', (c) => limb(c, [q(0.62, 4.36), q(0.86, 4.5)], 0.42 * s));
  }
  batter();

  // Warm light spilling over everything, and leaves framing the shot
  g.globalCompositeOperation = 'soft-light'; let gr = g.createRadialGradient(sunX, sunY, 4, sunX, sunY, W * 0.75); gr.addColorStop(0, 'rgba(255,205,110,.75)'); gr.addColorStop(0.5, 'rgba(255,180,90,.22)'); gr.addColorStop(1, 'rgba(40,40,90,.28)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
  tree(name === 'landscape' ? -6 : -30, hor + (name === 'landscape' ? 34 : 30), 190, 150, nearT, 4242);
  if (name === 'landscape') tree(W + 34, hor + 26, 150, 120, nearT, 777);
  return { cv };
}

function hud(g, V, name, t) {
  const { W, H } = V, box = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, txt = (s, x, y, c = '#fff', size = 8, al = 'left') => { g.font = `${size}px PS`; g.textAlign = al; g.fillStyle = '#171a24'; g.fillText(s, x + 1, y + 1); g.fillStyle = c; g.fillText(s, x, y); };
  const pips = (x, y, l, n, on, c) => { txt(l, x, y + 8); for (let i = 0; i < n; i++) { box('#fff', x + 12 + i * 11, y, 8, 8); box(i < on ? c : '#232838', x + 13 + i * 11, y + 1, 6, 6); } };
  const base = (x, y, on) => { for (let i = -5; i <= 5; i++) { const w = 5 - Math.abs(i); box('#fff', x - w, y + i, w * 2 + 1, 1); if (w > 1) box(on ? '#ffd75e' : '#232838', x - w + 1, y + i, w * 2 - 1, 1); } };
  const panel = (x, y, w, h) => { box('#171a24', x, y, w, h); box('#2f364c', x + 1, y + 1, w - 2, h - 2); box('#475070', x + 1, y + 1, w - 2, 1); };
  const L = name === 'landscape';
  panel(8, 8, L ? 150 : 158, 38); box('#c52f2f', 10, 11, 3, 15); box('#4a8fc4', 10, 28, 3, 15); txt('Basemakers', 18, 23); txt('DT Underdogs', 18, 40); txt('12', L ? 151 : 159, 23, '#ffd75e', 8, 'right'); txt('9', L ? 151 : 159, 40, '#ffd75e', 8, 'right');
  const bx = L ? 164 : 172; panel(bx, 8, 54, 38); txt('Bot 3', bx + 27, 20, '#fff', 8, 'center'); base(bx + 27, 29, 0); base(bx + 18, 37, 0); base(bx + 36, 37, 1);
  const cx = L ? 224 : 232; panel(cx, 8, 52, 38); pips(cx + 5, 12, 'B', 3, 2, '#ffd75e'); pips(cx + 5, 23, 'S', 2, 1, '#ff6b5e'); pips(cx + 5, 34, 'O', 2, 1, '#ff6b5e');
  panel(W - 36, 8, 28, 28); box('#fff', W - 27, 16, 4, 12); box('#fff', W - 21, 16, 4, 12);
  if (L) {
    const X = W - 66, Y = H - 62, r = 48; for (const [q, c, o] of [[r + 3, '#171a24', 0], [r, '#8f1f22', 3], [r - 1, '#d23a35', 0], [r - 7, '#c52f2f', 0]]) { g.fillStyle = c; for (let y = -q; y <= q; y++) { const w = Math.floor(Math.sqrt(q * q - y * y)); g.fillRect(X - w, Y + y + o, w * 2, 1); } }
    txt('SWING', X, Y + 4, '#fff', 14, 'center'); txt('hold: bunt', X, Y + 20, '#ffd9cf', 7, 'center'); panel(10, H - 34, 146, 24); txt('Drag here to aim', 18, H - 18, '#ffd75e');
  } else { panel(8, 52, 128, 20); txt('Example player', 15, 66, '#ffd75e'); box('#171a24', 16, H - 112, W - 32, 96); box('#8f1f22', 18, H - 110, W - 36, 92); box('#c52f2f', 18, H - 110, W - 36, 84); box('#e2544a', 18, H - 110, W - 36, 2); txt('SWING', W / 2, H - 62, '#fff', 24, 'center'); txt('Hold early to bunt', W / 2, H - 42, '#ffd9cf', 8, 'center'); }
}

const project = (V) => (x, y, z = 0) => { const s = V.f / Math.max(2, y + V.back); return { x: V.W / 2 + x * s, y: V.hor + (V.eye - z) * s, s }; };
const load = (v) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok({ cv: i }); i.onerror = no; i.src = v + '.png'; });
const canvas = document.getElementById('c'), out = canvas.getContext('2d'), built = {};
const query = new URLSearchParams(location.search), turned = matchMedia('(orientation: landscape)');
let view = query.get('view') || (turned.matches ? 'landscape' : 'portrait');
const still = new URLSearchParams(location.search).get('t');
function fit() { const { W, H } = VIEWS[view], d = devicePixelRatio || 1, k = Math.max(0.5, Math.min((innerWidth * d) / W, ((innerHeight - document.querySelector('nav').offsetHeight - 8) * d) / H)), z = k >= 1 ? Math.floor(k * 2) / 2 : k; canvas.style.width = `${(W * z) / d}px`; canvas.style.height = `${(H * z) / d}px`; }
function show(v) { view = v; canvas.width = VIEWS[v].W; canvas.height = VIEWS[v].H; fit(); document.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === v)); }
function frame(ms) {
  const { cv } = built[view], V = VIEWS[view], P = project(V), t = still ? +still : (ms / 1000) % 3; out.drawImage(cv, 0, 0);
  const u = clamp(t / 1.7, 0, 1), y = 50 * (1 - u), z = 3 + 26 * u * (1 - u) + 0.1 * u, p = P(0.35 * u, y, z), sh = P(0.35 * u, y), r = Math.max(2, 0.24 * p.s);
  const A = P(0, 1, 4.6), C = P(0, 1, 1.6), zw = 0.87 * A.s; out.strokeStyle = 'rgba(255,255,255,.55)'; out.lineWidth = 1; out.strokeRect(Math.round(A.x - zw) + 0.5, Math.round(A.y) + 0.5, Math.round(zw * 2), Math.round(C.y - A.y));
  const disc = (x, y2, q, c) => { out.fillStyle = c; for (let j = -Math.ceil(q); j <= q; j++) { const w = Math.sqrt(Math.max(0, q * q - j * j)); out.fillRect(Math.round(x - w), Math.round(y2 + j), Math.max(1, Math.round(w * 2)), 1); } }, ring = (x, y2, q, c, n = 90) => { out.fillStyle = c; for (let i = 0; i < n; i++) out.fillRect(Math.round(x + Math.cos((i / n) * 6.283) * q), Math.round(y2 + Math.sin((i / n) * 6.283) * q), 2, 2); };
  const e = P(0.35, 0, 3.1); if (t < 1.7) { ring(e.x, e.y, 0.5 * e.s + (1 - u) * 1.9 * e.s, '#fff', 200); ring(e.x, e.y, 0.5 * e.s, '#ffd75e'); }
  if (t < 1.75) { out.fillStyle = 'rgba(24,26,44,.45)'; out.fillRect(Math.round(sh.x - r), Math.round(sh.y), Math.round(r * 2), Math.max(1, Math.round(r / 2))); for (let i = 3; i > 0; i--) { const q = clamp(u - i * 0.018, 0, 1), b = P(0.35 * q, 50 * (1 - q), 3 + 26 * q * (1 - q)); out.globalAlpha = 0.16; disc(b.x, b.y, r * 0.85, '#fff6b0'); out.globalAlpha = 1; } disc(p.x, p.y, r + 1, '#4a4a1c'); disc(p.x, p.y, r, '#d3d63e'); disc(p.x + r * 0.25, p.y - r * 0.25, r * 0.6, '#fbf59a'); if (r > 4) { out.fillStyle = '#c52f2f'; for (let i = -2; i <= 2; i++) out.fillRect(Math.round(p.x - r * 0.45 + Math.abs(i) * 0.5), Math.round(p.y + i * r * 0.28), 1, 1); } }
  // Drifting pollen in the sunlight
  for (let i = 0; i < 26; i++) { const a = (ms || 0) / 1000; out.fillStyle = i % 3 ? 'rgba(255,240,180,.55)' : 'rgba(255,255,230,.8)'; out.fillRect(Math.round((hash(i, 5) * V.W + a * (4 + i % 5)) % V.W), Math.round(V.hor - 30 + hash(i, 6) * V.H * 0.45 + Math.sin(a + i) * 4), 1, 1); }
  hud(out, V, view, t); if (!still) requestAnimationFrame(frame);
}
addEventListener('resize', fit);
document.querySelectorAll('button').forEach((b) => (b.onclick = () => show(b.dataset.v)));
if (!query.get('view')) turned.addEventListener('change', () => show(turned.matches ? 'landscape' : 'portrait'));
Promise.all([document.fonts.load('8px PS').catch(() => {}), ...Object.keys(VIEWS).map(async (v) => { built[v] = query.has('draw') ? build(v) : await load(v); })]).then(() => { show(view); canvas.dataset.ready = '1'; frame(0); });
