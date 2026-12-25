/** A turn at the microphone outside the pub: choosing a song, singing it, and what the crowd made of it. */
import { answerTo, BAR, karaokeData, karaokeVibes, sheetOf, SONGS, Turn, type Sheet, type Sung } from '../sim/karaoke';
import { isCalm, settings } from '../state/settings';
import { h, setText } from './dom';
import { sharePicture } from './reportImage';
import { big, placed, small } from './screens';
import { put } from './seasonWords';
import { Singalong } from './Singalong';
import { sound } from './Sound';
import { glow, micBackdrop, speakerSpots, type Moment, type OnMic } from './tavern';
import { stage } from './view';
import { text } from './words';

const words = text.karaoke;
export interface Singer { id: string; name: string }

/** Who has the microphone, and what they are singing. */
export function karaokeScreen(o: { singers: Singer[]; song?: string; /** What to call the pub in a message to friends. */ pub: string; /** Left out where there is no season for them to go into. */ vibes?: boolean; onBack(): void; /** As soon as the song is over, so that nothing can lose it. place is where the result comes in the list. */ onSung(place: number, song: string): void; onDone(): void; open(screen: HTMLElement): void }) {
  let who = 0;
  let song = o.song ?? SONGS[0].id;
  const mic = micBackdrop(o.singers[0].id);
  const name = h('b', { 'aria-live': 'polite' }, o.singers[0].name);
  let settle = 0;
  const pass = (way: number) => {
    who = (who + way + o.singers.length) % o.singers.length;
    setText(name, o.singers[who].name);
    // Painted once they have stopped looking through everybody
    clearTimeout(settle);
    settle = window.setTimeout(() => mic.sing(o.singers[who].id), 250);
  };
  const step = (label: string, way: number, arrow: string) => h('button', { class: 'choice', 'aria-label': label, onclick: () => pass(way) }, arrow);
  const songs = h('div', { class: 'songs', role: 'radiogroup', 'aria-label': words.song });
  const list = SONGS.map((s) => h('button', { class: 'choice', role: 'radio', 'aria-checked': `${s.id === song}`, onclick: () => {
    song = s.id;
    list.forEach((el, i) => el.setAttribute('aria-checked', `${SONGS[i].id === song}`));
  } }, s.title, h('small', {}, s.mood)));
  songs.append(...list);
  const sing = () => {
    clearTimeout(settle);
    mic.sing(o.singers[who].id);
    o.open(singScreen({ ...o, mic, sheet: sheetOf(song) }));
  };
  return placed('pub', 'home karaoke', mic.el, h('div', { class: 'choose' },
    h('div', { class: 'singer', role: 'group', 'aria-label': words.who }, step(words.before, -1, '<'), h('p', {}, h('small', {}, words.who), name), step(words.after, 1, '>')),
    songs,
    h('div', { class: 'row' }, small('Back', o.onBack), big(words.sing, sing)),
  ));
}

type Go = Parameters<typeof karaokeScreen>[0] & { mic: OnMic; sheet: Sheet };
/** Seconds between a note coming into sight and landing. */
const SIGHT = 2.5;
/** How long a word or a burst of notes lasts, in seconds. */
const [WORD, FLIGHT] = [0.7, 1.5];

