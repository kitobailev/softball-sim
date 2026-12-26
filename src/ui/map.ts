/** The little map of London: open to look at, and the short way to the park and on to the pub. */
import mapData from '../../data/map.json';
import { kitOf, waitingOf } from '../sim/edition';
import { legFor, placesFor, summerOn, tonightFor, trail, type Place } from '../sim/outings';
import { isCalm } from '../state/settings';
import { us } from '../state/team';
import type { Cut } from './art/karaoke';
import MapWorker from './art/mapWorker?worker';
import type { MapOrder } from './art/mapWorker';
import { Brush } from './art/paint';
import { drawPerson, lookOf } from './art/people';
import { batBag, STRIDE, wheelingPose } from './art/waiting';
import { h } from './dom';
import { screen, small } from './screens';
import { partOf, put } from './seasonWords';
import { stage } from './view';
import { text } from './words';

const words = text.map;
const share = (x: number, y: number) => ({ left: `${(x / 320) * 100}%`, top: `${(y / 180) * 100}%` });
/** Outside a season it is always the start of summer. */
const FIRST = mapData.summer.from;

/** The last map painted, kept, as a journey is only seconds long. */
let kept: { key: string; worker: Worker; picture: Promise<ImageData>; ready: ImageData | null } | null = null;
function painted(day: string) {
  const order: MapOrder = { size: { width: stage.width, height: stage.height, detail: stage.detail }, art: mapData, stops: placesFor(us()).map((p) => p.map), summer: summerOn(day) };
  const key = JSON.stringify([order.size, order.stops, order.summer]);
  if (kept?.key === key) return kept;
  kept?.worker.terminate();
  const worker = new MapWorker();
  const made: NonNullable<typeof kept> = { key, worker, ready: null, picture: new Promise((done, fail) => {
    worker.onmessage = ({ data: { data, w, h } }: MessageEvent<Cut>) => {
      worker.terminate();
      done((made.ready = new ImageData(data, w, h)));
    };
    worker.onerror = () => {
      worker.terminate();
      if (kept === made) kept = null;
      fail(new Error('Could not paint the map'));
    };
  }) };
  made.picture.catch((e: Error) => console.error(e.message));
  worker.postMessage(order);
  return (kept = made);
}
/** Has the map painted before it is wanted. */
export const prepareMap = (day = FIRST) => void painted(day);

function paper(day: string): HTMLCanvasElement {
  const canvas = h('canvas', { class: 'backdrop map-paper', role: 'img', 'aria-label': put(words.label, { places: placesFor(us()).map((p) => p.name).join(', ') }) });
  canvas.style.background = mapData.colours.land;
  const show = (p: ImageData) => {
    [canvas.width, canvas.height] = [p.width, p.height];
    canvas.getContext('2d')!.putImageData(p, 0, 0);
    canvas.dataset.ready = 'true';
  };
  const paint = () => {
    const now = painted(day);
    if (now.ready) show(now.ready);
    else void now.picture.then((p) => kept === now && show(p), () => {});
  };
  paint();
  const again = () => (canvas.isConnected ? paint() : removeEventListener('stagechange', again));
  addEventListener('stagechange', again);
  return canvas;
}
/** The dots between two places. With seconds, they turn up one after another. */
function dots(a: Place, b: Place, seconds = 0) {
  const all = trail([a.map.x, a.map.y], [b.map.x, b.map.y]);
  return { all, el: h('div', { class: seconds ? 'trail drawing' : 'trail', 'aria-hidden': 'true' }, ...all.map(([x, y], i) => {
    // None on top of either place
    if ([all[0], all[all.length - 1]].some(([p, q]) => Math.hypot(x - p, y - q) < 9)) return null;
    const dot = h('i');
    Object.assign(dot.style, share(x, y), seconds && { animationDelay: `${(i / (all.length - 1)) * seconds}s` });
    return dot;
  })) };
}
const nameOf = (p: Place) => p.map.label ?? p.name;

