import { groundAt, PARKS } from '../../sim/config';
import { kitOf, kitsFor, mascotOf, mvpLiftOf } from '../../sim/edition';
import { mvpOf, ourSide } from '../../sim/facts';
import type { MatchState } from '../../sim/match';
import { costumeKit } from '../../sim/prep';
import { stage } from '../view';
import { BANNER, METAL, MOST, type GroupOrder, type Lift } from './group';
import { lookOf } from './people';
import type { PhotoOrder, PhotoPicture } from './photoWorker';
import PhotoWorker from './photoWorker?worker';

/** The end of a final: what everyone is wearing round their neck, and what the banner says. */
export interface Ceremony {
  won: boolean;
  banner: string;
}
/** What is written under the picture. */
export interface Caption {
  score: string;
  /** Such as 'Mid-May', or nothing if it was not part of a season. */
  day?: string;
  mvp: string;
}
const FONT = "'Press Start 2P'";
const PAPER = '#F4EFE2';
const INK = '#2B3041';

/** Everyone who did something in the match, starting with those still on at the end. */
function whoPlayed(s: MatchState) {
  const team = s.teams[ourSide(s)];
  const seen = new Set(s.log.flatMap((e) => [e.batter, e.fielder, e.pitcher]));
  return [...team.batting, ...team.bench.filter((id) => seen.has(id))];
}
/** The same match always has the same picture. */
const seedOf = (s: MatchState) => s.log.length * 7 + s.line.flat().reduce((a, b) => a * 3 + b, 1);
function group(s: MatchState, ceremony?: Ceremony): GroupOrder {
  const team = s.teams[ourSide(s)];
  const mvp = mvpOf(s, ourSide(s));
  const others = whoPlayed(s).filter((id) => id !== mvp).slice(0, MOST);
  // A different person in each place every time
  const seed = seedOf(s) % 1000;
  const turn = others.length ? seed % others.length : 0;
  return {
    looks: [...(mvp ? [mvp] : []), ...others.slice(turn), ...others.slice(0, turn)].map(lookOf),
    lift: mvp ? (mvpLiftOf(team.id).how as Lift) : null,
    kit: kitsFor(costumeKit(s.costume) ?? kitOf(team.id), s.teams[1 - ourSide(s)].id)[0],
    seed,
    mascot: mascotOf(team.id),
    medal: ceremony ? (ceremony.won ? METAL.gold : METAL.silver) : null,
    cup: !!ceremony?.won,
    banner: !!ceremony,
  };
}
/** Has a picture drawn in the background. */
function develop(s: MatchState, size: typeof stage, at: { x: number; y: number; scale: number }, people: GroupOrder, done: (p: ImageData) => void) {
  const worker = new PhotoWorker();
  worker.onmessage = ({ data: p }: MessageEvent<PhotoPicture>) => {
    worker.terminate();
    done(new ImageData(p.data, p.w, p.h));
  };
  worker.postMessage({ size, venue: s.venue, ground: groundAt(s.venue, s.ground), group: people, ...at } satisfies PhotoOrder);
}

