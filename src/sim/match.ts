import { AtBat } from './atBat';
import { difficulty, groundAt, matchTuning, PARKS, POSITIONS, rules, tuning, type Player } from './config';
import { playOut } from './computer';
import type { BattedBall } from './contact';
import type { Count } from './count';
import { LivePlay, type BatterResult, type Fielders, type Out, type PlaySummary } from './play';
import { createRng, type Rng } from './rng';
import { substitute, type TeamSheet } from './team';

export type Stage = keyof typeof rules.match.innings;
/** One finished at bat. Match reports are written from these, so keep them truthful and complete. */
export interface LogEntry {
  inning: number;
  half: 0 | 1;
  batter: string;
  pitcher: string;
  result: BatterResult | 'walk' | 'strikeout';
  runs: string[];
  outs: Out[];
  fielder?: string;
  feet?: number;
}
/** Everything needed to save and resume. Plain data only. */
export interface MatchState {
  stage: Stage;
  /** teams[0] bats first. */
  teams: [TeamSheet, TeamSheet];
  /** Which team the person is playing, or null for a simulated match. */
  user: 0 | 1 | null;
  inning: number;
  half: 0 | 1;
  outs: number;
  bases: (string | null)[];
  count: Count;
  next: [number, number];
  /** Runs in each innings, for each team. */
  line: [number[], number[]];
  log: LogEntry[];
  phase: 'atBat' | 'break' | 'over';
  keyMomentsUsed: number;
  /** Half innings the batting captain ended early, as a kindness. */
  endedEarly: { inning: number; half: 0 | 1 }[];
  difficulty: string;
  /** Which park, so the ground plays the same after a save. */
  venue: string;
  /** How baked the ground is. */
  ground: string;
  rng: number;
}

export class Match {
  readonly rng: Rng;
  constructor(readonly state: MatchState) {
    this.rng = createRng(state.rng);
  }

  static create(first: TeamSheet, second: TeamSheet, seed: number, options: { user?: 0 | 1; stage?: Stage; difficulty?: string; venue?: string; ground?: string } = {}) {
    return new Match({
      stage: options.stage ?? 'league',
      teams: [first, second],
      user: options.user ?? null,
      inning: 1,
      half: 0,
      outs: 0,
      bases: [null, null, null],
      count: { balls: 0, strikes: 0 },
      next: [0, 0],
      line: [[0], []],
      log: [],
      phase: 'atBat',
      keyMomentsUsed: 0,
      endedEarly: [],
      difficulty: difficulty(options.difficulty ?? null).id,
      venue: options.venue ?? tuning.venue,
      ground: options.ground ?? groundAt(options.venue ?? tuning.venue).id,
      rng: seed,
    });
  }

  /** A copy that is safe to store. */
  snapshot(): MatchState {
    return structuredClone({ ...this.state, rng: this.rng.state() });
  }

  get innings() {
    return rules.match.innings[this.state.stage];
  }
  get batting() {
    return this.state.teams[this.state.half];
  }
  get fielding() {
    return this.state.teams[this.state.half === 0 ? 1 : 0];
  }
  get userIsBatting() {
    return this.state.user === this.state.half;
  }
  get batter(): Player {
    return this.batting.players[this.batting.batting[this.state.next[this.state.half]]];
  }
  get pitcher(): Player {
    return this.fielding.players[this.fielding.fielding.P];
  }
  get fielders(): Fielders {
    const { fielding, players } = this.fielding;
    return Object.fromEntries(POSITIONS.map((pos) => [pos, players[fielding[pos]]])) as Fielders;
  }
  get score(): [number, number] {
    const sum = (runs: number[]) => runs.reduce((a, b) => a + b, 0);
    return [sum(this.state.line[0]), sum(this.state.line[1])];
  }
  /** Index of the winning team, or null for a draw or an unfinished match. */
  get winner(): 0 | 1 | null {
    const [a, b] = this.score;
    return this.state.phase !== 'over' || a === b ? null : a > b ? 0 : 1;
  }

  /** Finals have people watching. */
  get hasCrowd() {
    return PARKS.find((p) => p.id === this.state.venue)!.mechanics?.some((m) => m === 'crowdPressure') ?? false;
  }
  /** With a crowd and a close score late on, whoever is batting by hand has a little less time to get it right. */
  get underPressure() {
    const { lastInnings, margin } = matchTuning.pressure;
    const [a, b] = this.score;
    return this.userIsBatting && this.hasCrowd && this.state.inning > this.innings - lastInnings && Math.abs(a - b) <= margin;
  }

  startAtBat(): AtBat {
    const timing = (this.userIsBatting ? difficulty(this.state.difficulty).timing : 1) * (this.underPressure ? matchTuning.pressure.timing : 1);
    return new AtBat(this.batter.skills, this.pitcher.skills.pitching, this.rng, { ...this.state.count }, timing);
  }
  startPlay(ball: BattedBall, control?: 'running' | 'fielding'): LivePlay {
    return new LivePlay({
      ground: groundAt(this.state.venue, this.state.ground),
      ball,
      control,
      batter: this.batter,
      on: this.state.bases.map((id) => (id ? this.batting.players[id] : null)),
      outs: this.state.outs,
      fielders: this.fielders,
      rng: this.rng,
    });
  }