/** Everywhere we go, to look at for as long as anybody likes. */
export function mapScreen(o: { day: string; /** Tonight's park, if there is a match. */ park: string | null; onBack(): void }) {
  const tonight = tonightFor(us(), o.park);
  const title = h('h1', {}, words.title);
  const about = h('p', { 'aria-live': 'polite' }, words.tap);
  const pins = placesFor(us()).map((p) => {
    const at = tonight.indexOf(p);
    const pin = h('button', { class: at < 0 ? 'pin' : 'pin tonight', 'aria-pressed': 'false', onclick: () => {
      for (const other of pins) other.setAttribute('aria-pressed', `${other === pin}`);
      title.textContent = p.name;
      about.textContent = p.about;
    } }, h('span', {}, at >= 0 && h('b', {}, tonight.length > 1 ? `${at + 1}` : words.tonight), nameOf(p)));
    Object.assign(pin.style, share(p.map.x, p.map.y));
    return pin;
  });
  return screen('london', paper(o.day), ...tonight.slice(1).map((p, i) => dots(tonight[i], p).el), ...pins, h('div', { class: 'strip' }, h('div', {}, title, about), h('div', { class: 'when' }, h('small', {}, partOf(o.day)), small(words.back, o.onBack))));
}

/** Whoever brings the bats, small enough for a map, in the pictures it takes to walk. */
function walker(way: 1 | -1) {
  const who = waitingOf(us());
  if (!who) return null;
  const s = mapData.journey.walker;
  const [w, tall] = [6.4 * s, 7.4 * s];
  const canvas = h('canvas', { class: 'walker', 'aria-hidden': 'true' });
  const frames = Array.from({ length: STRIDE }, (_, i) => {
    const b = new Brush(w, tall, stage.detail);
    batBag(b, w / 2 - way * 1.7 * s, tall - 0.7 * s, s);
    drawPerson(b, w / 2, tall - 0.7 * s, s, wheelingPose(i, way), kitOf(us()), lookOf(who.who));
    return new ImageData(b.data as Uint8ClampedArray<ArrayBuffer>, b.w, b.h);
  });
  [canvas.width, canvas.height] = [frames[0].width, frames[0].height];
  Object.assign(canvas.style, { width: `calc(${w} * var(--u))`, height: `calc(${tall} * var(--u))` });
  const show = (i: number) => canvas.getContext('2d')!.putImageData(frames[i % STRIDE], 0, 0);
  show(0);
  return { canvas, show };
}

/**
 * The way to the park, or on to the pub, in a couple of seconds. It goes on by itself, and one tap anywhere is
 * enough to be there. With less movement the whole line is there from the start and nothing moves.
 * Returns nothing if there is no saying where either end is, and then there is nothing to show.
 */
export function journeyScreen(o: { park: string; to: 'park' | 'pub'; day?: string; onDone(): void }): HTMLElement | null {
  const leg = legFor(us(), o.park, o.to);
  if (!leg) return null;
  const [a, b] = leg;
  const calm = isCalm();
  const seconds = mapData.journey[o.to];
  const { all, el: line } = dots(a, b, calm ? 0 : seconds);
  const going = walker(b.map.x < a.map.x ? -1 : 1);
  let over = false;
  const done = () => {
    if (over) return;
    over = true;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    o.onDone();
  };
  const ends = leg.map((p) => {
    const el = h('div', { class: 'pin tonight' }, h('span', {}, nameOf(p)));
    Object.assign(el.style, share(p.map.x, p.map.y));
    return el;
  });
  const el = screen('london journey', paper(o.day ?? FIRST), line, ...ends, going?.canvas, h('button', { class: 'over', onclick: done }, h('span', { class: 'strip' }, h('b', {}, put(o.to === 'park' ? words.off : words.on, { place: b.name })), h('small', {}, words.skip))));
  let frame = 0;
  let began = 0;
  const stand = (t: number) => {
    const at = t * (all.length - 1);
    const i = Math.min(all.length - 2, Math.floor(at));
    const [p, q, part] = [all[i], all[i + 1], at - i];
    Object.assign(going!.canvas.style, share(p[0] + (q[0] - p[0]) * part, p[1] + (q[1] - p[1]) * part));
  };
  const step = (now: number) => {
    if (!el.isConnected) return;
    began ||= now;
    const t = Math.min(1, (now - began) / 1000 / seconds);
    stand(t);
    going!.show(t === 1 ? 0 : Math.floor((now - began) / 130));
    if (t < 1) frame = requestAnimationFrame(step);
  };
  if (going) {
    stand(calm ? 1 : 0);
    if (!calm) frame = requestAnimationFrame(step);
  }
  // By the clock, so that it always ends, whatever the phone is doing
  const timer = window.setTimeout(() => el.isConnected && done(), (seconds + mapData.journey.stay) * 1000);
  return el;
}
