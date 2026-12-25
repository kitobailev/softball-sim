import data from '../../data/sound.json';
import { settings } from '../state/settings';

export interface Layer { wave: string; from: number; to: number; time: number; gain: number; at?: number; rise?: number }
interface Tune { stepsPerMinute: number; /** Comes out of a pair of speakers on a pavement, instead of from nowhere. */ speakers?: boolean; parts: { wave: string; gain: number; notes: string }[] }
export type Effect = keyof typeof data.effects;
export type TuneName = keyof typeof data.tunes;
const SEMITONES: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
/** Pitch of a note such as F#5, in Hz. A4 is 440. */
export function pitchOf(note: string) {
  const [, letter, sharp, octave] = /^([A-G])(#?)(\d)~?$/.exec(note)!;
  return 440 * 2 ** ((SEMITONES[letter] + (sharp ? 1 : 0)) / 12 + Number(octave) - 4);
}
export const DRUMS: Record<string, Layer> = {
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
export function layer(ctx: BaseAudioContext, to: AudioNode, l: Layer, when: number, strength = 1) {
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
/** Someone singing one note with no words. A wobbly one starts well under the note and has to find it. Gives back what bends the note, for anyone who wants to. */
export function sing(ctx: BaseAudioContext, to: AudioNode, pitch: number, when: number, time: number, strength: number, wobbly: boolean, vowel: readonly [number, number]) {
  const end = when + time;
  const voice = ctx.createOscillator();
  voice.type = 'sawtooth';
  voice.frequency.value = pitch;
  voice.detune.setValueAtTime(wobbly ? -130 : -35, when);
  if (wobbly) {
    voice.detune.linearRampToValueAtTime(45, when + time * 0.4);
    voice.detune.linearRampToValueAtTime(-20, when + time * 0.65);
  }
  voice.detune.linearRampToValueAtTime(0, when + (wobbly ? time * 0.85 : Math.min(0.06, time / 2)));
  const shake = ctx.createOscillator();
  shake.frequency.value = 5.4;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, when);
  depth.gain.linearRampToValueAtTime(wobbly ? 34 : 14, end);
  shake.connect(depth).connect(voice.detune);
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, when);
  out.gain.linearRampToValueAtTime(strength, when + 0.03);
  out.gain.setValueAtTime(strength, Math.max(when + 0.03, end - 0.07));
  out.gain.linearRampToValueAtTime(0.0001, end);
  // The shape of a mouth: two bands of the voice come through, and which two makes the vowel.
  for (const [hz, share, q] of [[vowel[0], 1, 4], [vowel[1], 0.55, 7]]) {
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = hz;
    band.Q.value = q;
    const level = ctx.createGain();
    level.gain.value = share * 2;
    voice.connect(band).connect(level).connect(out);
  }
  out.connect(to);
  for (const o of [voice, shake]) {
    o.start(when);
    o.stop(end + 0.02);
  }
  return { bend: voice.detune, shake: depth.gain };
}
/** Oh, ah and la, more or less. */
export const VOWELS = [[430, 880], [720, 1180], [600, 1500]] as const;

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
    const sung = part.wave === 'voice';
    let held = 1;
    while (held < (sung ? 7 : 4) && all[(at + held) % all.length] === '.') held++;
    const pitch = pitchOf(note);
    if (sung) {
      sing(ctx, to, pitch, when, length * held * 0.94, part.gain, note.endsWith('~'), VOWELS[(at * 5 + (at >> 3)) % 3]);
      continue;
    }
    layer(ctx, to, { wave: part.wave, from: pitch, to: pitch, time: length * held * 0.95, gain: part.gain }, when);
  }
}

/** A pair of loud speakers on the pavement, off to the left, with the wall across the road answering a moment later. */
export function pavement(ctx: BaseAudioContext, to: AudioNode): AudioNode {
  const thin = ctx.createBiquadFilter();
  thin.type = 'highpass';
  thin.frequency.value = 130;
  const honk = ctx.createBiquadFilter();
  honk.type = 'peaking';
  honk.frequency.value = 1500;
  honk.gain.value = 5;
  const side = ctx.createStereoPanner();
  side.pan.value = -0.3;
  const wall = ctx.createDelay(0.3);
  wall.delayTime.value = 0.11;
  const back = ctx.createGain();
  back.gain.value = 0.2;
  thin.connect(honk).connect(side).connect(to);
  honk.connect(wall).connect(back).connect(to);
  return thin;
}
/** How hard each speaker is working at a moment in a tune, from 0 to 1: the top one for whoever is singing, and the bottom one for the drums. at is in steps. */
export function thump(name: TuneName, at: number): [top: number, bottom: number] {
  const { parts }: Tune = data.tunes[name];
  const drums = parts.find((p) => p.wave === 'noise') ?? parts[0];
  const since = (notes: string, back: number, fade: number, counts: (note: string) => number) => {
    const all = stepsOf(notes);
    let most = 0;
    for (let i = 0; i < back; i++) {
      const step = Math.floor(at) - i;
      if (step >= 0) most = Math.max(most, counts(all[step % all.length]) * Math.exp((step - at) * fade));
    }
    return most;
  };
  return [since(parts[0].notes, 7, 0.4, (n) => +(n !== '.')), since(drums.notes, 4, 0.95, (n) => (n === 'K' ? 1 : n === 'S' ? 0.75 : 0))];
}

/** Browsers only allow sound after a touch, so nothing exists until then. */
class Sound {
  private ctx: AudioContext | null = null;
  private effects!: GainNode;
  private tunes!: GainNode;
  /** The way to the speakers outside the pub. */
  private speakers!: AudioNode;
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
    this.speakers = pavement(this.ctx, this.tunes);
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
  /** The way to the speakers, for whoever has the microphone. null when nothing would be heard. */
  get microphone(): { ctx: AudioContext; to: AudioNode } | null {
    const { ctx } = this;
    return ctx && ctx.state === 'running' && settings().music ? { ctx, to: this.speakers } : null;
  }
  /** Changes the tune, or stops it. */
  tune(name: TuneName | null) {
    if (name === this.wanted) return;
    this.wanted = name;
    this.step = this.next = 0;
  }
  /** What can be heard now, and how many steps into it we are. null when there is no music. */
  get hearing(): { tune: TuneName; at: number } | null {
    const { ctx, wanted } = this;
    if (!ctx || ctx.state !== 'running' || !wanted || !settings().music || !this.next) return null;
    const at = this.step - ((this.next - ctx.currentTime + (ctx.outputLatency || 0)) * data.tunes[wanted].stepsPerMinute) / 60;
    return at < 0 ? null : { tune: wanted, at };
  }
  /** Lines up the next fraction of a second of music. */
  private compose() {
    const { ctx, wanted } = this;
    if (!ctx || ctx.state !== 'running' || !wanted || !settings().music) return;
    const tune: Tune = data.tunes[wanted];
    const to = tune.speakers ? this.speakers : this.tunes;
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.05;
    for (; this.next < ctx.currentTime + 0.25; this.next += 60 / tune.stepsPerMinute) playStep(ctx, to, wanted, this.step++, this.next);
  }
}
export const sound = new Sound();
