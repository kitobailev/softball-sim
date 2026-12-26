import type { Cut } from './karaoke';
import { london, type MapArt, type Stop } from './london';
import { Brush } from './paint';

export interface MapOrder { size: { width: number; height: number; detail: number }; art: MapArt; stops: Stop[]; summer: number }
self.onmessage = ({ data: { size, art, stops, summer } }: MessageEvent<MapOrder>) => {
  const b = new Brush(size.width, size.height, size.detail);
  london(b, size, art, stops, summer);
  const made: Cut = { x: 0, y: 0, w: b.w, h: b.h, data: b.data as Uint8ClampedArray<ArrayBuffer> };
  self.postMessage(made, { transfer: [made.data.buffer] });
};
