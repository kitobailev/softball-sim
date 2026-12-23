import type { Ground } from '../../sim/config';
import { BATTING, CLOSE, FIELDING, stage } from '../view';
import { paintPark } from './parks';

export interface ParkOrder { id: number; size: typeof stage; venue: string; ground: Ground; mascot: string | null }
export interface ParkPicture { id: number; view: 'bat' | 'field' | 'close'; w: number; h: number; data: Uint8ClampedArray<ArrayBuffer> }

/** Paints parks away from the main thread, so the game never stutters while it happens. */
self.onmessage = ({ data: order }: MessageEvent<ParkOrder>) => {
  Object.assign(stage, order.size);
  for (const [view, cam] of [['bat', BATTING], ['field', FIELDING], ['close', CLOSE]] as const) {
    const b = paintPark(cam, stage.detail * cam.zoom, order.venue, order.ground, order.mascot);
    const data = b.data as Uint8ClampedArray<ArrayBuffer>;
    self.postMessage({ id: order.id, view, w: b.w, h: b.h, data } satisfies ParkPicture, { transfer: [data.buffer] });
  }
};
