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
}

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

export function throwPitch(pitching: number, rng: Rng, chosenApex?: number): Pitch {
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
  const wanted = chosenApex ?? rng.range(p.apexRange[0], p.apexRange[1]);
  const arcError = bySkill(chosenApex === undefined ? p.skill.arcError : p.meter.error, pitching);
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
