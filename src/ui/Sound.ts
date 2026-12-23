import data from '../../data/sound.json';
import { settings } from '../state/settings';

interface Layer { wave: string; from: number; to: number; time: number; gain: number; at?: number; rise?: number }
interface Tune { stepsPerMinute: number; parts: { wave: string; gain: number; notes: string }[] }
export type Effect = keyof typeof data.effects;
export type TuneName = keyof typeof data.tunes;
const SEMITONES: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
/** Pitch of a note such as F#5, in Hz. A4 is 440. */
export function pitchOf(note: string) {
  const [, letter, sharp, octave] = /^([A-G])(#?)(\d)$/.exec(note)!;
  return 440 * 2 ** ((SEMITONES[letter] + (sharp ? 1 : 0)) / 12 + Number(octave) - 4);
}
const DRUMS: Record<string, Layer> = {
  K: { wave: 'triangle', from: 150, to: 50, time: 0.1, gain: 2.4 },
  S: { wave: 'noise', from: 1800, to: 900, time: 0.09, gain: 0.8 },
  H: { wave: 'noise', from: 6000, to: 6000, time: 0.03, gain: 0.35 },
};

let hiss: AudioBuffer | null = null;
function noise(ctx: BaseAudioContext) {
  if (hiss?.sampleRate === ctx.sampleRate) return hiss;
  hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const out = hiss.getChannelData(0);
  let seed = 1;
  for (let i = 0; i < out.length; i++) out[i] = ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  return hiss;
}
/** Adds one simple sound, starting at `when`. */
function layer(ctx: BaseAudioContext, to: AudioNode, l: Layer, when: number, strength = 1) {
  const start = when + (l.at ?? 0);
  const end = start + l.time;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(l.gain * strength, start + (l.rise ?? 0.004));
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  gain.connect(to);
  let source: OscillatorNode | AudioBufferSourceNode;
  let sweep: AudioParam;
  if (l.wave === 'noise') {
    source = ctx.createBufferSource();
    source.buffer = noise(ctx);
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    sweep = filter.frequency;
    source.connect(filter).connect(gain);
  } else {
    source = ctx.createOscillator();
    source.type = l.wave as OscillatorType;
    sweep = source.frequency;
    source.connect(gain);
  }
  sweep.setValueAtTime(l.from, start);
  sweep.exponentialRampToValueAtTime(l.to, end);
  source.start(start);
  source.stop(end + 0.02);
}
export function playEffect(ctx: BaseAudioContext, to: AudioNode, name: Effect, when: number, strength = 1) {
  for (const l of data.effects[name] as Layer[]) layer(ctx, to, l, when, strength);
}
const steps = new Map<string, string[]>();
const stepsOf = (notes: string) => steps.get(notes) ?? steps.set(notes, notes.trim().split(/\s+/)).get(notes)!;
/** Plays whatever falls on one step of a tune. */
export function playStep(ctx: BaseAudioContext, to: AudioNode, name: TuneName, step: number, when: number) {
  const tune: Tune = data.tunes[name];
  const length = 60 / tune.stepsPerMinute;
  for (const part of tune.parts) {
    const all = stepsOf(part.notes);
    const at = step % all.length;
    const note = all[at];
    if (note === '.') continue;
    if (DRUMS[note]) {
      layer(ctx, to, DRUMS[note], when, part.gain);
      continue;
    }
    // Held until the next note, up to a point.
    let held = 1;
    while (held < 4 && all[(at + held) % all.length] === '.') held++;
    const pitch = pitchOf(note);
    layer(ctx, to, { wave: part.wave, from: pitch, to: pitch, time: length * held * 0.95, gain: part.gain }, when);
  }
}

/** Browsers only allow sound after a touch, so nothing exists until then. */
class Sound {
  private ctx: AudioContext | null = null;
  private effects!: GainNode;
  private tunes!: GainNode;
  private last: Partial<Record<Effect, number>> = {};
  private wanted: TuneName | null = null;
  private step = 0;
  private next = 0;

  constructor() {
    const wake = () => {
      if (!settings().effects && !settings().music) return;
      if (!this.ctx) this.start();
      else if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
    };
    for (const type of ['pointerup', 'keydown']) addEventListener(type, wake, true);
    addEventListener('visibilitychange', () => {
      if (document.hidden) void this.ctx?.suspend();
      else void this.ctx?.resume();
    });
    addEventListener('settingschange', () => {
      wake();
      this.mix();
    });
    setInterval(() => this.compose(), 60);
  }
  private start() {
    try {
      this.ctx = new AudioContext();
    } catch {
      return; // No sound on this device. The game does not need it.
    }
    const limit = this.ctx.createDynamicsCompressor();
    limit.connect(this.ctx.destination);
    this.effects = this.ctx.createGain();
    this.tunes = this.ctx.createGain();
    this.effects.connect(limit);
    this.tunes.connect(limit);
    this.mix();
    void this.ctx.resume();
  }
  private mix() {
    if (!this.ctx) return;
    this.effects.gain.value = settings().effects ? data.volume.effects : 0;
    this.tunes.gain.value = settings().music ? data.volume.music : 0;
  }
  play(name: Effect, strength = 1) {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running' || !settings().effects) return;
    if (ctx.currentTime - (this.last[name] ?? -1) < data.gap) return;
    this.last[name] = ctx.currentTime;
    playEffect(ctx, this.effects, name, ctx.currentTime, strength);
  }
  /** Changes the tune, or stops it. */
  tune(name: TuneName | null) {
    if (name === this.wanted) return;
    this.wanted = name;
    this.step = this.next = 0;
  }
  /** Lines up the next fraction of a second of music. */
  private compose() {
    const { ctx, wanted } = this;
    if (!ctx || ctx.state !== 'running' || !wanted || !settings().music) return;
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.05;
    for (; this.next < ctx.currentTime + 0.25; this.next += 60 / data.tunes[wanted].stepsPerMinute) playStep(ctx, this.tunes, wanted, this.step++, this.next);
  }
}
export const sound = new Sound();
