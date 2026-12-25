/** Outside the Tattersalls Tavern after a match at Hyde Park, where somebody is always singing. */
import venues from '../../data/venues.json';
import { mascotOf } from '../sim/edition';
import { isCalm } from '../state/settings';
import { us } from '../state/team';
import { speakerSpots, type Cut } from './art/karaoke';
import { lookOf } from './art/people';
import type { TavernArt } from './art/tattersalls';
import TavernWorker from './art/tavernWorker?worker';
import type { TavernOrder, TavernPicture } from './art/tavernWorker';
import { pubTonight, whoIsOut } from './pubTonight';
import { sound, thump } from './Sound';
import { stage } from './view';

const PUB = venues.venues.find((v) => v.id === 'tattersalls')!;
const ART = PUB.art as unknown as TavernArt;
/** As many of each side as there is room for. */
const ROOM = { ours: 7, theirs: 4 };
/** Pictures a second. The singer moves less often than that, but the lights and the notes do not. */
const RATE = 24;
/** How brightly the rings shine when nothing moves, and at their quietest. */
const [STILL, LOW] = [0.85, 0.22];

export { speakerSpots };

type Layer = { x: number; y: number; picture: HTMLCanvasElement };
interface Show { base: HTMLCanvasElement; movers: { beats: number; frames: Layer[] }[]; front: Layer; rings: { top: Layer; bottom: Layer }[] }

function order(): TavernOrder {
  const { ours, theirs } = whoIsOut();
  const side = (s: typeof ours, room: number) => ({ kit: s.kit, looks: s.ids.slice(0, room).map(lookOf) });
  return { size: { width: stage.width, height: stage.height, detail: stage.detail }, art: ART, crowd: { ours: side(ours, ROOM.ours), theirs: side(theirs, ROOM.theirs), mascot: mascotOf(us()) === 'arty' } };
}
const layer = ({ x, y, w, h, data }: Cut): Layer => {
  const picture = document.createElement('canvas');
  [picture.width, picture.height] = [w, h];
  picture.getContext('2d')!.putImageData(new ImageData(data, w, h), 0, 0);
  return { x, y, picture };
};
async function develop(p: TavernPicture, d: number): Promise<Show> {
  const { picture: base } = layer(p.base);
  await document.fonts.load("700 8px 'PT Serif'").catch(() => {});
  const c = base.getContext('2d')!;
  c.textAlign = 'center';
  for (const { text, x, y, size, colour, serif } of p.words) {
    c.font = serif ? `700 ${Math.round(size * d)}px 'PT Serif'` : `${Math.round(size * d)}px 'Press Start 2P'`;
    c.fillStyle = '#1D1C26';
    c.fillText(text, Math.round((x + 0.6) * d), Math.round((y + 0.8) * d));
    c.fillStyle = colour;
    c.fillText(text, Math.round(x * d), Math.round(y * d));
  }
  return { base, front: layer(p.front), movers: p.movers.map((m) => ({ beats: m.beats, frames: m.frames.map(layer) })), rings: p.rings.map((r) => ({ top: layer(r.top), bottom: layer(r.bottom) })) };
}
/** Tonight's picture, kept, so that every screen after the first has it at once. */
let kept: { key: string; show: Promise<Show>; ready: Show | null; worker: Worker } | null = null;
function tonight() {
  const o = order();
  const key = JSON.stringify([o.size, o.crowd]);
  if (kept?.key === key) return kept;
  kept?.worker.terminate();
  const worker = new TavernWorker();
  const made = { key, worker, ready: null as Show | null, show: new Promise<Show>((done, fail) => {
    worker.onmessage = ({ data }: MessageEvent<TavernPicture>) => {
      worker.terminate();
      void develop(data, o.size.detail).then((show) => done((made.ready = show)), fail);
    };
    worker.onerror = () => {
      worker.terminate();
      if (kept === made) kept = null;
      fail(new Error('Could not paint the pub'));
    };
  }) };
  made.show.catch((e: Error) => console.error(e.message));
  worker.postMessage(o);
  return (kept = made);
}
/** Has the pub painted before anyone gets there, if that is where they are going. */
export function prepareTavern() {
  if (pubTonight() === PUB.id) tonight();
}

