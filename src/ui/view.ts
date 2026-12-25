import { matchTuning } from '../sim/config';

/** The smallest stage, in game pixels. Every phone shows at least this much, and wider ones see more park. */
export const MIN = { width: 320, height: 180 };
/** The stage as it is now. detail is how many art pixels fit in a game pixel. main.ts sets it to fill the screen. */
export const stage = { ...MIN, detail: 2 };
const spare = () => stage.height - MIN.height;

export interface Camera {
  readonly horizon: number;
  focal: number;
  back: number;
  height: number;
  /** Shows part of the picture, this much bigger, starting from panX, panY. */
  zoom: number;
  panX: number;
  panY: number;
}
const still = { zoom: 1, panX: 0, panY: 0 };
/** Low behind home plate, for batting. */
export const BATTING: Camera = { get horizon() { return 62 + Math.round(spare() * 0.6); }, focal: 215, back: 14, height: 5.6, ...still };
/** Raised behind home plate, so the whole field shows once the ball is hit, with room for buttons either side. */
export const FIELDING: Camera = { get horizon() { return 34 + Math.round(spare() * 0.6); }, focal: 180, back: 48, height: 35, ...still };
/** How much bigger the close picture of a park is painted. */
export const PAINTED = matchTuning.flow.camera.play;
/** The same view, closer, following the ball. */
export const CLOSE: Camera = { ...FIELDING, get horizon() { return FIELDING.horizon; }, zoom: PAINTED };

/** Projects a point on the field (feet) to the stage. */
export function project(x: number, y: number, z: number, cam: Camera = BATTING) {
  const scale = cam.focal / Math.max(2, y + cam.back);
  const px = stage.width / 2 + x * scale;
  const py = cam.horizon + (cam.height - z) * scale;
  return { x: (px - cam.panX) * cam.zoom, y: (py - cam.panY) * cam.zoom, scale: scale * cam.zoom };
}
/** The strip along the top that the scoreboard covers. */
export const SCOREBOARD = 32;
/** Points a camera at a spot on the picture, never showing anything past its edge. The spot ends up in the middle of what is not behind the scoreboard, or a little aside of it. */
export function look(cam: Camera, x: number, y: number, aside = 0) {
  const size = 1 - 1 / cam.zoom;
  // To a whole art pixel, so the ground and the people on it always move together.
  const step = cam.zoom * stage.detail;
  const keep = (v: number, room: number) => Math.floor(Math.min(room * size, Math.max(0, v)) * step + 0.001) / step;
  cam.panX = keep(x - (stage.width / 2 + aside) / cam.zoom, stage.width);
  cam.panY = keep(y - (stage.height + SCOREBOARD) / 2 / cam.zoom, stage.height);
}

/** Turns a drag in game pixels into feet at the plate. */
export const feetPerPixel = 1 / project(0, 0, 0).scale;
