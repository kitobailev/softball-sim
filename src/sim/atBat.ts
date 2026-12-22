import type { Skills } from './config';
import { ballPath, isFairBall, type Path } from './ballPath';
import { bunt, swing, type Aim, type BattedBall } from './contact';
import { applyCall, type Count, type PitchCall } from './count';
import { throwPitch, type Pitch } from './pitch';
import type { Rng } from './rng';

export type BatterAction =
  | { type: 'leave' }
  | { type: 'swing'; tapTime: number; aim: Aim }
  | { type: 'bunt'; aim: Aim };

export interface PitchOutcome {
  call: PitchCall;
  count: Count;
  ball: BattedBall | null;
  path: Path | null;
  /** Set once the at bat is over. A ball in play is then settled by LivePlay. */
  result: 'walk' | 'strikeout' | 'inPlay' | null;
}

/** One batter against one pitcher, up to the moment the ball is put in play. */
export class AtBat {
  result: PitchOutcome['result'] = null;
  pitch: Pitch | null = null;

  constructor(
    readonly batter: Skills,
    readonly pitching: number,
    readonly rng: Rng,
    public count: Count = { balls: 0, strikes: 0 },
    readonly timingScale = 1,
  ) {}

  /** Give an apex, in feet, when a person is choosing the arc. */
  nextPitch(apex?: number): Pitch {
    if (this.result) throw new Error('The at bat is over');
    this.pitch = throwPitch(this.pitching, this.rng, apex);
    return this.pitch;
  }

  respond(action: BatterAction): PitchOutcome {
    const pitch = this.pitch;
    if (!pitch) throw new Error('No pitch to respond to');
    this.pitch = null;

    let ball: BattedBall | null = null;
    let call: PitchCall;
    if (action.type === 'leave') {
      call = pitch.strike ? 'calledStrike' : 'ball';
    } else {
      ball =
        action.type === 'swing'
          ? swing(pitch, action.tapTime, action.aim, this.batter, this.rng, this.timingScale)
          : bunt(pitch, action.aim, this.batter, this.rng);
      call = !ball ? 'swingingStrike' : isFairBall(ball) ? 'inPlay' : 'foul';
    }
    const next = applyCall(this.count, call);
    this.count = next.count;
    this.result = next.result === 'continue' ? null : next.result;
    return { call, count: this.count, ball, path: ball && ballPath(ball), result: this.result };
  }
}
