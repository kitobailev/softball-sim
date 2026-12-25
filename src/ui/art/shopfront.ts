import { mix, noise, rgb, step, type Brush, type Rgb } from './paint';

/** Puts words on the picture, once the lettering has loaded. serif is for a painted sign. */
export type Write = (text: string, x: number, y: number, size: number, colour: string, serif?: boolean) => void;
export interface Size { width: number; height: number }

const WHITE = rgb('#F6F2E8');
/** The size a pub is laid out at. A wider phone spreads it out, and a taller one sees more of the wall above. */
export const TALL = 180;
export const WIDE = 320;

/** What any painted wooden front is made of. */
export function shopfront(b: Brush, { width: W, height: H }: Size, front: Rgb, shade: Rgb) {
  const { d } = b;
  const light = mix(front, WHITE, 0.3);
  const [k, up] = [W / WIDE, H - TALL];
  const X = (x: number) => x * k;
  const Y = (y: number) => y + up;
  const box = (c: Rgb, x0: number, y0: number, x1: number, y1: number, alpha = 1) => b.rect(c, X(x0), Y(y0), X(x1) - X(x0), y1 - y0, alpha);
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
  return { X, Y, box, wood, panel, light };
}