/** Where the notes come from and how each one drifts. */
const NOTES = Array.from({ length: 6 }, (_, i) => ({ from: i % 2, start: i / 6, lean: [-9, 7, -3, 12, 3, -12][i], double: i % 3 === 1, wave: i * 1.7 }));
function note(c: CanvasRenderingContext2D, x: number, y: number, d: number, double: boolean, alpha: number) {
  const dot = (colour: string, dx: number, dy: number, w: number, h: number) => {
    c.fillStyle = colour;
    c.fillRect(Math.round((x + dx) * d), Math.round((y + dy) * d), Math.round(w * d), Math.round(h * d));
  };
  c.globalAlpha = alpha;
  for (const [colour, off] of [['#20242f', 0.8], ['#fffaf0', 0]] as const) {
    for (const at of double ? [0, 5] : [0]) {
      dot(colour, at + off, off, 3, 2);
      dot(colour, at + 0.5 + off, off - 0.5, 2, 3);
      dot(colour, at + 2 + off, off - 7, 1, 8);
    }
    if (double) dot(colour, 2 + off, off - 7.5, 6, 2);
    else {
      dot(colour, 3 + off, off - 6.5, 1, 2);
      dot(colour, 4 + off, off - 5.5, 1, 2);
    }
  }
  c.globalAlpha = 1;
}

/** The moment to draw: how far through the song in beats, how lit the rings are, and whether anything moves. */
interface Moment { beat: number; top: number; bottom: number }
function moment(now: number): Moment {
  const heard = sound.hearing;
  if (heard) {
    const [top, bottom] = thump(heard.tune, heard.at);
    return { beat: heard.at / 2, top: LOW + (1 - LOW) * top, bottom: LOW + (1 - LOW) * bottom };
  }
  // Nothing to hear, so they breathe gently at an easy pace.
  const beat = (now / 1000) * 1.6;
  return { beat, top: 0.5 + 0.2 * Math.sin(beat * Math.PI), bottom: 0.5 + 0.2 * Math.sin(beat * Math.PI + 1.2) };
}
function paint(c: CanvasRenderingContext2D, show: Show, { beat, top, bottom }: Moment, whole: boolean) {
  const d = stage.detail;
  const { moving, speakers } = speakerSpots(stage);
  const put = ({ x, y, picture }: Layer) => c.drawImage(picture, x, y);
  c.save();
  if (whole) c.drawImage(show.base, 0, 0);
  else {
    const [x, y, w, h] = [0, Math.max(0, Math.floor(moving.top * d)), Math.min(show.base.width, Math.ceil(moving.width * d)), show.base.height - Math.max(0, Math.floor(moving.top * d))];
    c.drawImage(show.base, x, y, w, h, x, y, w, h);
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
  }
  for (const { beats, frames } of show.movers) put(frames[Math.floor(((beat % beats) / beats) * frames.length) % frames.length]);
  put(show.front);
  for (const ring of show.rings) {
    c.globalAlpha = top;
    put(ring.top);
    c.globalAlpha = bottom;
    put(ring.bottom);
  }
  c.globalAlpha = 1;
  for (const n of NOTES) {
    const age = (beat / 12 + n.start) % 1;
    const from = speakers[n.from];
    note(c, from.left + from.width / 2 + n.lean * age * 1.6 + Math.sin(age * 9 + n.wave) * 3, from.top - 9 - age * 62, d, n.double, Math.min(1, age * 8, (1 - age) * 3));
  }
  c.restore();
}

/** The pub behind a menu, filling the screen. It plays for as long as it is on it. */
export function tavernBackdrop(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = 'backdrop tavern';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', PUB.name);
  canvas.style.background = `linear-gradient(${ART.tiles} 13%, ${ART.front} 13% 80%, ${ART.paving} 80%)`;
  const c = canvas.getContext('2d')!;
  let show: Show | null = null;
  const size = () => {
    const now = tonight();
    const fit = (s: Show) => {
      if (kept !== now) return;
      show = s;
      [canvas.width, canvas.height] = [s.base.width, s.base.height];
      paint(c, s, isCalm() ? { beat: 0, top: STILL, bottom: STILL } : moment(performance.now()), true);
      canvas.dataset.ready = 'true';
    };
    if (now.ready) fit(now.ready);
    else void now.show.then(fit, () => {});
  };
  size();
  let seen = false;
  let last = 0;
  const again = () => canvas.isConnected && size();
  addEventListener('stagechange', again);
  const tick = (now: number) => {
    if (canvas.isConnected) seen = true;
    // Gone for good, or never put up at all
    else if (seen || (last && now - last > 5000)) return removeEventListener('stagechange', again);
    last ||= now;
    if (seen && show && !isCalm() && now - last >= 1000 / RATE - 4) {
      last = now;
      paint(c, show, moment(now), false);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return canvas;
}
