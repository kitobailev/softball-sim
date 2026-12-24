import type { AtBat, BatterAction } from './atBat';
import { matchTuning, tuning, type Skills } from './config';
import { ballFlagTime, outsideBy, type Pitch } from './pitch';
import type { BattedBall } from './contact';
import type { LivePlay } from './play';
import type { Rng } from './rng';

/** How a computer batter answers a pitch: roughly on time, roughly on target. */
export function chooseAction(pitch: Pitch, skills: Skills, rng: Rng, flaggedAt = ballFlagTime(pitch, skills.discipline)): BatterAction {
  const c = matchTuning.computerBatter;
  // Against someone aiming by hand, the edges are harder to hit and a near miss is harder to spot, until they keep going back to it.
  const { known } = pitch;
  const aimed = known !== undefined;
  const easier = aimed ? c.farOff * (outsideBy(pitch.x, pitch.h) - c.nearMiss) + c.learnBalls * known : 0;
  const noticed = !pitch.strike && pitch.duration - flaggedAt > c.flagReaction - easier + rng.gauss(c.flagNoise);
  if (noticed) return { type: 'leave' };
  // The later a pitch can be read and the higher its arc, the worse the aim.
  const edge = aimed ? c.handError + c.edgeError * Math.min(1, Math.abs(pitch.x) / tuning.strikeZone.halfWidth) ** 2 * (1 - c.learnEdges * known) : 0;
  const wobble = c.aimError + edge + c.lateReadError * (pitch.readAt / pitch.duration) + c.highArcError * Math.max(0, pitch.apex - 9);
  return {
    type: 'swing',
    tapTime: pitch.duration - tuning.swing.delay + rng.gauss(c.timingError),
    aim: { x: pitch.x + rng.gauss(wobble), h: pitch.h + rng.gauss(wobble) },
  };
}

/** The computer batting for whoever is up, traits and all. */
export function answer(atBat: AtBat, pitch: Pitch): BatterAction {
  return atBat.wantsToLeave ? { type: 'leave' } : chooseAction(pitch, atBat.batter, atBat.rng, atBat.flagTime(pitch));
}

/** Plays pitches until the at bat ends, or somebody can get under a foul. If that is dropped it was only a strike, so carry on from there unless it was the last one. */
export function playOut(atBat: AtBat, chance: (foul: BattedBall) => LivePlay | null = () => null) {
  for (;;) {
    const pitch = atBat.nextPitch();
    const outcome = atBat.respond(answer(atBat, pitch));
    const foul = outcome.call === 'foul' ? chance(outcome.ball!) : null;
    if (outcome.result || foul) return { ...outcome, foul };
  }
}
