import formats from '../../../data/report-formats.json';
import { kitOf, kitsFor, mascotOf } from '../../sim/edition';
import { ourSide } from '../../sim/facts';
import type { MatchState } from '../../sim/match';
import { Brush, mix, ramp, rgb } from './paint';
import { BATTER_POSES, drawArty, drawPerson, lookOf, POSES, type Pose } from './people';

/** Size of a panel in game pixels, and how many art pixels each is drawn with. */
const [W, H, DENSITY] = [120, 80, 3];
const FLOOR = 72;
export type PanelArt = Exclude<keyof typeof formats.comic, 'grass'>;

/** One comic panel: rays, dots, grass, and whoever it is about. */
export function comicPanel(kind: PanelArt, match: MatchState, who?: string): HTMLCanvasElement {
  const b = new Brush(W, H, DENSITY);
  const [light, dark] = formats.comic[kind].map(rgb);
  const grass = ramp(formats.comic.grass);
  const [cx, cy] = [W * 0.5, H * 0.62];
  for (let y = 0; y < b.h; y++)
    for (let x = 0; x < b.w; x++) {
      const [px, py] = [x / DENSITY, y / DENSITY];
      if (py > FLOOR - 8 + Math.sin(px / 19) * 1.5) {
        b.dot(x, y, grass[py > FLOOR + 3 ? 1 : 2]);
        continue;
      }
      const ray = Math.floor(((Math.atan2(py - cy, px - cx) / Math.PI + 1) * 11) % 2) === 0;
      // Printed dots, bigger towards the edges
      const far = Math.hypot(px - cx, py - cy) / 70;
      const dot = Math.hypot((px % 4) - 2, (py % 4) - 2) < far * 2;
      b.dot(x, y, dot ? dark : ray ? mix(light, dark, 0.35) : light);
    }
  const team = match.teams[ourSide(match)];
  const [kit] = kitsFor(kitOf(team.id), match.teams[1 - ourSide(match)].id);
  const look = lookOf(Object.values(team.players).find((p) => p.name === who)?.id ?? 'anyone');
  const arty = mascotOf(team.id) === 'arty';
  const stand = (pose: Pose, x: number, size = 9) => {
    b.shape(mix(grass[1], [0, 0, 0], 0.3), Array.from({ length: 12 }, (_, i): [number, number] => [x + Math.cos((i / 6) * Math.PI) * size * 1.5, FLOOR + 1 + Math.sin((i / 6) * Math.PI) * size * 0.25]));
    drawPerson(b, x, FLOOR, size, pose, kit, look);
  };
  const ball = (x: number, y: number, r: number, from?: [number, number]) => {
    if (from) for (const o of [-1.6, 0, 1.6]) b.line(rgb('#FFFFFF'), from[0], from[1] + o, x, y + o, 0.7, 0.8);
    b.limb(ramp('#F2F0E2'), x, y, r, x, y, r);
    b.line(rgb('#C52F2F'), x - r * 0.5, y - r * 0.6, x - r * 0.2, y + r * 0.6, 0.5);
  };
  if (kind === 'slam' || kind === 'beamer') {
    stand(BATTER_POSES.through2, 42);
    ball(103, 13, 4, [60, 38]);
  } else if (kind === 'catch') {
    stand(POSES.reach, 58);
    ball(63, 10, 3.4, [92, 3]);
  } else if (kind === 'drop') {
    stand(POSES.crouch, 52);
    ball(78, FLOOR - 1, 3.6, [64, 46]);
  } else if (kind === 'double') {
    stand(POSES.throw, 40);
    ball(98, 27, 3.8, [62, 32]);
  } else if (kind === 'strikeout') {
    stand(POSES.release, 60);
    ball(50, 20, 4, [57, 33]);
  } else if (kind === 'end') {
    stand(POSES.cheer, 60);
    if (arty) drawArty(b, 92, FLOOR + 1, 9);
  } else if (arty) drawArty(b, 60, FLOOR, 17);
  else {
    // Nobody in particular, warming up
    stand(BATTER_POSES.ready0, 40);
    ball(84, 30, 4, [104, 20]);
  }
  const canvas = document.createElement('canvas');
  canvas.width = b.w;
  canvas.height = b.h;
  b.to(canvas.getContext('2d')!);
  return canvas;
}