/** The turn under way, for tests to play along with. */
export let onStage: { play: Singalong; turn: Turn } | null = null;
export function singScreen(o: Go): HTMLElement {
  const { sheet, mic } = o;
  const turn = new Turn(sheet);
  const play = new Singalong(sheet, turn);
  onStage = { play, turn };
  const lane = h('canvas', { class: 'lane', role: 'img', 'aria-label': words.how });
  const said = h('p', { class: 'said' });
  const hint = h('p', { class: 'hint', role: 'status' }, words.ready);
  const pause = h('button', { class: 'pause', 'aria-label': 'Pause' }, h('i'), h('i'));
  const el = h('div', { class: 'screen home karaoke singing' }, mic.el, h('div', { class: 'above' }, lane, pause), said, hint);
  const flying: { from: number; n: number }[] = [];
  const pops: { note: Sung; at: number }[] = [];
  let saidAt = -9;
  let over = false;
  let shown = false;

  const press = (when: number) => {
    if (!play.running || over) return;
    const did = play.press(when);
    const now = performance.now() / 1000;
    if (!did) return;
    // Something to hear when the music is off
    if (play.silent) sound.play('tap');
    if ('note' in did) {
      pops.push({ note: did.note, at: now });
      setText(said, text.rating[did.mark]);
      said.className = `said ${did.mark}`;
      saidAt = now;
      for (let i = 0; i < (did.mark === 'perfect' ? 3 : did.mark === 'ok' ? 1 : 2); i++) flying.push({ from: now + i * 0.09, n: flying.length });
    } else flying.push({ from: now, n: flying.length });
  };
  const time = (e: Event) => (Math.abs(e.timeStamp - performance.now()) < 1000 ? e.timeStamp : performance.now());
  let finger: number | null = null;
  el.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button, .card')) return;
    e.preventDefault();
    finger = e.pointerId;
    press(time(e));
  });
  const lift = (e: PointerEvent) => {
    if (e.pointerId !== finger) return;
    finger = null;
    play.release(time(e));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && e.type === 'keydown') return stop();
    if (e.code !== 'Space' || !play.running) return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.type === 'keydown') press(time(e));
    else play.release(time(e));
  };
  const away = () => document.hidden && stop();
  const upright = matchMedia('(orientation: portrait)');
  const turned = () => upright.matches && stop();
  const listen = (on: boolean) => {
    const f = on ? 'addEventListener' : 'removeEventListener';
    for (const type of ['pointerup', 'pointercancel'] as const) window[f](type, lift as EventListener);
    for (const type of ['keydown', 'keyup'] as const) window[f](type, key as EventListener);
    document[f]('visibilitychange', away);
    window[f]('pagehide', stop);
    upright[f]('change', turned);
  };
  listen(true);

  let card: HTMLElement | null = null;
  /** Holds everything where it is, for as long as it takes. */
  function stop() {
    if (over || card) return;
    play.stop();
    pause.hidden = true;
    card = h('div', { class: 'card' }, h('h1', {}, words.paused), big(words.carryOn, carryOn), small(words.stop, () => {
      finish();
      o.onBack();
    }));
    el.append(card);
    card.querySelector<HTMLElement>('.go')!.focus({ preventScroll: true });
  }
  function carryOn() {
    card?.remove();
    card = null;
    pause.hidden = false;
    // The touch that got here may be what wakes the sound up
    setTimeout(() => el.isConnected && !card && play.start(), 120);
  }
  pause.onclick = stop;
  function finish() {
    over = true;
    play.stop();
    listen(false);
  }

  const level = (t: number) => {
    const part = sheet.bars[Math.min(sheet.bars.length - 1, Math.max(0, Math.floor(t / sheet.step / BAR)))].part;
    if (part === 'chorus' || part === 'end') return 2;
    const lately = turn.cues.filter((n) => turn.judged.has(n)).slice(-6);
    const good = lately.filter((n) => (turn.judged.get(n)?.mark ?? 'ok') !== 'ok').length;
    return t < sheet.gaps[0].at && good < 3 ? 0 : good > 4 && t > sheet.gaps[0].at ? 2 : 1;
  };
  mic.watch = (): Moment => {
    const t = play.now();
    const now = performance.now() / 1000;
    const [top, bottom] = over ? [1, 1] : play.levels(t);
    while (flying.length && now - flying[0].from > FLIGHT) flying.shift();
    return { beat: over ? 0 : t / sheet.step / 2, top: glow(top), bottom: glow(bottom), level: over ? 2 : level(t), finish: over, flying: flying.filter((f) => f.from <= now).map((f) => ({ age: (now - f.from) / FLIGHT, n: f.n })) };
  };

  const advice = (t: number) => {
    const gap = sheet.gaps.find((g) => t >= g.at - sheet.step * 4 && t < g.end);
    if (gap) return t < gap.answer ? `${words.yours} ${words.yoursHow}` : words.crowd;
    if (t < turn.cues[2].at) return play.silent && !settings().music ? words.quiet : words.how;
    if (turn.helped) return words.helping;
    const hold = turn.cues.find((n) => n.cue === 'hold')!;
    if (t < hold.at + hold.time && t > hold.at - SIGHT) return words.hold;
    return t > sheet.chorus - sheet.step * 4 && t < sheet.chorus + sheet.step * BAR ? words.chorus : '';
  };
  const c = lane.getContext('2d')!;
  const began = performance.now();
  const frame = () => {
    if (el.isConnected) shown = true;
    else if (shown) return over || finish();
    if (over) return;
    const now = performance.now();
    if (!play.running && !card && shown) {
      // Waits for the picture, and for the sound to wake up, but not for ever
      const ready = mic.el.dataset.ready && (sound.microphone || !settings().music || now - began > 1200);
      if (ready || now - began > 9000) play.start();
    }
    play.sync();
    if (play.cutOff) stop();
    const t = play.now();
    if (play.running) turn.pass(t);
    draw(c, lane, sheet, turn, t, pops, now / 1000);
    said.hidden = now / 1000 - saidAt > WORD;
    if (play.running || card) {
      const tip = advice(t);
      setText(hint, tip);
      hint.hidden = !tip || !!card;
    }
    if (t >= sheet.end) {
      finish();
      const { id } = turn.result;
      const place = karaokeData.results.findIndex((r) => r.id === id);
      o.onSung(place, sheet.song.id);
      sound.play(place < 3 ? 'win' : 'cheer');
      mic.redraw();
      for (const x of [lane, pause, said, hint]) x.hidden = true;
      setTimeout(() => el.isConnected && o.open(sungScreen(o, place)), isCalm() ? 400 : 1300);
      return;
    }
    requestAnimationFrame(frame);
  };
  sound.tune(null);
  requestAnimationFrame(frame);
  return el;
}