  finishWalk() {
    // Only runners with someone right behind them are pushed along.
    const bases = [...this.state.bases];
    const runs: string[] = [];
    let moving: string | null = this.batter.id;
    for (let i = 0; i < 3 && moving; i++) [bases[i], moving] = [moving, bases[i]];
    if (moving) runs.push(moving);
    return this.finish({ result: 'walk', runs, outs: [] }, bases);
  }
  finishStrikeout() {
    return this.finish({ result: 'strikeout', runs: [], outs: [] }, this.state.bases, 1);
  }
  finishPlay(play: PlaySummary) {
    const { batter, runs, outs, bases, fielder, carry } = play;
    return this.finish({ result: batter, runs, outs, fielder, feet: Math.round(carry) }, bases, outs.length);
  }

  private finish(entry: Omit<LogEntry, 'inning' | 'half' | 'batter' | 'pitcher'>, bases: (string | null)[], outs = 0): LogEntry {
    const s = this.state;
    const full: LogEntry = { inning: s.inning, half: s.half, batter: this.batter.id, pitcher: this.pitcher.id, ...entry };
    s.log.push(full);
    s.line[s.half][s.inning - 1] += entry.runs.length;
    s.bases = bases;
    s.outs += outs;
    s.count = { balls: 0, strikes: 0 };
    s.next[s.half] = (s.next[s.half] + 1) % this.batting.batting.length;
    const [first, second] = this.score;
    const secondHasWon = s.half === 1 && s.inning >= this.innings && second > first;
    if (secondHasWon) s.phase = 'over';
    else if (s.outs >= rules.match.outsPerHalfInning) this.endHalf();
    return full;
  }

  /** The Basemakers sometimes stop batting when they are well ahead. Only the person can choose to, and only between batters. */
  get canEndInnings() {
    const { phase, count, user } = this.state;
    if (phase !== 'atBat' || !this.userIsBatting || count.balls || count.strikes) return false;
    return this.score[user!] - this.score[1 - user!] >= matchTuning.endInnings.lead;
  }
  /** Whoever was due to bat leads off next time. */
  endInnings() {
    if (!this.canEndInnings) throw new Error('This innings cannot be ended');
    const { inning, half } = this.state;
    this.state.endedEarly.push({ inning, half });
    this.endHalf();
  }

  private endHalf() {
    const s = this.state;
    const [first, second] = this.score;
    const last = s.inning >= this.innings;
    if (last && s.half === 0 && second > first) s.phase = 'over';
    else if (last && s.half === 1 && (first !== second || rules.match.drawsAllowed.includes(s.stage))) s.phase = 'over';
    else s.phase = 'break';
  }

  /** Moves on from a break to the next half innings. */
  startNextHalf() {
    const s = this.state;
    if (s.phase !== 'break') throw new Error('Not between innings');
    if (s.half === 1) s.inning++;
    s.half = s.half === 0 ? 1 : 0;
    s.line[s.half].push(0);
    s.outs = 0;
    s.bases = [null, null, null];
    s.keyMomentsUsed = 0;
    s.phase = 'atBat';
  }

  /** Substitutions the captain planned for the end of this innings. Returns those made. */
  makePlannedSubstitutions(side: 0 | 1) {
    const s = this.state;
    const team = s.teams[side];
    const due = s.phase === 'break' && s.half === 1 ? team.planned.filter((p) => p.afterInnings === s.inning) : [];
    team.planned = team.planned.filter((p) => !due.includes(p));
    return due.filter(({ on, off }) => {
      const possible = team.bench.includes(on) && team.batting.includes(off);
      if (possible) substitute(team, on, off);
      return possible;
    });
  }

  /** Whether the person should take over in the field for this batter. */
  isKeyMoment(): boolean {
    const s = this.state;
    if (s.keyMomentsUsed >= matchTuning.flow.keyMoments.perHalfInning) return false;
    const on = s.bases.filter(Boolean).length;
    const [a, b] = this.score;
    const tightFinish = s.inning >= this.innings && Math.abs(a - b) <= 3;
    const firstBatter = s.outs === 0 && on === 0 && s.line[s.half][s.inning - 1] === 0;
    return on === 3 || (s.outs === 2 && on > 0) || tightFinish || firstBatter;
  }
  /** Whether a ball already hit is worth handing over: a real chance of a catch. */
  isChance(play: LivePlay): boolean {
    const k = matchTuning.flow.keyMoments;
    return this.state.keyMomentsUsed < k.perHalfInning && play.catchable && play.path.hang >= k.chanceHang;
  }

  /** Plays one at bat with no one watching. */
  simulateAtBat(): LogEntry {
    const outcome = playOut(this.startAtBat());
    if (outcome.result === 'walk') return this.finishWalk();
    if (outcome.result === 'strikeout') return this.finishStrikeout();
    return this.finishPlay(this.startPlay(outcome.ball!).finish());
  }
  simulate() {
    while (this.state.phase !== 'over') {
      if (this.state.phase === 'break') {
        this.makePlannedSubstitutions(0);
        this.makePlannedSubstitutions(1);
        this.startNextHalf();
      } else this.simulateAtBat();
    }
    return this;
  }
}
