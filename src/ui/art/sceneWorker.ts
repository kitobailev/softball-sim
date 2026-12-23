import { stage } from '../view';
import { paintScene, type Scene } from './scene';

export interface SceneOrder { id: number; size: typeof stage; scene: Scene }
export interface ScenePicture { id: number; w: number; h: number; data: Uint8ClampedArray<ArrayBuffer> }

self.onmessage = ({ data: o }: MessageEvent<SceneOrder>) => {
  Object.assign(stage, o.size);
  const b = paintScene(o.scene);
  const data = b.data as Uint8ClampedArray<ArrayBuffer>;
  self.postMessage({ id: o.id, w: b.w, h: b.h, data } satisfies ScenePicture, { transfer: [data.buffer] });
};