/** What the crowd made of it. Never a word about whoever was singing. */
export function sungScreen(o: Go, place: number) {
  const { id } = karaokeData.results[place] as { id: keyof typeof words.results };
  const [title, lines] = words.results[id] as [string, string[]];
  const share = small('Share', () => {
    share.disabled = true;
    sharePicture(o.mic.el, put(words.share, { song: o.sheet.song.title, pub: o.pub }), 'karaoke')
      .then((how) => (share.textContent = how === 'saved' ? 'Saved' : 'Share'))
      .catch(() => (share.textContent = 'Failed'))
      .finally(() => (share.disabled = false));
  });
  return placed('pub', 'home karaoke', o.mic.el, h('div', { class: 'card' },
    h('h1', {}, title), h('p', {}, lines[Math.floor(Math.random() * lines.length)]), o.vibes !== false && h('p', { class: 'gain' }, put(words.vibes, { n: `${karaokeVibes(place)}` })),
    h('div', { class: 'row' }, share, big(words.carryOn, o.onDone))));
}

const COLOURS = { back: '#20242fe0', edge: '#0e1016', tap: '#ffd75e', hold: '#5fd0f2', ink: '#20242f', gone: '#8a90a6', dot: '#6c7389', yours: '#7a3b9c', crowd: '#33506e', white: '#ffffff' };
/** Notes come along from the right and land in the ring, over whoever is singing. */
function draw(c: CanvasRenderingContext2D, el: HTMLCanvasElement, sheet: Sheet, turn: Turn, t: number, pops: { note: Sung; at: number }[], now: number) {
  const d = stage.detail;
  const [W, H] = [stage.width - 42, 30];
  if (el.width !== Math.round(W * d)) [el.width, el.height] = [Math.round(W * d), Math.round(H * d)];
  const mark = speakerSpots(stage).middle - 5;
  const pace = (W - mark) / SIGHT;
  const mid = H / 2;
  const X = (at: number) => mark + (at - t) * pace;
  const box = (colour: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = colour;
    c.fillRect(Math.round(x * d), Math.round(y * d), Math.round(w * d), Math.round(h * d));
  };
  const disc = (x: number, y: number, r: number, fill: string | null, line?: string, thick = 1) => {
    c.beginPath();
    c.arc(x * d, y * d, r * d, 0, Math.PI * 2);
    if (fill) (c.fillStyle = fill, c.fill());
    if (line) (c.strokeStyle = line, c.lineWidth = thick * d, c.stroke());
  };
  const word = (s: string, x: number, colour: string, size = 5, y = mid) => {
    c.font = `${Math.round(size * d)}px 'Press Start 2P'`;
    c.fillStyle = colour;
    c.fillText(s, Math.round(x * d), Math.round((y + 0.5) * d));
  };
  c.clearRect(0, 0, el.width, el.height);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  box(COLOURS.back, 0, 0, W, H);
  const see = (from: number, to: number) => X(to) > -20 && X(from) < W + 20;
  sheet.gaps.forEach((gap, i) => {
    if (!see(gap.at, gap.end)) return;
    const [a, b, e] = [X(gap.at), X(gap.answer), X(gap.end)];
    // Stripes for the one to fill, plain for the crowd's
    box(COLOURS.yours, a, 1, b - a - 1, H - 2);
    c.save();
    c.beginPath();
    c.rect(a * d, d, (b - a - 1) * d, (H - 2) * d);
    c.clip();
    for (let x = a - H; x < b; x += 10) {
      c.beginPath();
      c.moveTo(x * d, H * d);
      c.lineTo((x + H) * d, 0);
      c.strokeStyle = '#9355b5';
      c.lineWidth = 2.5 * d;
      c.stroke();
    }
    c.restore();
    box(COLOURS.crowd, b, 1, e - b - 1, H - 2);
    // Each name stays in sight for as long as there is room for it
    const within = (from: number, to: number) => Math.max(from + 30, Math.min(to - 30, (Math.max(mark + 13, from) + Math.min(W, to)) / 2));
    if (Math.min(W, b) - a > 58) word(words.any, within(a, b), COLOURS.white, 6, 7);
    if (Math.min(W, e) - b > 58) word(words.theirs, within(b, e), COLOURS.white, 6, 7);
    const riff = turn.riffs[i];
    for (const at of riff) disc(X(at), mid + 5, 4, COLOURS.tap, COLOURS.edge);
    if (riff.length || t > gap.answer) for (const at of answerTo(riff, gap, sheet.step)) disc(X(at), mid + 5, 4, at < t ? COLOURS.tap : COLOURS.white, COLOURS.edge);
  });
  box(COLOURS.dot, 0, mid - 0.4, W, 0.8);
  // The ring they land in, which jumps when one does
  while (pops.length && now - pops[0].at > 0.35) pops.shift();
  const pop = pops.length ? 1 - (now - pops[pops.length - 1].at) / 0.35 : 0;
  disc(mark, mid, 11.5 + pop * 2.5, null, COLOURS.white, 1.8);
  box(COLOURS.white, mark - 0.9, 0, 1.8, 3.4);
  box(COLOURS.white, mark - 0.9, H - 3.4, 1.8, 3.4);
  for (const n of [...sheet.notes].reverse()) {
    if (!see(n.at, n.at + n.time)) continue;
    const x = X(n.at);
    if (!n.cue) {
      if (x > mark) disc(x, mid, 2, COLOURS.dot);
      continue;
    }
    const j = turn.judged.get(n);
    if (n.cue === 'hold') {
      const end = X(n.at + n.time);
      const from = turn.held === n ? mark : x;
      if (j && turn.held !== n) continue;
      box(COLOURS.edge, from, mid - 6, Math.max(0, end - from), 12);
      box(j === null ? COLOURS.gone : COLOURS.hold, from, mid - 5, Math.max(0, end - from - 1), 10);
      if (turn.held === n) {
        disc(mark, mid, 8.5, COLOURS.hold, COLOURS.edge);
        continue;
      }
    } else if (j) continue;
    disc(x, mid, 9, j === null ? null : n.cue === 'hold' ? COLOURS.hold : COLOURS.tap, j === null ? COLOURS.gone : COLOURS.edge, j === null ? 1.5 : 1);
    if (j !== null) word(n.syllable, n.cue === 'hold' ? x + 5 : x, COLOURS.ink);
  }
}
