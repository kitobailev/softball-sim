import { rules } from './config';

export type PitchCall = 'ball' | 'calledStrike' | 'swingingStrike' | 'foul' | 'inPlay';
export interface Count {
  balls: number;
  strikes: number;
}
export type CountResult = 'continue' | 'walk' | 'strikeout' | 'inPlay';

/** Applies one pitch to the count, using the league's rules. */
export function applyCall(count: Count, call: PitchCall): { count: Count; result: CountResult } {
  const r = rules.atBat;
  if (call === 'inPlay') return { count, result: 'inPlay' };
  if (call === 'ball') {
    const balls = count.balls + 1;
    return { count: { ...count, balls }, result: balls >= r.ballsForWalk ? 'walk' : 'continue' };
  }
  let isStrike = true;
  if (call === 'swingingStrike') isStrike = r.swingAndMissIsStrike;
  if (call === 'foul') {
    const wouldBeOut = count.strikes + 1 >= r.strikesForOut;
    isStrike = r.foulIsStrike && (!wouldBeOut || r.foulOnTwoStrikesIsOut);
  }
  const strikes = count.strikes + (isStrike ? 1 : 0);
  return { count: { ...count, strikes }, result: strikes >= r.strikesForOut ? 'strikeout' : 'continue' };
}
