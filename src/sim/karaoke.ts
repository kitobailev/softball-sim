/** A turn at the karaoke: what each song asks for, and how well it was given. Nothing here makes a sound or draws. */
import data from '../../data/karaoke.json';

export const karaokeData = data;
export type Song = (typeof data.songs)[number];
export const SONGS = data.songs;
export type Mark = keyof typeof data.judging.windows;
export type Band = Exclude<keyof typeof data.band, 'note'>;
export const BAR = 8;

export interface Sung {
  step: number;
  /** Seconds from the start of the song, and how long it lasts. */
  at: number;
  time: number;
  pitch: string;
  /** Left out for a note the singer looks after by themself. */
  cue?: 'tap' | 'hold';
  syllable: string;
}
/** A bar to fill with anything, and the bar where the crowd sings it back. */
export interface Gap { at: number; answer: number; end: number }
export interface Bar { chord: string; band: Band; part: string }
export interface Sheet { song: Song; step: number; bars: Bar[]; notes: Sung[]; gaps: Gap[]; /** Where the last chorus begins. */ chorus: number; end: number }

const words = (s: string) => s.trim().split(/\s+/);
const sheets = new Map<string, Sheet>();
/** A song written out in full, in seconds. */
export function sheetOf(id: string): Sheet {
  const found = sheets.get(id);
  if (found) return found;
  const song = SONGS.find((s) => s.id === id)!;
  const step = 60 / song.stepsPerMinute;
  const sheet: Sheet = { song, step, bars: [], notes: [], gaps: [], chorus: 0, end: 0 };
  let cues = 0;
  for (const part of song.parts) {
    const from = sheet.bars.length * BAR;
    for (const chord of words(part.chords)) sheet.bars.push({ chord, band: part.band as Band, part: part.name });
    if (part.name === 'chorus') sheet.chorus = from * step;
    if (part.name === 'improv') sheet.gaps.push({ at: from * step, answer: (from + BAR) * step, end: (from + BAR * 2) * step });
    const sung = words(part.sung ?? '');
    sung.forEach((word, i) => {
      const [, pitch, mark] = /^([A-G]#?\d)([!=]?)$/.exec(word) ?? [];
      if (!pitch) return;
      let held = 1;
      while (sung[i + held] === '.') held++;
      const cue = mark === '!' ? 'tap' : mark === '=' ? 'hold' : undefined;
      const list = cue === 'hold' ? data.holdSyllables : data.syllables;
      sheet.notes.push({ step: from + i, at: (from + i) * step, time: held * step, pitch, cue, syllable: list[cue ? cues++ % list.length : 0] });
    });
  }
  sheet.end = sheet.bars.length * BAR * step;
  sheets.set(id, sheet);
  return sheet;
}

export interface Judged { mark: Mark; /** For one that is held, how much of it was, from 0 to 1. */ held: number }
const MARKS = Object.keys(data.judging.windows) as Mark[];
const { windows, first, forgive, early, learnFrom, release } = data.judging;

/** Somebody's go at a song. Every time is in seconds of the song as it was heard. */
export class Turn {
  /** What came of each note that wanted a tap, or null once it has gone by. */
  readonly judged = new Map<Sung, Judged | null>();
  readonly cues: Sung[];
  /** What was tapped in each bar that was left open. */
  readonly riffs: number[][];
  /** Misses in a row. */
  missed = 0;
  private errors: number[] = [];
  private holding: { note: Sung; from: number } | null = null;

  constructor(readonly sheet: Sheet) {
    this.cues = sheet.notes.filter((n) => n.cue);
    this.riffs = sheet.gaps.map(() => []);
  }
  /**
   * How far behind the taps are running, as with wireless headphones that hold the sound back. It only ever
   * moves the judging, never the picture, so nobody can end up chasing it.
   */
  get late(): number {
    if (this.errors.length < learnFrom) return 0;
    const recent = [...this.errors.slice(-9)].sort((a, b) => a - b);
    return Math.max(-early, Math.min(forgive, recent[recent.length >> 1]));
  }
  private reach = (n: Sung) => (this.cues.indexOf(n) < first.notes ? first.window : windows.ok);
  press(t: number): { note: Sung; mark: Mark } | { gap: number } | null {
    const at = t - this.late;
    const near = this.cues.filter((n) => !this.judged.has(n) && Math.abs(n.at - at) <= this.reach(n)).sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
    if (near) {
      this.errors.push(t - near.at);
      const off = Math.abs(near.at - at);
      const mark = MARKS.find((m) => off <= windows[m]) ?? 'ok';
      this.judged.set(near, { mark, held: near.cue === 'hold' ? 0 : 1 });
      this.missed = 0;
      this.holding = near.cue === 'hold' ? { note: near, from: at } : null;
      return { note: near, mark };
    }
    const gap = this.sheet.gaps.findIndex((g) => at >= g.at - windows.ok && at < g.answer - 0.02);
    if (gap < 0) return null;
    this.riffs[gap].push(Math.max(this.sheet.gaps[gap].at, at));
    return { gap };
  }
  /** Lets go. Returns the note that was being held. */
  release(t: number): Sung | null {
    if (!this.holding) return null;
    const { note } = this.holding;
    this.holding = null;
    const by = note.at + note.time - release;
    this.judged.get(note)!.held = Math.max(0, Math.min(1, (t - this.late - note.at) / (by - note.at)));
    return note;
  }
  get held() {
    return this.holding?.note ?? null;
  }
  /** Lets go of anything that has finished, and gives back whatever has just gone by untouched. */
  pass(t: number): Sung[] {
    const at = t - this.late;
    if (this.holding && at >= this.holding.note.at + this.holding.note.time - release) this.release(t);
    const gone = this.cues.filter((n) => !this.judged.has(n) && at > n.at + this.reach(n));
    for (const n of gone) {
      this.judged.set(n, null);
      this.missed++;
    }
    return gone;
  }
  get helped() {
    return this.missed >= data.help.after;
  }
  /** From 0 to 1. Nothing is ever taken off for a tap that was not wanted. */
  get score() {
    const { taps, worth } = data.improv;
    const notes = this.cues.reduce((sum, n) => {
      const j = this.judged.get(n);
      return sum + (j ? data.points[j.mark] * (0.5 + j.held / 2) : 0);
    }, 0);
    const riffs = this.riffs.reduce((sum, r) => sum + Math.min(1, r.length / taps) * worth, 0);
    return (notes + riffs) / (this.cues.length + this.riffs.length * worth);
  }
  get result() {
    return resultFor(this.score);
  }
}
export const resultFor = (score: number) => data.results.find((r) => score >= r.from)!;
/** What a turn does for Vibes. It is kept as its place in the list, best first. */
export const karaokeVibes = (place: number) => data.results[place].vibes;
/** Good enough to be written about. */
export const wentDownWell = (place: number) => place <= data.report.upTo;
export const titleOf = (song: string) => SONGS.find((s) => s.id === song)?.title;
/** What the crowd sings back: the same rhythm, or one of its own if there was nothing to copy. */
export function answerTo(riff: number[], gap: Gap, step: number): number[] {
  const own = [0, 2, 3, 4, 6].map((s) => gap.answer + s * step);
  return riff.length ? riff.map((t) => t - gap.at + gap.answer).filter((t) => t < gap.end - 0.05) : own;
}

const LETTERS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** The notes of a chord such as F#m: the bottom one low down, its fifth, and all three in the middle. */
export function chordNotes(name: string) {
  const [, root, minor] = /^([A-G]#?)(m?)$/.exec(name)!;
  const at = LETTERS.indexOf(root);
  const note = (up: number, octave: number) => `${LETTERS[(at + up) % 12]}${octave}`;
  return { bass: { 1: note(0, at > 8 ? 2 : 3), 5: note(7, 3) } as Record<string, string>, stab: [0, minor ? 3 : 4, 7].map((up) => note(up, 4)) };
}
