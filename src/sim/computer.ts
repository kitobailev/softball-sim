import type { AtBat, BatterAction } from './atBat';
import { matchTuning, tuning, type Skills } from './config';
import { ballFlagTime, type Pitch } from './pitch';
import type { Rng } from './rng';

/** How a computer batter answers a pitch: roughly on time, roughly on target. */
export function chooseAction(pitch: Pitch, skills: Skills, rng: Rng): BatterAction {
  const c = matchTuning.computerBatter;
  const noticed = !pitch.strike && pitch.duration - ballFlagTime(pitch, skills.discipline) > c.flagReaction + rng.gauss(c.flagNoise);
  if (noticed) return { type: 'leave' };
  // The later a pitch can be read and the higher its arc, the worse the aim.
  const wobble = c.aimError + c.lateReadError * (pitch.readAt / pitch.duration) + c.highArcError * Math.max(0, pitch.apex - 9);
  return {
    type: 'swing',
    tapTime: pitch.duration - tuning.swing.delay + rng.gauss(c.timingError),
    aim: { x: pitch.x + rng.gauss(wobble), h: pitch.h + rng.gauss(wobble) },
  };
}

/** Plays pitches until the at bat ends. */
export function playOut(atBat: AtBat) {
  for (;;) {
    const pitch = atBat.nextPitch();
    const outcome = atBat.respond(chooseAction(pitch, atBat.batter, atBat.rng));
    if (outcome.result) return outcome;
  }
}
