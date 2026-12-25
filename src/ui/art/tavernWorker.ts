import { karaoke, type Crowd, type Cut, type Karaoke, type OnStage } from './karaoke';
import { Brush } from './paint';
import { tattersalls, type TavernArt } from './tattersalls';

export interface TavernOrder { size: { width: number; height: number; detail: number }; art: TavernArt; crowd: Crowd; stage?: OnStage }
/** Words to put on the picture afterwards, as fonts are only on the main thread. */
export interface Words { text: string; x: number; y: number; size: number; colour: string; serif?: boolean }
export interface TavernPicture extends Karaoke { base: Cut; words: Words[] }

self.onmessage = ({ data: { size, art, crowd, stage } }: MessageEvent<TavernOrder>) => {
  const b = new Brush(size.width, size.height, size.detail);
  const words: Words[] = [];
  tattersalls(b, size, art, (text, x, y, px, colour, serif) => void words.push({ text, x, y, size: px, colour, serif }));
  const show = karaoke(b, size, crowd, stage);
  const base: Cut = { x: 0, y: 0, w: b.w, h: b.h, data: b.data as Uint8ClampedArray<ArrayBuffer> };
  const cuts = [base, show.front, ...show.movers.flatMap((m) => [...m.frames, ...(m.levels?.flat() ?? []), ...(m.finish ? [m.finish] : [])]), ...show.rings.flatMap((r) => [r.top, r.bottom])];
  self.postMessage({ ...show, base, words } satisfies TavernPicture, { transfer: cuts.map((c) => c.data.buffer) });
};
