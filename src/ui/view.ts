import { matchTuning } from '../sim/config';

/** The smallest stage, in game pixels. Every phone shows at least this much, and wider ones see more park. */
export const MIN = { width: 320, height: 180 };
/** The stage as it is now. main.ts sets it to fill the screen. */
export const stage = { ...MIN };
const spare = () => stage.height - MIN.height;

export interface Camera {
  readonly horizon: number;
  focal: number;
  back: number;
  height: number;
}
/** Low behind home plate, for batting. */
export const BATTING: Camera = { get horizon() { return 62 + Math.round(spare() * 0.6); }, focal: 215, back: 14, height: 5.6 };
/** Raised behind home plate, so the whole field shows once the ball is hit, with room for buttons either side. */
export const FIELDING: Camera = { get horizon() { return 35 + Math.round(spare() * 0.6); }, focal: 170, back: 60, height: 45 };

/** Projects a point on the field (feet) to the stage. */
export function project(x: number, y: number, z: number, cam: Camera = BATTING) {
  const depth = Math.max(2, y + cam.back);
  const scale = cam.focal / depth;
  return { x: stage.width / 2 + x * scale, y: cam.horizon + (cam.height - z) * scale, scale };
}

const plate = project(0, 0, 0).scale;
/** Turns a drag in canvas pixels into feet at the plate. */
export const feetPerPixel = 1 / plate;

type Ctx = CanvasRenderingContext2D;
const box = (c: Ctx, col: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = col;
  c.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
};

export function drawPark(c: Ctx, sky: { grey: string; sunset: string }, grass: string, cam: Camera) {
  const { width: WIDTH, height: HEIGHT } = stage;
  const HORIZON = cam.horizon;
  const at = (x: number, y: number, z: number) => project(x, y, z, cam);
  const up = HORIZON - 104;
  const tower = Math.round(WIDTH * 0.84);
  const memorial = Math.round(WIDTH * 0.63);
  // Dithered evening sky
  box(c, sky.grey, 0, 0, WIDTH, HORIZON);
  for (let y = 0; y < HORIZON; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const threshold = (((x & 1) * 2 + (y & 1) * 3) % 4) / 4 + 0.12;
      if (y / (HORIZON - 6) > threshold) box(c, sky.sunset, x, y, 1, 1);
    }
  }
  // Skyline: a tower block and the memorial above the trees
  box(c, '#9a9cab', tower, 66 + up, 15, 40);
  for (let y = 69 + up; y < 96 + up; y += 4) for (let x = tower + 2; x < tower + 13; x += 3) box(c, '#c9c4b8', x, y, 1, 2);
  box(c, '#86807c', memorial, 82 + up, 9, 20);
  box(c, '#86807c', memorial + 2, 74 + up, 5, 9);
  box(c, '#86807c', memorial + 4, 64 + up, 1, 11);
  box(c, '#b89a4a', memorial + 3, 66 + up, 3, 1);
  // Trees
  for (let x = -4; x < WIDTH + 4; x += 7) {
    const h = 10 + ((x * 37) % 9) + (x % 3);
    box(c, '#2f3f2c', x, HORIZON - h, 9, h + 2);
    box(c, '#3c4f33', x + 1, HORIZON - h - 2, 6, 4);
    box(c, '#4a5e3a', x + 2, HORIZON - h - 1, 3, 1);
  }
  // Grass, with faint mown bands
  box(c, grass, 0, HORIZON, WIDTH, HEIGHT - HORIZON);
  for (let d = 0; d < 300; d += 24) {
    const near = at(0, d, 0).y;
    const far = at(0, d + 12, 0).y;
    c.fillStyle = '#ffffff12';
    c.fillRect(0, Math.round(far), WIDTH, Math.max(1, Math.round(near - far)));
  }
  for (let i = 0; i < 420; i++) {
    const y = HORIZON + 6 + ((i * 97) % (HEIGHT - HORIZON - 6));
    box(c, i % 3 ? '#5c6033' : '#82854b', (i * 61) % WIDTH, y, 1, cam === BATTING && y > HORIZON + 76 ? 2 : 1);
  }
  // Foul lines and bases
  const b = matchTuning.running.basePath / Math.SQRT2;
  for (const side of [-1, 1]) {
    for (let d = 3; d < 150; d += 0.2) {
      const p = at(side * d, d, 0);
      box(c, '#e8e6d2', p.x, p.y, d < 14 ? 2 : 1, 1);
    }
  }
  for (const [x, y] of [[b, b], [0, b * 2], [-b, b]]) {
    const p = at(x, y, 0);
    box(c, '#ffffff', p.x - 2, p.y - 1, 5, cam === FIELDING ? 3 : 2);
  }
  drawSideline(c, at);
  // Home plate
  const front = at(0, 1.1, 0);
  const back = at(0, -0.6, 0);
  c.fillStyle = '#f7f7f2';
  c.beginPath();
  c.moveTo(front.x - 0.75 * front.scale, front.y);
  c.lineTo(front.x + 0.75 * front.scale, front.y);
  c.lineTo(front.x + 0.75 * front.scale, (front.y + back.y) / 2);
  c.lineTo(back.x, back.y);
  c.lineTo(front.x - 0.75 * front.scale, (front.y + back.y) / 2);
  c.fill();
}

