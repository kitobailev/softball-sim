import type { MatchState } from '../../sim/match';
import type { Shot } from '../../sim/shots';
import { stage } from '../view';
import type { Scene } from './scene';
import type { SceneOrder, ScenePicture } from './sceneWorker';
import SceneWorker from './sceneWorker?worker';
import { PRINT, stageShot } from './staging';
import { teamPrint } from './teamPhoto';

export interface MomentPicture {
  canvas: HTMLCanvasElement;
  /** When it has been painted, or could not be. */
  ready: Promise<void>;
}
const done = new Map<string, MomentPicture>();
/** Enough for one match in every format. */
const KEEP = 12;

let worker: Worker | null = null;
let last = 0;
const waiting = new Map<number, { finish(p: ImageData): void; fail(): void }>();
/** One at a time, away from the main thread, so reading never stalls. */
export function paint(scene: Scene, size: typeof stage = { ...PRINT } as typeof stage): Promise<ImageData> {
  worker ??= Object.assign(new SceneWorker(), {
    onmessage: ({ data: p }: MessageEvent<ScenePicture>) => {
      waiting.get(p.id)?.finish(new ImageData(p.data, p.w, p.h));
      waiting.delete(p.id);
      if (!waiting.size) stop();
    },
    onerror: () => {
      for (const w of waiting.values()) w.fail();
      waiting.clear();
      stop();
    },
  });
  const id = ++last;
  return new Promise((finish, fail) => {
    waiting.set(id, { finish, fail: () => fail(new Error('Could not paint the picture')) });
    worker!.postMessage({ id, size, scene } satisfies SceneOrder);
  });
}
function stop() {
  worker?.terminate();
  worker = null;
}

/** A picture of one moment from a match. Asking again gives back the same one. */
export function momentPicture(s: MatchState, shot: Shot): MomentPicture {
  const key = JSON.stringify([s.rng, s.log.length, s.line, s.venue, s.ground, s.costume, shot.type, shot.at, shot.frame]);
  const had = done.get(key);
  if (had) return had;
  const canvas = document.createElement('canvas');
  canvas.className = 'moment';
  [canvas.width, canvas.height] = [PRINT.width * PRINT.detail, PRINT.height * PRINT.detail];
  const picture = shot.type === 'team' || shot.type === 'cup' ? teamPrint(s, PRINT, shot.type === 'cup') : paint(stageShot(s, shot));
  const ready = picture.then(
    (p) => {
      canvas.getContext('2d')!.putImageData(p, 0, 0);
      canvas.dataset.ready = 'true';
    },
    () => {
      canvas.dataset.failed = 'true';
      done.delete(key);
    },
  );
  const made = { canvas, ready };
  done.set(key, made);
  if (done.size > KEEP) done.delete(done.keys().next().value!);
  return made;
}
