import { bySkill, rules, tuning } from './config';
import type { Rng } from './rng';

export const GRAVITY = 32.2;

export interface Pitch {
  /** Where it crosses the plate. x is feet right of centre from behind the plate; h is height. */
  x: number;
  h: number;
  apex: number;
  startX: number;
  /** Seconds from release to plate, as played. */
  duration: number;
  /** When the batter can first read where it is going, in seconds after release. */
  readAt: number;
  strike: boolean;
  /** Only for a pitch someone aimed: how used to that spot the batters are, from 0 to 1. */
  known?: number;
}
/** What a person pitching chose: how high, and how many feet right of the middle of the plate. */
export interface Target {
  apex: number;
  x: number;
}
export type BallReason = 'over' | 'under' | 'high' | 'low' | 'wide';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function isStrike(x: number, h: number, apex: number): boolean {
  const z = tuning.strikeZone;
  const arc = rules.pitch.arcFeet;
  const legalArc = apex >= arc.min && apex <= arc.max;
  return legalArc && Math.abs(x) <= z.halfWidth && h >= z.knee && h <= z.shoulder;
}

/** Feet outside the strike zone. Zero for anything over the plate. */
export function outsideBy(x: number, h: number): number {
  const z = tuning.strikeZone;
  return Math.hypot(Math.max(0, Math.abs(x) - z.halfWidth), Math.max(0, z.knee - h, h - z.shoulder));
}

/** Why a pitch nobody swung at was a ball, or null if it was a strike. */
export function whyBall({ x, h, apex, strike }: Pitch): BallReason | null {
  if (strike) return null;
  const z = tuning.strikeZone;
  const arc = rules.pitch.arcFeet;
  if (apex > arc.max) return 'over';
  if (apex < arc.min) return 'under';
  const tall = Math.max(z.knee - h, h - z.shoulder);
  return Math.abs(x) - z.halfWidth >= tall ? 'wide' : h > z.shoulder ? 'high' : 'low';
}

/** The arcs in the gold band, in feet. Better pitchers get a wider one. It never reaches the legal limits. */
export function goldBand(pitching: number): [number, number] {
  const { from, to } = tuning.pitch.meter.gold;
  return [bySkill(from, pitching), bySkill(to, pitching)];
}
export function isGold(apex: number, pitching: number): boolean {
  const [from, to] = goldBand(pitching);
  const { forgive } = tuning.pitch.meter;
  return apex >= from - forgive && apex <= to + forgive;
}
export const overPlate = (x: number) => Math.abs(x) <= tuning.strikeZone.halfWidth;

function flightTimes(apex: number, h: number) {
  const up = Math.sqrt((2 * (apex - tuning.pitch.releaseHeight)) / GRAVITY);
  const down = Math.sqrt((2 * (apex - h)) / GRAVITY);
  return { up, total: up + down };
}

export function makePitch(x: number, h: number, apex: number, startX = 0, pitching = 1): Pitch {
  const duration = flightTimes(apex, h).total * tuning.pitch.slowdown;
  const readAt = duration * bySkill(tuning.pitch.skill.markerAt, pitching);
  return { x, h, apex, startX, duration, readAt, strike: isStrike(x, h, apex) };
}

/** A pitch thrown by hand. Let go in the gold it does as it is told: over the plate is a strike, and off the plate is not. */
export function aimPitch(pitching: number, rng: Rng, target: Target): Pitch {
  const { drift, wild } = tuning.pitch.meter;
  const z = tuning.strikeZone;
  const midH = (z.knee + z.shoulder) / 2;
  const hair = 0.03;
  let x: number;
  let h: number;
  if (isGold(target.apex, pitching)) {
    x = target.x + rng.gauss(bySkill(drift.x, pitching));
    const side = target.x < 0 ? -1 : 1;
    x = overPlate(target.x) ? clamp(x, hair - z.halfWidth, z.halfWidth - hair) : side * Math.max(z.halfWidth + hair, side * x);
    h = clamp(midH + rng.gauss(bySkill(drift.h, pitching)), z.knee + hair, z.shoulder - hair);
  } else {
    const error = bySkill(tuning.pitch.skill.placementError, pitching) * wild;
    x = target.x + rng.gauss(error * 0.7);
    h = clamp(midH + rng.gauss(error), 0.3, 5.5);
  }
  return makePitch(x, h, clamp(target.apex, 5.6, 14), rng.range(-0.5, 0.5), pitching);
}

export function throwPitch(pitching: number, rng: Rng): Pitch {
  const p = tuning.pitch;
  const z = tuning.strikeZone;
  const edge = bySkill(p.skill.edgeBias, pitching);
  const error = bySkill(p.skill.placementError, pitching);
  // Better pitchers aim nearer the edges and miss by less.
  const reach = () => {
    const spread = rng.next();
    const side = rng.next() < 0.5 ? -1 : 1;
    return side * (spread * (1 - edge) * 0.6 + edge * (0.35 + 0.45 * spread));
  };
  const midH = (z.knee + z.shoulder) / 2;
  const halfH = (z.shoulder - z.knee) / 2;
  const x = reach() * z.halfWidth + rng.gauss(error * 0.7);
  const h = clamp(midH + reach() * halfH + rng.gauss(error), 0.3, 5.5);
  const wanted = rng.range(p.apexRange[0], p.apexRange[1]);
  const arcError = bySkill(p.skill.arcError, pitching);
  const apex = clamp(wanted + rng.gauss(arcError), 5.6, 14);
  return makePitch(x, h, apex, rng.range(-0.5, 0.5), pitching);
}

/** Ball position t seconds after release. y is feet in front of the plate. */
export function pitchPosition(pitch: Pitch, t: number) {
  const { up } = flightTimes(pitch.apex, pitch.h);
  const real = t / tuning.pitch.slowdown;
  const share = t / pitch.duration;
  return {
    x: pitch.startX + (pitch.x - pitch.startX) * share,
    y: tuning.pitch.distance * (1 - share),
    z: Math.max(0.15, pitch.apex - (GRAVITY * (real - up) ** 2) / 2),
  };
}

/** When a pitch that will be a ball gets flagged to the batter, in seconds after release. */
export function ballFlagTime(pitch: Pitch, discipline: number): number {
  return pitch.duration * bySkill(tuning.swing.skill.ballFlagAt, discipline);
}