/** The team's things, well outside the foul line, with Arty watching from the cool box. */
function drawSideline(c: Ctx, at: (x: number, y: number, z: number) => { x: number; y: number; scale: number }) {
  const spot = at(-12.2, 4, 0);
  const { x, y } = spot;
  const s = spot.scale * 0.8;
  const part = (col: string, left: number, up: number, w: number, h: number) => box(c, col, x + left * s, y - up * s, w * s, h * s);
  c.fillStyle = '#20242f55';
  c.fillRect(Math.round(x - 4.6 * s), Math.round(y - 0.2 * s), Math.round(6 * s), Math.max(1, Math.round(0.4 * s)));
  // Bags, then the cool box
  part('#4a6a3a', -4.4, 1, 1.5, 1);
  part('#38557e', -2.9, 1.3, 1.6, 1.3);
  part('#20242f', -2.4, 1.6, 0.6, 0.3);
  part('#3f7fb0', -1, 1.2, 2.2, 1.2);
  part('#f2f2f2', -1.1, 1.5, 2.4, 0.4);
  // Arty is a knitted heart: two vessels on top, two lobes, tapering to a point
  part('#58b8b0', -0.45, 3.5, 0.3, 0.4);
  part('#ef9fb0', 0.3, 3.5, 0.3, 0.4);
  part('#c52f2f', -0.75, 3.2, 0.7, 0.5);
  part('#c52f2f', 0.15, 3.2, 0.7, 0.5);
  part('#c52f2f', -0.85, 2.9, 1.8, 0.7);
  part('#c52f2f', -0.6, 2.2, 1.3, 0.4);
  part('#c52f2f', -0.25, 1.9, 0.6, 0.4);
  if (s < 4) return;
  part('#ffffff', -0.5, 2.8, 0.4, 0.4);
  part('#ffffff', 0.2, 2.8, 0.4, 0.4);
  part('#20242f', -0.3, 2.7, 0.2, 0.2);
  part('#20242f', 0.4, 2.7, 0.2, 0.2);
}

/** A small fielder facing the plate, drawn at the size it will appear. */
export function drawFielder(c: Ctx, h: number, armUp = false, shirt = '#4f8fbf', cap = '#2c3a57') {
  const w = c.canvas.width;
  const s = h / 20;
  const mid = w / 2;
  c.clearRect(0, 0, w, c.canvas.height);
  const top = c.canvas.height - h;
  box(c, '#2c3a57', mid - 3 * s, top + 12 * s, 2.4 * s, 8 * s);
  box(c, '#2c3a57', mid + 0.8 * s, top + 12 * s, 2.4 * s, 8 * s);
  box(c, shirt, mid - 4 * s, top + 5 * s, 8 * s, 8 * s);
  box(c, '#c98f6b', mid - 2 * s, top, 4 * s, 5 * s);
  box(c, cap, mid - 2.5 * s, top, 5 * s, 2 * s);
  box(c, '#c98f6b', mid - 6 * s, top + (armUp ? 0 : 6) * s, 2 * s, 6 * s);
  box(c, '#c98f6b', mid + 4 * s, top + 6 * s, 2 * s, 5 * s);
  box(c, '#7a4a28', mid + 3.6 * s, top + 10 * s, 3 * s, 3 * s);
}

