import { kitOf, waitingOf } from '../sim/edition';
import { isCalm } from '../state/settings';
import { us } from '../state/team';
import { Brush } from './art/paint';
import { drawPerson, lookKey, lookOf } from './art/people';
import { waitingSpot } from './art/places';
import { STEPS, waitingPose, type Move } from './art/waiting';
import { h } from './dom';
import { stage } from './view';

/** Feet either side of whoever it is, above and below. */
const BOX = { left: 2.3, right: 1.7, up: 6.9, down: 0.7 };
/** Every picture painted so far, kept for the next time this screen comes up. */
let kept: { key: string; pictures: Map<string, ImageData> } = { key: '', pictures: new Map() };
const between = ([a, b]: number[]) => a + Math.random() * (b - a);
const upright = matchMedia('(orientation: portrait)');

/**
 * Whoever is outside the office with the bats, or nobody if that is not something this team does. They are a small
 * picture of their own over the big one, which never has to be drawn again. Between looks at the watch nothing runs.
 */
export function waiting(along = 0): HTMLCanvasElement | null {
  const who = waitingOf(us());
  if (!who) return null;
  const canvas = h('canvas', { class: 'waiting', 'aria-hidden': 'true' });
  const look = { ...lookOf(who.who), watch: true };
  const kit = kitOf(us());
  const c = canvas.getContext('2d')!;
  let showing = '';

  const picture = (move: Move, step: number) => {
    // Both moves start from standing still.
    const name = step ? `${move}${step}` : 'still';
    let made = kept.pictures.get(name);
    if (!made) {
      const { size } = waitingSpot();
      const b = new Brush((BOX.left + BOX.right) * size, (BOX.up + BOX.down) * size, stage.detail);
      drawPerson(b, BOX.left * size, BOX.up * size, size, waitingPose(move, step), kit, look);
      made = new ImageData(b.data as Uint8ClampedArray<ArrayBuffer>, b.w, b.h);
      kept.pictures.set(name, made);
    }
    return { name, made };
  };
  const show = (move: Move, step: number) => {
    const { name, made } = picture(move, step);
    if (name === showing) return;
    showing = name;
    c.putImageData(made, 0, 0);
  };
  const place = () => {
    const key = [lookKey(look), stage.detail, us()].join();
    if (kept.key !== key) kept = { key, pictures: new Map() };
    const { x, y, size } = waitingSpot(along);
    const { made } = picture('watch', 0);
    canvas.width = made.width;
    canvas.height = made.height;
    showing = '';
    show('watch', 0);
    // The same whole art pixels as the picture behind
    const { width: W, height: H, detail: d } = stage;
    const share = (v: number, all: number) => `${(v / Math.round(all * d)) * 100}%`;
    Object.assign(canvas.style, { left: share(Math.round((x - BOX.left * size) * d), W), top: share(Math.round((y - BOX.up * size) * d), H), width: share(made.width, W), height: share(made.height, H) });
  };

  /** Goes to a picture and back, at an even and unhurried pace. */
  type Leg = { move: Move; from: number; to: number; seconds: number };
  const plan = (): Leg[] => {
    const there = (move: Move, seconds: number, stay: number): Leg[] => [{ move, from: 0, to: 1, seconds }, { move, from: 1, to: 1, seconds: stay }, { move, from: 1, to: 0, seconds: seconds * 1.1 }];
    return [...there('watch', who.lift, between(who.read)), ...(Math.random() < who.road ? [{ move: 'road', from: 0, to: 0, seconds: 0.25 } as Leg, ...there('road', who.turn, between(who.gaze))] : [])];
  };
  let timer = 0;
  let frame = 0;
  const away = () => document.hidden || upright.matches || isCalm() || !canvas.isConnected;
  const glance = () => {
    const legs = plan();
    let began = performance.now();
    const tick = (now: number) => {
      if (away()) return settle();
      while (legs.length && now - began >= legs[0].seconds * 1000) began += legs.shift()!.seconds * 1000;
      if (!legs.length) return settle();
      const { move, from, to, seconds } = legs[0];
      const t = Math.max(0, now - began) / 1000 / seconds;
      show(move, Math.round((from + (to - from) * t * t * (3 - 2 * t)) * STEPS[move]));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };
  /** Paints what is still to come, one picture at a time, so that nothing else on the screen has to wait. */
  const prepare = (due: number) => {
    const next = (Object.keys(STEPS) as Move[]).flatMap((move) => Array.from({ length: STEPS[move] }, (_, i) => [move, i + 1] as const)).find(([move, i]) => !kept.pictures.has(`${move}${i}`));
    if (away()) return;
    if (next) picture(...next);
    timer = window.setTimeout(next ? () => prepare(due) : glance, next ? 90 : Math.max(0, due - performance.now()));
  };
  /** Stands still until it is time for another look. */
  const settle = () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    show('watch', 0);
    if (away()) return;
    const wait = between(who.every) * 1000;
    timer = window.setTimeout(() => prepare(performance.now() + wait - 1500), 1500);
  };
  const again = () => {
    if (canvas.isConnected) return settle();
    for (const [on, what] of heard) on.removeEventListener(what, what === 'stagechange' ? resized : again);
  };
  const resized = () => {
    if (canvas.isConnected) place();
    again();
  };
  const heard: [EventTarget, string][] = [[window, 'stagechange'], [window, 'settingschange'], [document, 'visibilitychange'], [upright, 'change']];
  for (const [on, what] of heard) on.addEventListener(what, what === 'stagechange' ? resized : again);
  place();
  // Once it is on the screen
  timer = window.setTimeout(again, 0);
  return canvas;
}
