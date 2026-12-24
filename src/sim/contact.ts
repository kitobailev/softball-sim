import { bySkill, tuning, type Skills } from './config';
import { outsideBy, type Pitch } from './pitch';
import type { Rng } from './rng';

export interface Aim {
  x: number;
  h: number;
}
export interface BattedBall {
  /** Feet per second off the bat. */
  speed: number;
  /** Degrees above the ground. */
  launch: number;
  /** Degrees from straight ahead. Negative is towards left field. */
  spray: number;
  height: number;
  bunted?: boolean;
  /** How well a full swing was struck, from 0 to 1. */
  quality?: number;
  /** How far out a full swing was. Quality comes from these and nothing else. */
  error?: SwingError;
}
export interface SwingError {
  /** Share of the timing window. Negative is early. */
  timing: number;
  /** Feet from the aim to the ball, right and up. */
  x: number;
  h: number;
  /** Share of quality lost to timing, and to aim. */
  lost: { timing: number; aim: number };
  /** Most of the aim was lost by reaching for a bad pitch. */
  reached: boolean;
}
export type Rating = 'ok' | 'good' | 'excellent' | 'perfect';
export type Hint = 'early' | 'late' | 'higher' | 'lower' | 'left' | 'right' | 'reached';

/** The person's own swing in words. Only ever feedback: it changes nothing about the hit. */
export const rate = (quality: number) => tuning.ratings.limits.find((l) => quality >= l.from)!.id as Rating;
/** The bigger of the two mistakes, for a swing with room to improve. */
export function hintFor(ball: BattedBall): Hint | null {
  const { quality, error: e } = ball;
  if (quality === undefined || !e || !['ok', 'good'].includes(rate(quality))) return null;
  if (e.lost.timing >= e.lost.aim) return e.timing < 0 ? 'early' : 'late';
  if (e.reached) return 'reached';
  return Math.abs(e.x) > Math.abs(e.h) ? (e.x < 0 ? 'left' : 'right') : e.h < 0 ? 'lower' : 'higher';
}

/** scale widens or narrows it for the chosen difficulty. */
export function timingWindow(contact: number, scale = 1) {
  return bySkill(tuning.swing.skill.timingWindow, contact) * scale;
}
export function aimRadius(contact: number) {
  return bySkill(tuning.swing.skill.aimRadius, contact);
}

/** Distance from aim to ball. Chasing a pitch outside the zone makes it harder to hit. */
function missBy(pitch: Pitch, aim: Aim) {
  return Math.hypot(pitch.x - aim.x, pitch.h - aim.h) + outsideBy(pitch.x, pitch.h) * tuning.swing.chasePenalty;
}

/**
 * A full swing. tapTime is seconds after release. Returns null for a miss.
 * Early pulls it left, late sends it right. Aiming under the ball lifts it.
 */
export function swing(pitch: Pitch, tapTime: number, aim: Aim, skills: Skills, rng: Rng, timingScale = 1): BattedBall | null {
  const s = tuning.swing;
  const timing = (tapTime + s.delay - pitch.duration) / timingWindow(skills.contact, timingScale);
  const off = missBy(pitch, aim) / aimRadius(skills.contact);
  if (Math.abs(timing) > 1 || off > 1) return null;
  const lost = { timing: s.timingQualityLoss * timing ** 2, aim: s.aimQualityLoss * off ** 2 };
  const quality = (1 - lost.timing) * (1 - lost.aim);
  const [x, h] = [pitch.x - aim.x, pitch.h - aim.h];
  const spray = timing * s.sprayPerTiming + rng.gauss(s.sprayNoise);
  // Badly mistimed, it comes off the edge of the bat, and some of those go straight up.
  const popsUp = Math.abs(spray) > 45 && rng.next() < s.popUp.share;
  return {
    speed: bySkill(s.skill.exitSpeed, skills.power) * (s.minSpeedShare + (1 - s.minSpeedShare) * quality),
    launch: popsUp ? s.popUp.launch + rng.gauss(s.popUp.noise) : s.launchBase + (pitch.h - aim.h) * s.launchPerFoot + rng.gauss(s.launchNoise),
    spray,
    height: pitch.h,
    quality,
    error: { timing, x, h, lost, reached: outsideBy(pitch.x, pitch.h) * s.chasePenalty > Math.hypot(x, h) },
  };
}

/** A bunt needs no timing, only aim. Aim to one side of the ball to steer it that way. */
export function bunt(pitch: Pitch, aim: Aim, skills: Skills, rng: Rng): BattedBall | null {
  const b = tuning.bunt;
  const radius = aimRadius(skills.contact) + b.radiusBonus;
  const off = missBy(pitch, aim) / radius;
  if (off > 1) return null;
  // Good contact deadens the ball. Skilled hands do it more reliably.
  const soft = (1 - off) * bySkill([0.7, 1], skills.contact);
  return {
    speed: b.speed[1] - (b.speed[1] - b.speed[0]) * soft + rng.gauss(2),
    launch: b.launchBase + (pitch.h - aim.h) * b.launchPerFoot + rng.gauss(b.launchNoise),
    spray: (aim.x - pitch.x) * b.sprayPerFoot + rng.gauss(b.sprayNoise),
    height: pitch.h,
    bunted: true,
  };
}
