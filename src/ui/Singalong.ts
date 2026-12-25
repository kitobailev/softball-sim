import { answerTo, BAR, karaokeData, type Sheet, type Sung, type Turn } from '../sim/karaoke';
import { DRUMS, layer, pitchOf, sing, sound, VOWELS } from './Sound';

/** How far ahead the music is lined up, in seconds. */
const AHEAD = 0.25;
/** How loud everything is, before the volume for music. */
const GAIN = { voice: 0.36, crowd: 0.13, bass: 0.9, stab: 0.055, drums: 0.3 };
const LETTERS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** The notes of a chord such as F#m: the bottom one low down, its fifth, and all three in the middle. */
export function chordNotes(name: string) {
  const [, root, minor] = /^([A-G]#?)(m?)$/.exec(name)!;
  const at = LETTERS.indexOf(root);
  const note = (up: number, octave: number) => `${LETTERS[(at + up) % 12]}${octave}`;
  return { bass: { 1: note(0, at > 8 ? 2 : 3), 5: note(7, 3) } as Record<string, string>, stab: [0, minor ? 3 : 4, 7].map((up) => note(up, 4)) };
}
const patterns = Object.fromEntries(Object.entries(karaokeData.band).flatMap(([k, v]) => (typeof v === 'string' ? [] : [[k, { bass: v.bass.split(' '), stab: v.stab.split(' '), drums: v.drums.split(' ') }]])));

/**
 * Plays the backing and the singer, and says how far through the song whoever is listening has heard.
 * With sound it goes by the audio clock, less however long the phone says it takes to come out. Without, by the phone's own.
 */
export class Singalong {
  private mic: { ctx: AudioContext; to: AudioNode } | null = null;
  private bus: GainNode | null = null;
  /** When the song started, on the audio clock. */
  private origin = 0;
  /** Added to the phone's clock, in seconds, to give a place in the song. */
  private lead = 0;
  private step = 0;
  private timer = 0;
  private ringing = new Map<Sung, { bend: AudioParam; shake: AudioParam; until: number }>();
  /** What was sung in each open bar, for the crowd to sing back. */
  private riffs: string[][];
  private from = 0;
  running = false;

  constructor(readonly sheet: Sheet, readonly turn: Turn) {
    this.riffs = sheet.gaps.map(() => []);
  }
  get silent() {
    return !this.mic;
  }
  /** Starts, or carries on from the top of the bar before the one it stopped in. */
  start() {
    if (this.running) return;
    const at = this.from ? Math.max(0, Math.floor(this.from / this.sheet.step / BAR) - 1) * BAR : 0;
    const wait = 0.15;
    this.step = at;
    this.mic = sound.microphone;
    this.lead = at * this.sheet.step - wait - performance.now() / 1000;
    if (this.mic) {
      const { ctx, to } = this.mic;
      this.origin = ctx.currentTime + wait - at * this.sheet.step;
      this.bus = ctx.createGain();
      this.bus.connect(to);
      this.lead = this.raw(performance.now()) - performance.now() / 1000;
    }
    this.running = true;
    this.timer = window.setInterval(() => this.compose(), 50);
    this.compose();
  }
  stop() {
    if (!this.running) return;
    this.turn.release(this.now());
    this.from = Math.max(0, this.now());
    this.running = false;
    clearInterval(this.timer);
    this.ringing.clear();
    const { bus, mic } = this;
    if (bus && mic) {
      bus.gain.setTargetAtTime(0, mic.ctx.currentTime, 0.02);
      setTimeout(() => bus.disconnect(), 200);
    }
    this.bus = null;
  }
  /** Whether the sound has been taken away, as by a phone call. */
  get cutOff() {
    return this.running && !!this.mic && this.mic.ctx.state !== 'running';
  }
  /** The place in the song that is coming out of the speaker at a moment on the phone's clock. */
  private raw(when: number) {
    const { ctx } = this.mic!;
    let t = ctx.currentTime - (ctx.outputLatency || 0) + (when - performance.now()) / 1000;
    const stamp = ctx.getOutputTimestamp?.();
    if (stamp?.contextTime && stamp.performanceTime) {
      const heard = stamp.contextTime + (when - stamp.performanceTime) / 1000;
      // Some browsers get this one badly wrong.
      if (Math.abs(heard - t) < 0.5) t = heard;
    }
    return t - this.origin;
  }
  now(when = performance.now()) {
    return this.running ? this.lead + when / 1000 : this.from;
  }
  /** Keeps the two clocks together. The audio one moves in small jumps, so it is followed gently. */
  sync() {
    if (!this.running || !this.mic || this.cutOff) return;
    const now = performance.now();
    const off = this.raw(now) - this.now(now);
    this.lead += Math.abs(off) > 0.08 ? off : off * 0.08;
  }

  press(when: number) {
    const did = this.turn.press(this.now(when));
    if (!did) return did;
    if ('note' in did) this.settle(did.note);
    else {
      const { scale } = this.sheet.song;
      const said = this.riffs[did.gap];
      // Up and down the scale, so that any rhythm makes some sort of tune
      const pitch = scale[[1, 3, 4, 2, 5, 3, 0, 4][said.length % 8] % scale.length];
      said.push(pitch);
      if (this.mic && this.bus) sing(this.mic.ctx, this.bus, pitchOf(pitch), this.mic.ctx.currentTime, 0.24, GAIN.voice, false, VOWELS[said.length % 3]);
    }
    return did;
  }
  release(when: number) {
    const note = this.turn.release(this.now(when));
    // Let go early, and it drifts
    if (note && this.turn.judged.get(note)!.held < 0.9) this.wander(note);
    return note;
  }
  /** Brings the singer on to the note. */
  private settle(note: Sung) {
    const it = this.ringing.get(note);
    if (!it || !this.mic) return;
    const now = this.mic.ctx.currentTime;
    it.bend.cancelScheduledValues(now);
    it.bend.setTargetAtTime(0, now, 0.025);
    it.shake.cancelScheduledValues(now);
    it.shake.setTargetAtTime(12, now, 0.1);
  }
  private wander(note: Sung) {
    const it = this.ringing.get(note);
    if (!it || !this.mic || it.until < this.mic.ctx.currentTime) return;
    const now = this.mic.ctx.currentTime;
    it.bend.cancelScheduledValues(now);
    it.bend.setTargetAtTime(-130, now, 0.15);
    it.shake.setTargetAtTime(34, now, 0.1);
  }

  private compose() {
    const { mic, sheet } = this;
    if (!mic || !this.bus || mic.ctx.state !== 'running') return;
    for (; this.step < sheet.bars.length * BAR; this.step++) {
      const when = this.origin + this.step * sheet.step;
      if (when > mic.ctx.currentTime + AHEAD) break;
      // Too late to be worth playing, as after the phone has been busy
      if (when > mic.ctx.currentTime - 0.05) this.play(this.step, Math.max(when, mic.ctx.currentTime));
    }
    this.answer();
  }
  private play(step: number, when: number) {
    const { sheet, turn } = this;
    const { ctx } = this.mic!;
    const bus = this.bus!;
    const bar = sheet.bars[Math.floor(step / BAR)];
    const at = step % BAR;
    const { bass, stab, drums } = patterns[bar.band];
    const chord = chordNotes(bar.chord);
    const tone = (wave: string, note: string, time: number, gain: number) => layer(ctx, bus, { wave, from: pitchOf(note), to: pitchOf(note), time, gain }, when);
    const long = bar.band === 'end' ? 6 : 1;
    if (chord.bass[bass[at]]) tone('triangle', chord.bass[bass[at]], sheet.step * 1.6 * long, GAIN.bass);
    if (stab[at] === 'x') for (const note of chord.stab) tone('square', note, sheet.step * 0.9 * long, GAIN.stab);
    if (DRUMS[drums[at]]) layer(ctx, bus, DRUMS[drums[at]], when, GAIN.drums);
    for (const note of sheet.notes) {
      if (note.step !== step) continue;
      const time = note.time * 0.94;
      const done = turn.judged.get(note);
      const rough = done === null || (!done && turn.missed > 0);
      const vowel = VOWELS[(note.step * 5) % 3];
      const bent = sing(ctx, bus, pitchOf(note.pitch), when, time, GAIN.voice, rough, vowel);
      if (note.cue && done === undefined) {
        this.ringing.set(note, { ...bent, until: when + time });
        // Left alone, it starts to go. A tap brings it back.
        if (!rough && time > 0.4) {
          bent.bend.setValueAtTime(0, when + 0.22);
          bent.bend.linearRampToValueAtTime(-150, when + 0.4);
          bent.bend.linearRampToValueAtTime(60, when + Math.max(0.5, time * 0.7));
          bent.shake.linearRampToValueAtTime(36, when + 0.4);
        }
      }
      // Everyone joins in for the last chorus, or whenever somebody could do with it
      if (turn.helped || note.at >= sheet.chorus) this.crowd(note.pitch, when, time, vowel);
    }
  }
  private crowd(pitch: string, when: number, time: number, vowel: readonly [number, number]) {
    for (const off of [0.994, 1.007, 0.5]) sing(this.mic!.ctx, this.bus!, pitchOf(pitch) * off, when + 0.012 * off, time, GAIN.crowd, false, vowel);
  }
  private answered = new Set<string>();
  /** The crowd sings back whatever was made up in the bar before. */
  private answer() {
    const { ctx } = this.mic!;
    this.sheet.gaps.forEach((gap, i) => {
      if (this.origin + gap.answer > ctx.currentTime + AHEAD || this.origin + gap.end < ctx.currentTime) return;
      answerTo(this.turn.riffs[i], gap, this.sheet.step).forEach((t, n) => {
        const when = this.origin + t;
        const key = `${i}.${n}.${this.origin}`;
        if (when > ctx.currentTime + AHEAD || when < ctx.currentTime - 0.05 || this.answered.has(key)) return;
        this.answered.add(key);
        const { scale } = this.sheet.song;
        const pitch = this.riffs[i][n] ?? scale[(n * 2) % scale.length];
        for (const vowel of [VOWELS[1], VOWELS[2]]) this.crowd(pitch, Math.max(when, ctx.currentTime), 0.22, vowel);
      });
    });
  }

  /** How hard each speaker is working, from 0 to 1: the top one for the singer and the bottom one for the drums. */
  levels(t = this.now()): [top: number, bottom: number] {
    const { sheet } = this;
    let [top, bottom] = [0, 0];
    for (const n of sheet.notes) if (n.at <= t && t < n.at + n.time + 0.4) top = Math.max(top, Math.exp((n.at - t) * 1.8));
    const step = Math.floor(t / sheet.step);
    for (let i = Math.max(0, step - 3); i <= step; i++) {
      const bar = sheet.bars[Math.floor(i / BAR)];
      const hit = bar && patterns[bar.band].drums[i % BAR];
      if (hit === 'K' || hit === 'S') bottom = Math.max(bottom, (hit === 'K' ? 1 : 0.75) * Math.exp((i * sheet.step - t) * 4));
    }
    return [top, bottom];
  }
}
