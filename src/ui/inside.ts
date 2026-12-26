/** The inside of the pub, behind everything that happens there: the evening, a tip, the quiz and the chicken game. */
import roomData from '../../data/rooms.json';
import venues from '../../data/venues.json';
import { mascotOf } from '../sim/edition';
import { us } from '../state/team';
import type { Cut } from './art/karaoke';
import { lookOf } from './art/people';
import TavernWorker from './art/tavernWorker?worker';
import type { RoomOrder } from './art/tavernWorker';
import { pubTonight, whoIsOut } from './pubTonight';
import { stage } from './view';

/** Everyone there could ever be room for. */
const ROOM = { ours: 8, theirs: 2 };
const placeTonight = () => venues.venues.find((v) => v.id === pubTonight())! as { name: string; room?: string };
export const roomTonight = () => roomData.rooms.find((r) => r.id === placeTonight().room) ?? roomData.rooms[0];

/** Tonight's picture, kept, so that every screen after the first has it at once. */
let kept: { key: string; worker: Worker; picture: Promise<ImageData>; ready: ImageData | null } | null = null;
function tonight() {
  const { ours, theirs } = whoIsOut();
  const side = (s: typeof ours, room: number) => ({ kit: s.kit, looks: s.ids.slice(0, room).map(lookOf) });
  const order: RoomOrder = { size: { width: stage.width, height: stage.height, detail: stage.detail }, room: roomTonight(), crowd: { ours: side(ours, ROOM.ours), theirs: side(theirs, ROOM.theirs), mascot: mascotOf(us()) === 'arty' } };
  const key = JSON.stringify([order.size, order.room.id, order.crowd]);
  if (kept?.key === key) return kept;
  kept?.worker.terminate();
  const worker = new TavernWorker();
  const made: NonNullable<typeof kept> = { key, worker, ready: null, picture: new Promise((done, fail) => {
    worker.onmessage = ({ data: { data, w, h } }: MessageEvent<Cut>) => {
      worker.terminate();
      done((made.ready = new ImageData(data, w, h)));
    };
    worker.onerror = () => {
      worker.terminate();
      if (kept === made) kept = null;
      fail(new Error('Could not paint the inside of the pub'));
    };
  }) };
  made.picture.catch((e: Error) => console.error(e.message));
  worker.postMessage(order);
  return (kept = made);
}
/** Has the room painted while they are still outside. */
export const prepareInside = () => void tonight();

export function insideBackdrop(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = 'backdrop inside';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `Inside ${placeTonight().name}`);
  const { ceiling, wall, dado, floor } = roomTonight();
  canvas.style.background = `linear-gradient(${ceiling} 20%, ${wall} 20% 49%, ${dado} 49% 69%, ${floor} 69%)`;
  const put = (p: ImageData) => {
    [canvas.width, canvas.height] = [p.width, p.height];
    canvas.getContext('2d')!.putImageData(p, 0, 0);
    canvas.dataset.ready = 'true';
  };
  const paint = () => {
    const now = tonight();
    if (now.ready) put(now.ready);
    else void now.picture.then((p) => kept === now && put(p), () => {});
  };
  paint();
  const again = () => (canvas.isConnected ? paint() : removeEventListener('stagechange', again));
  addEventListener('stagechange', again);
  return canvas;
}
