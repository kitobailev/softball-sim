import { unit, type Light } from './body';
import { Brush, clamp } from './paint';
import { drawPerson, type Kit, type Look, type Pose } from './people';

/** One picture of one person. Everything needed to draw it, so it can be done anywhere. */
export interface FigureOrder {
  key: string;
  /** Art pixels to the foot. */
  size: number;
  /** Feet either side of where they stand. */
  box: { left: number; right: number; up: number; down: number };
  pose: Pose;
  kit: Kit;
  look: Look;
  light: Light;
  tip: number;
}
export interface FigurePicture {
  key: string;
  w: number;
  h: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}
export function paintFigure({ key, size, box, pose, kit, look, light, tip }: FigureOrder): FigurePicture {
  const b = new Brush(Math.ceil((box.left + box.right) * size), Math.ceil((box.up + box.down) * size));
  drawPerson(b, Math.round(box.left * size), Math.round(box.up * size), size, pose, kit, look, { light, tip });
  if (size > 12) b.outline();
  return { key, w: b.w, h: b.h, data: b.data as Uint8ClampedArray<ArrayBuffer> };
}

/** The light in a park, from how far across the picture its sun is. People are always lit a little from the front as well. */
export function lightFrom(across: number): Light {
  const x = clamp((across - 0.5) * 2, -1, 1);
  return { sun: unit([(Math.abs(x) < 0.45 ? 0.45 * (Math.sign(x) || 1) : x) * 0.95, -0.5, 0.8]) };
}
/** Eight ways to face. The nearest one to a direction on the field, in feet across and away. */
export const WAYS = 8;
export const facing = (x: number, y: number) => (Math.round((Math.atan2(x, -y) / (Math.PI * 2)) * WAYS) + WAYS) % WAYS;
export const faced = (pose: Pose, way: number): Pose => ({ ...pose, face: pose.face + (way / WAYS) * Math.PI * 2 });
