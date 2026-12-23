import type Phaser from 'phaser';
import type { Rating } from '../sim/contact';

/** How long it lasts, in seconds. Over before the view changes, so the ball is never hidden. */
export const BURST = 0.2;
/** Rays, how far they reach, and how bold they are. */
const LOOKS: Record<Rating, { rays: number; reach: number; wide: number; colours: number[] }> = {
  ok: { rays: 0, reach: 9, wide: 0, colours: [0xd9ccb0, 0xb8a888] },
  good: { rays: 6, reach: 15, wide: 1, colours: [0xffffff, 0xffe9a8] },
  excellent: { rays: 10, reach: 24, wide: 1.6, colours: [0xffffff, 0xffd75e] },
  perfect: { rays: 16, reach: 40, wide: 2.2, colours: [0xffd75e, 0xfff3c4] },
};

/** Where bat meets ball: a puff, a spark, a star burst, or a gold flash with rays. With less movement it is one still mark. */
export function drawBurst(g: Phaser.GameObjects.Graphics, x: number, y: number, rating: Rating, age: number, still: boolean) {
  const { rays, reach, wide, colours } = LOOKS[rating];
  const t = still ? 0.6 : Math.min(1, age / BURST);
  const size = still ? reach * 0.6 : reach;
  const out = 1 - (1 - t) ** 2;
  const fade = still ? 1 : 1 - t ** 3;
  if (!rays) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.5;
      const r = (still ? 1.4 : 2.6) * (1 - t * 0.4);
      g.fillStyle(colours[i % 2], fade * 0.85).fillRect(x + Math.cos(a) * size * out - r / 2, y + Math.sin(a) * size * out - r / 2, r, r);
    }
    return;
  }
  // One soft swell of gold that only ever fades
  if (rating === 'perfect' && !still) g.fillStyle(colours[0], 0.45 * (1 - t)).fillCircle(x, y, 10 + size * 0.6 * out);
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + 0.3;
    const far = size * (i % 2 ? 0.65 : 1) * (0.35 + 0.65 * out);
    const near = far * (0.3 + 0.4 * out);
    g.lineStyle(i % 2 ? wide * 0.6 : wide, colours[i % 2], fade).lineBetween(x + Math.cos(a) * near, y + Math.sin(a) * near, x + Math.cos(a) * far, y + Math.sin(a) * far);
  }
}
