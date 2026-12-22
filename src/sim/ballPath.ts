import { groundAt, matchTuning, tuning, type Ground } from './config';
import type { BattedBall } from './contact';
import { GRAVITY } from './pitch';

export interface Point {
  x: number;
  y: number;
  z: number;
}
export interface Path {
  /** Seconds until it first lands, and how far it carries. */
  hang: number;
  carry: number;
  stopTime: number;
  total: number;
  at(t: number): Point;
}

/** Fair if it is between the two foul lines. The lines themselves are fair. */
export function isFair(x: number, y: number): boolean {
  return y >= 0 && Math.abs(x) <= y + 1e-9;
}
export function isFairBall(ball: BattedBall): boolean {
  const a = (ball.spray * Math.PI) / 180;
  return isFair(Math.sin(a), Math.cos(a));
}

const usual = groundAt(tuning.venue);
export function ballPath(ball: BattedBall, ground: Ground = usual): Path {
  const up = (ball.launch * Math.PI) / 180;
  const side = (ball.spray * Math.PI) / 180;
  const vh = ball.speed * Math.cos(up);
  const vz = ball.speed * Math.sin(up);
  const hang = (vz + Math.sqrt(vz * vz + 2 * GRAVITY * ball.height)) / GRAVITY;
  const carry = vh * hang;
  // Steeper landings lose more pace. Harder ground keeps the ball running.
  const steep = Math.atan2(Math.abs(vz - GRAVITY * hang), Math.max(vh, 1));
  const roll = Math.max(0, vh) * (1 - 0.7 * Math.sin(steep));
  const drag = matchTuning.fielding.groundDrag / ground.groundBallSpeed;
  const rollTime = roll / drag;
  const sin = Math.sin(side);
  const cos = Math.cos(side);
  return {
    hang,
    carry,
    stopTime: hang + rollTime,
    total: carry + (roll * rollTime) / 2,
    at(t) {
      const r = Math.min(Math.max(0, t - hang), rollTime);
      const d = t < hang ? vh * t : carry + roll * r - (drag * r * r) / 2;
      const z = t < hang ? ball.height + vz * t - (GRAVITY * t * t) / 2 : 0;
      return { x: d * sin, y: d * cos, z: Math.max(0, z) };
    },
  };
}
