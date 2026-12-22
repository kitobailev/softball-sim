import type { Skills } from './config';
import { bunt, swing, type Aim, type BattedBall } from './contact';
import { applyCall, type Count, type PitchCall } from './count';
import { ballPath, fieldBall, isFairBall, type Path, type Play } from './fielding';
import { throwPitch, type Pitch } from './pitch';
import { createRng, type Rng } from './rng';

export type BatterAction =
  | { type: 'leave' }
  | { type: 'swing'; tapTime: number; aim: Aim }
  | { type: 'bunt'; aim: Aim };

export type AtBatResult = 'walk' | 'strikeout' | Play['result'];

export interface PitchOutcome {
  call: PitchCall;
  count: Count;
  ball: BattedBall | null;
  path: Path | null;
  play: Play | null;
  /** Set once the at bat is over. */
  result: AtBatResult | null;
}

/** One batter against one pitcher. Same seed and same actions give the same at bat. */
export class AtBat {
  count: Count = { balls: 0, strikes: 0 };
  result: AtBatResult | null = null;
  pitch: Pitch | null = null;
  private rng: Rng;

  constructor(
    readonly batter: Skills,
    readonly pitching: number,
    seed: number,
  ) {
    this.rng = createRng(seed);
  }

  nextPitch(): Pitch {
    if (this.result) throw new Error('The at bat is over');
    this.pitch = throwPitch(this.pitching, this.rng);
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
          ? swing(pitch, action.tapTime, action.aim, this.batter, this.rng)
          : bunt(pitch, action.aim, this.batter, this.rng);
      call = !ball ? 'swingingStrike' : isFairBall(ball) ? 'inPlay' : 'foul';
    }

    const next = applyCall(this.count, call);
    this.count = next.count;
    const play = call === 'inPlay' ? fieldBall(ball!, this.batter, this.rng) : null;
    if (play) this.result = play.result;
    else if (next.result === 'walk' || next.result === 'strikeout') this.result = next.result;
    return { call, count: this.count, ball, path: play?.path ?? (ball && ballPath(ball)), play, result: this.result };
  }
}
