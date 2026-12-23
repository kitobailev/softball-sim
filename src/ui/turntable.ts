import type { FigureOrder, FigurePicture } from './art/figure';
import FigureWorker from './art/figureWorker?worker';
import { DAYLIGHT } from './art/body';
import { POSES, type Kit, type Look, type Pose } from './art/people';
import { h } from './dom';

/** Enough ways round to look smooth, ten degrees apart. */
const ANGLES = 36;
const FULL = Math.PI * 2;
/** Art pixels to the foot, and the feet either side that fit in the picture. Tall enough for the tallest, with a cap on. */
const SIZE = 30;
const BOX = { left: 1.6, right: 1.6, up: 6.9, down: 0.5 };
/** Seconds for the turn it does by itself, and for the turn a button gives. */
const SLOW = 7;
const QUICK = 0.3;
/** Up straight, arms a little out, so nothing hides the kit. */
const UPRIGHT: Pose = { ...POSES.stand, glove: false, mood: 'smile', hip: [0, 0, 3.27], hands: [[0.98, 0.08, 3.05], [-0.98, 0.08, 3.05]] };
let hand: Worker | null = null;

/** Someone standing on a turntable. Drag them round, or let them turn once by themselves. */
export function turntable(o: { calm: boolean; label: string }) {
  const canvas = h('canvas', { class: 'portrait turntable', role: 'img', 'aria-label': o.label });
  [canvas.width, canvas.height] = [Math.ceil((BOX.left + BOX.right) * SIZE), Math.ceil((BOX.up + BOX.down) * SIZE)];
  const c = canvas.getContext('2d')!;
  const drawn = new Map<number, ImageData>();
  let now: { kit: Kit; look: Look; round: number } | null = null;
  let angle = 0;
  let busy = false;
  let on = 0;
  let held: { x: number; angle: number } | null = null;
  let going: { from: number; to: number; at: number; took: number; even: boolean } | null = null;

  const step = () => ((Math.round((angle / FULL) * ANGLES) % ANGLES) + ANGLES) % ANGLES;
  const apart = (a: number, b: number) => Math.min((a - b + ANGLES) % ANGLES, (b - a + ANGLES) % ANGLES);
  /** The nearest angle there is a picture for. Someone who has just changed keeps their old picture until there is one. */
  const show = () => {
    const near = [...drawn.keys()].sort((a, b) => apart(a, step()) - apart(b, step()))[0];
    if (near === undefined || near === on) return;
    on = near;
    c.putImageData(drawn.get(near)!, 0, 0);
    canvas.dataset.angle = `${near}`;
  };
  /** The one in view first, then a few all the way round, then the ones between. */
  const next = () => {
    if (busy || !now) return;
    const want = [...[step()].filter((a) => !drawn.has(a)), ...[12, 6, 3, 1].flatMap((gap) => Array.from({ length: ANGLES / gap }, (_, i) => i * gap).filter((a) => !drawn.has(a)).sort((a, b) => apart(a, step()) - apart(b, step())))][0];
    if (want === undefined) return;
    busy = true;
    const { kit, look, round } = now;
    const order: FigureOrder = { key: `${round}`, size: SIZE, box: BOX, pose: { ...UPRIGHT, face: UPRIGHT.face + (want / ANGLES) * FULL }, kit, look, light: DAYLIGHT, tip: 0.09 };
    hand ??= new FigureWorker();
    hand.onmessage = ({ data }: MessageEvent<FigurePicture>) => {
      busy = false;
      if (data.key === `${now!.round}`) {
        drawn.set(want, new ImageData(data.data, data.w, data.h));
        if (want === step() || drawn.size === 1) on = -1;
        show();
      }
      // Once they have gone, so has any need for the rest.
      if (canvas.isConnected) next();
    };
    hand.postMessage(order);
  };
  const tick = (t: number) => {
    if (!going || !canvas.isConnected) return;
    going.at ||= t;
    const done = Math.min(1, (t - going.at) / 1000 / going.took);
    angle = going.from + (going.to - going.from) * (going.even ? done : done * (2 - done));
    if (done === 1) going = null;
    show();
    next();
    if (going) requestAnimationFrame(tick);
  };
  const go = (to: number, took: number, even = false) => {
    const moving = !!going;
    going = { from: angle, to, at: 0, took, even };
    if (!moving) requestAnimationFrame(tick);
  };
  canvas.addEventListener('pointerdown', (e) => {
    going = null;
    held = { x: e.clientX, angle };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!held) return;
    // Right across the picture is most of the way round. Their front follows the thumb.
    angle = held.angle + ((e.clientX - held.x) / canvas.clientWidth) * Math.PI * 1.5;
    show();
    next();
  });
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => (held = null));

  return {
    el: canvas,
    /** Dresses them, facing whichever way they were. */
    dress(kit: Kit, look: Look) {
      now = { kit, look, round: (now?.round ?? 0) + 1 };
      drawn.clear();
      next();
    },
    /** An eighth of the way round, one way or the other. */
    turn(way: 1 | -1) {
      const eighth = FULL / 8;
      const to = (Math.round((going ? going.to : angle) / eighth) + way) * eighth;
      if (!o.calm) return go(to, QUICK);
      angle = to;
      show();
      next();
    },
    /** Once round, slowly, to show there is a back as well. */
    spin() {
      if (!o.calm) go(angle + FULL, SLOW, true);
    },
  };
}
