import { matchTuning, rules, type Skills } from './config';
import { ballPath, isFairBall, type Path } from './ballPath';
import { bunt, swing, type Aim, type BattedBall } from './contact';
import { applyCall, type Count, type PitchCall } from './count';
import { aimPitch, ballFlagTime, throwPitch, type Pitch, type Target } from './pitch';
import type { Rng } from './rng';
import { Fired, has, traitOf, traitTuning } from './traits';

export type BatterAction =
  | { type: 'leave' }
  /** byHand is set for a person's own swings, which the difficulty applies to. */
  | { type: 'swing'; tapTime: number; aim: Aim; byHand?: boolean }
  | { type: 'bunt'; aim: Aim };

export interface PitchOutcome {
  call: PitchCall;
  count: Count;
  ball: BattedBall | null;
  path: Path | null;
  /** Set once the at bat is over. A ball in play is then settled by LivePlay. */
  result: 'walk' | 'strikeout' | 'inPlay' | null;
}

/** What an at bat needs to know for the batter's trait to work. */
export interface AtBatTraits {
  /** Who is batting. */
  who: string;
  /** Traits that work once a match and have been used. */
  used?: string[];
  /** Traits already at work, such as a boost from the batter before. */
  fired?: string[];
  /** How hard the ball comes off the bat when a person swings, on the chosen difficulty. 1 is as simulated. */
  exitSpeed?: number;
  /** Where the last few pitches were aimed, oldest first. Added to as more are thrown, so batters get used to a favourite spot. */
  aimedAt?: number[];
}

/** One batter against one pitcher, up to the moment the ball is put in play. */
export class AtBat {
  result: PitchOutcome['result'] = null;
  pitch: Pitch | null = null;

  constructor(
    private readonly skills: Skills,
    readonly pitching: number,
    readonly rng: Rng,
    public count: Count = { balls: 0, strikes: 0 },
    readonly timingScale = 1,
    private readonly traits: AtBatTraits = { who: '' },
  ) {
    this.fired = new Fired(traits.fired);
  }
  readonly fired: Fired;
  /** One pitch, once a match, that seems to hang in the air. */
  slow = false;

  /** The batter's skills at this moment. */
  get batter(): Skills {
    const { who } = this.traits;
    const wound = this.leavesFirst && this.fired.list.includes(who) ? has(who, 'powerBonus') : 0;
    if (!wound && !this.slow) return this.skills;
    return { ...this.skills, power: Math.min(10, this.skills.power + wound), contact: this.slow ? traitTuning.slowMotion.contact : this.skills.contact };
  }
  private get leavesFirst() {
    return traitOf(this.traits.who)?.trigger === 'firstPitchTaken';
  }
  /** Someone who likes to look at one first. */
  get wantsToLeave() {
    return this.leavesFirst && this.isFirst;
  }
  private get isFirst() {
    return this.count.balls + this.count.strikes === 0;
  }
  /** Whether the batter sees where a pitch is going before it is thrown. */
  get foresees() {
    return has(this.traits.who, 'previewPitch') > 0;
  }
  /** When the batter is told that a pitch is a bad one, in seconds after release. */
  flagTime(pitch: Pitch) {
    return ballFlagTime(pitch, this.batter.discipline) * (has(this.traits.who, 'earlyBallCue') ? traitTuning.earlyFlag : 1);
  }

  /** How used to a spot the batters are, from 0 to 1. */
  private known(x: number) {
    const { pitches, near } = matchTuning.computerBatter.memory;
    const before = (this.traits.aimedAt ??= []);
    const share = before.filter((was) => Math.abs(was - x) <= near).length / pitches;
    before.push(x);
    if (before.length > pitches) before.shift();
    return share;
  }
  /** Told where a person means to pitch, just before the ball goes. */
  onThrow: ((target: Target) => void) | null = null;
  /** Give a target when a person is pitching. */
  nextPitch(target?: Target): Pitch {
    if (this.result) throw new Error('The at bat is over');
    if (target) this.onThrow?.(target);
    this.pitch = target ? { ...aimPitch(this.pitching, this.rng, target), known: this.known(target.x) } : throwPitch(this.pitching, this.rng);
    const { who, used } = this.traits;
    this.slow = has(who, 'slowMotion') > 0 && this.count.strikes === rules.atBat.strikesForOut - 1 && !used?.includes(who) && !this.fired.list.includes(who);
    if (this.slow) this.fired.add(who);
    if (this.foresees) {
      this.pitch.readAt = 0;
      this.fired.add(who);
    }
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
      if (ball && action.type === 'swing' && action.byHand) ball.speed *= this.traits.exitSpeed ?? 1;
      call = !ball ? 'swingingStrike' : isFairBall(ball) ? 'inPlay' : 'foul';
    }
    const { who } = this.traits;
    if (action.type === 'leave') {
      if (this.wantsToLeave || (!pitch.strike && has(who, 'earlyBallCue'))) this.fired.add(who);
    } else if (ball && call === 'inPlay' && has(who, 'distanceMultiplier') && (ball.quality ?? 0) >= traitTuning.cleanQuality && ball.launch >= traitTuning.cleanLaunch) {
      // Distance goes with the square of the speed.
      ball.speed *= Math.sqrt(has(who, 'distanceMultiplier'));
      this.fired.add(who);
    }
    const next = applyCall(this.count, call);
    this.count = next.count;
    this.result = next.result === 'continue' ? null : next.result;
    return { call, count: this.count, ball, path: ball && ballPath(ball), result: this.result };
  }
}