export const POSES = ['ready', 'load', 'contact', 'follow', 'bunt'] as const;
export type Pose = (typeof POSES)[number];
type Pt = [number, number];
interface PoseShape {
  hands: Pt;
  elbows: [Pt, Pt];
  bat: Pt;
  feet: [Pt, Pt];
}

const SHAPES: Record<Pose, PoseShape> = {
  ready: { hands: [33, 40], elbows: [[24, 45], [38, 48]], bat: [22, 9], feet: [[22, 104], [40, 102]] },
  load: { hands: [28, 41], elbows: [[20, 45], [36, 48]], bat: [10, 14], feet: [[21, 104], [42, 102]] },
  contact: { hands: [48, 52], elbows: [[36, 51], [44, 47]], bat: [80, 55], feet: [[20, 104], [44, 102]] },
  follow: { hands: [39, 37], elbows: [[31, 46], [44, 44]], bat: [14, 25], feet: [[22, 104], [44, 102]] },
  bunt: { hands: [46, 47], elbows: [[31, 53], [44, 53]], bat: [74, 43], feet: [[20, 104], [40, 104]] },
};
export const BATTER = { width: 86, height: 110, footX: 31 };

export interface Kit {
  body: string;
  pinstripe: string;
  sleeves: string;
  shoulders: string;
}

/** The batter from behind, right-handed for now, in team kit. */
export function drawBatter(c: Ctx, pose: Pose, kit: Kit) {
  const s = SHAPES[pose];
  const line = (col: string, w: number, ...pts: Pt[]) => {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const n = Math.ceil(Math.hypot(bx - ax, by - ay));
      for (let k = 0; k <= n; k++) box(c, col, ax + ((bx - ax) * k) / n - w / 2, ay + ((by - ay) * k) / n - w / 2, w, w);
    }
  };
  const skin = '#c98f6b';
  const trousers = '#383c4e';
  const [left, right] = s.feet;
  line(trousers, 9, [27, 66], [left[0] + 1, 84], [left[0], left[1] - 6]);
  line(trousers, 9, [35, 66], [right[0] - 1, 84], [right[0], right[1] - 6]);
  box(c, '#f2f2f2', left[0] - 5, left[1] - 2, 11, 5);
  box(c, '#f2f2f2', right[0] - 5, right[1] - 2, 12, 5);
  // Far arm, shirt, near arm
  line(kit.sleeves, 7, [39, 39], s.elbows[1]);
  line(skin, 5, s.elbows[1], s.hands);
  box(c, kit.body, 21, 35, 21, 32);
  for (let x = 23; x < 42; x += 4) box(c, kit.pinstripe + '88', x, 40, 1, 27);
  box(c, kit.shoulders, 20, 34, 23, 6);
  box(c, trousers, 21, 65, 21, 5);
  line('#d9b36a', 3, s.hands, s.bat);
  const mid: Pt = [(s.hands[0] + s.bat[0]) / 2, (s.hands[1] + s.bat[1]) / 2];
  line('#e6c684', 5, mid, s.bat);
  line(kit.sleeves, 7, [24, 39], s.elbows[0]);
  line(skin, 5, s.elbows[0], s.hands);
  box(c, '#20242f', s.hands[0] - 3, s.hands[1] - 3, 6, 6);
  // Head and cap
  box(c, skin, 28, 26, 8, 9);
  box(c, skin, 25, 18, 14, 13);
  box(c, kit.sleeves, 24, 13, 16, 10);
  box(c, kit.sleeves, 38, 19, 6, 3);
  // Outline
  const { width: w, height: h } = c.canvas;
  const img = c.getImageData(0, 0, w, h);
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && img.data[(y * w + x) * 4 + 3] > 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) box(c, '#20242f', x, y, 1, 1);
}
