import type { Ground } from '../../sim/config';
import { stage, type Camera } from '../view';
import { Body } from './body';
import { evening, groupInto, warm, type GroupOrder } from './group';
import { paintPark, parkArt } from './parks';

export interface PhotoOrder {
  size: typeof stage;
  venue: string;
  ground: Ground;
  group: GroupOrder;
  /** Where the middle of the group stands, and game pixels to the foot. */
  x: number;
  y: number;
  scale: number;
}
export interface PhotoPicture { w: number; h: number; data: Uint8ClampedArray<ArrayBuffer> }
/** How far the camera looks down on the group. */
const TIP = 0.17;

self.onmessage = ({ data: o }: MessageEvent<PhotoOrder>) => {
  Object.assign(stage, o.size);
  // Standing where a photographer would, so the grass meets everyone's feet at the right size
  const away = 12;
  const horizon = Math.round(o.y - o.scale * 5.4);
  const cam: Camera = { horizon, focal: o.scale * 19, back: 19 - away, height: (o.y - horizon) / o.scale, zoom: 1, panX: 0, panY: 0 };
  const b = paintPark(cam, stage.detail, o.venue, o.ground, null);
  const body = new Body(o.scale * stage.detail);
  groupInto(body, o.group);
  const light = evening(parkArt(o.venue).sun.x);
  body.ground(b, o.x, o.y, o.scale, light, TIP, 0.55);
  body.paint(b, o.x, o.y, o.scale, light, TIP);
  warm(b);
  const data = b.data as Uint8ClampedArray<ArrayBuffer>;
  self.postMessage({ w: b.w, h: b.h, data } satisfies PhotoPicture, { transfer: [data.buffer] });
};