/** The whole team after a match, as a print: a picture with a border, and the score written underneath. */
export function teamPhoto(s: MatchState, caption: Caption, onReady: () => void = () => {}, ceremony?: Ceremony): HTMLCanvasElement {
  const { detail: d } = stage;
  const [edge, foot] = [5, 25];
  const high = stage.height - 12 - edge - foot;
  const size = { width: Math.round(Math.min(stage.width - 104, high * 1.62)), height: high, detail: d };
  const people = group(s, ceremony);
  // As close in as everyone fits
  const tall = people.lift === 'shoulders' ? 9.9 : ceremony?.won ? 9.3 : 7.9;
  const scale = Math.min((high - 10) / tall, size.width / (ceremony ? 14.6 : 13));
  const at = { x: size.width / 2, y: high - 0.075 * high, scale };

  const team = s.teams[ourSide(s)];
  const mvp = mvpOf(s, ourSide(s));
  const canvas = document.createElement('canvas');
  canvas.className = 'photo';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${team.name}, all together${mvp ? `, with ${team.players[mvp].name} ${mvpLiftOf(team.id).said}` : ''}${ceremony ? `, behind a banner that says ${ceremony.banner}` : ''}`);
  const [w, h] = [size.width + edge * 2, high + edge + foot];
  [canvas.width, canvas.height] = [Math.round(w * d), Math.round(h * d)];
  canvas.style.width = `calc(${w} * var(--u))`;
  const c = canvas.getContext('2d')!;
  c.fillStyle = PAPER;
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#8C8778';
  c.fillRect(edge * d, edge * d, size.width * d, high * d);

  /** A line of writing, made smaller if it has to be. */
  const write = (words: string, x: number, y: number, most: number, px: number, colour: string) => {
    let n = Math.floor(px * d);
    do c.font = `${n}px ${FONT}`;
    while (c.measureText(words).width > most * d && --n > 6);
    c.fillStyle = colour;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(words, x * d, y * d);
  };
  const park = PARKS.find((p) => p.id === s.venue)?.name;
  const written = document.fonts.load(`8px ${FONT}`).then(() => {
    write(caption.score, w / 2, edge + high + 9, size.width - 4, 8, INK);
    write([[park, caption.day].filter(Boolean).join(', '), caption.mvp].filter(Boolean).join('. '), w / 2, edge + high + 19, size.width - 4, 6, '#6A6555');
  });
  develop(s, size, at, people, async (picture) => {
    await written.catch(() => {});
    c.putImageData(picture, Math.round(edge * d), Math.round(edge * d));
    if (ceremony) {
      const middle = at.y - ((BANNER.low + BANNER.high) / 2) * scale - Math.sin(0.17) * BANNER.y * scale;
      write(ceremony.banner, edge + at.x, edge + middle + 0.5, (BANNER.half * 2 - 0.8) * scale, scale * 0.85, '#F6F2E8');
    }
    canvas.dataset.ready = 'true';
    onReady();
  });
  return canvas;
}

/** Everyone after the match with no border or writing, for a report. With the cup, whoever was MVP holds it up. */
export function teamPrint(s: MatchState, size: typeof stage, cup: boolean): Promise<ImageData> {
  const people = group(s);
  const order: GroupOrder = cup ? { ...people, medal: METAL.gold, cup: true, scene: 'up', looks: people.looks.slice(0, 9) } : people;
  const tall = cup ? 9.2 : people.lift === 'shoulders' ? 9.9 : 7.9;
  const at = { x: size.width / 2, y: size.height * 0.93, scale: Math.min((size.height - 12) / tall, size.width / 13) };
  return new Promise((done) => develop(s, { ...size }, at, order, done));
}

export interface CupPictures {
  /** Just before it goes up, and after. */
  before: HTMLCanvasElement;
  after: HTMLCanvasElement;
  /** When both have been painted. */
  ready: Promise<unknown>;
}
let painted: { key: string; pictures: CupPictures } | null = null;
/**
 * Whoever was MVP with the cup, and the team round them, filling the screen. They take a moment on a slow phone, so ask for
 * them as soon as the final is over: asking again for the same match gives back the same pictures.
 */
export function cupPictures(s: MatchState, ceremony: Ceremony): CupPictures {
  const scale = Math.min((stage.height - 14) / 9.2, (stage.width * 0.5) / 9.4);
  const at = { x: stage.width * 0.25, y: stage.height * 0.93, scale };
  const people = group(s, ceremony);
  const key = JSON.stringify([people, s.venue, s.ground, stage]);
  if (painted?.key === key) return painted.pictures;
  const paint = (scene: 'ready' | 'up') => {
    const canvas = document.createElement('canvas');
    canvas.className = `backdrop lift ${scene}`;
    canvas.setAttribute('aria-hidden', 'true');
    const done = new Promise<void>((resolve) => develop(s, { ...stage }, at, { ...people, scene, looks: people.looks.slice(0, 9) }, (picture) => {
      [canvas.width, canvas.height] = [picture.width, picture.height];
      canvas.getContext('2d')!.putImageData(picture, 0, 0);
      canvas.dataset.ready = 'true';
      resolve();
    }));
    return { canvas, done };
  };
  const [before, after] = [paint('ready'), paint('up')];
  const pictures = { before: before.canvas, after: after.canvas, ready: Promise.all([before.done, after.done]) };
  painted = { key, pictures };
  return pictures;
}
