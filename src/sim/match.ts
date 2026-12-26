import { countAfter, pickCall, umpireFor, type Appeal, type UmpireCall, type UmpireDue } from './appeals';
import { AtBat } from './atBat';
import { alignment, difficulty, groundAt, matchTuning, PARKS, POSITIONS, rules, tuning, type Alignment, type Player, type Position, type Skills } from './config';
import { playOut } from './computer';
import type { BattedBall, Rating } from './contact';
import type { Count } from './count';
import { arriveLate, boost, decide, duringMatch, eventBy, eventTuning, outcomeOf, usualChoice, type Boost, type Effects, type GameEvent, type Happening } from './events';
import { LivePlay, type BatterResult, type Fielders, type Out, type PlaySummary } from './play';
import { effectsOf, varietyFor, type Ready } from './prep';
import { pub, type Tip } from './pub';
import { createRng, type Rng } from './rng';
import { substitute, type TeamSheet } from './team';
import { has, traitOf, traitTuning, VIBES } from './traits';
import { changeVibes, isFull, vibesData, vibesFrom } from './vibes';

const HITS = ['single', 'double', 'triple', 'homeRun'];
const OUTFIELD: Position[] = ['LF', 'LC', 'RC', 'RF'];
const INFIELD: Position[] = ['1B', '2B', 'SS', '3B'];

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
  /** How well the person struck it. Left out for swings the computer made, and in older saves. */
  rating?: Rating;
  /** Whose traits did something, or 'vibes' when a full meter was spent on a slow-motion catch. */
  traits?: string[];
  /** Caught in foul territory. */
  foul?: true;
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
  /** What was in the cool box, by its id in data/prep.json. Left out in older saves, and where nobody is playing. */
  snack?: string;
  /** Vibes still to come once it is over. */
  after?: number;
  /** The song from a turn at the karaoke afterwards that went down well. */
  sang?: string;
  /** How the person's team is feeling, from data/vibes.json. */
  vibes: number;
  /** Traits already at work for whoever is batting. */
  fired: string[];
  /** Traits that did something between batters, and how many at bats had been played by then. */
  asides: { who: string; at: number }[];
  /** The innings in which someone's alter ego may turn up. */
  alterEgo: number | null;
  /** Events so far, before the match and during it. */
  events: Happening[];
  /** The event still to come, if there is one. */
  due: { id: string; from: number; seed: number } | null;
  /** A call by the umpire still to come. Left out in older saves and in simulated matches. */
  umpire?: UmpireDue | null;
  /** Where the person's last few pitches were aimed, so batters get used to a favourite spot. Left out until they pitch, and in older saves. */
  aimedAt?: number[];
  /** Changes to skills from events and choices, each for certain innings. */
  boosts: Boost[];
  /** What the other side will make of how we played, above or below the usual. */
  fairPlay: number;
  /** Innings fewer than the rules say, if both captains agreed. */
  fewer: number;
  /** How our fielders stand, from the alignments in data/match.json. */
  field: string;
  /** What we came as, or null for the usual kit. */
  costume: string | null;
  /** How the MVP is chosen. Matches from before this was here keep the way they were judged by, and so the MVP they had. */
  judging?: 'byPosition';
  rng: number;
}

export class Match {
  rng: Rng;
  constructor(readonly state: MatchState) {
    this.rng = createRng(state.rng);
  }

  static create(first: TeamSheet, second: TeamSheet, seed: number, options: { user?: 0 | 1; stage?: Stage; difficulty?: string; venue?: string; ground?: string; vibes?: number; before?: Happening[]; ready?: Ready; tip?: Tip | null; field?: string; events?: boolean; /** Events that have happened lately. */ seen?: string[] } = {}) {
    const stage = options.stage ?? 'league';
    const match = new Match({
      stage,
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
      vibes: options.vibes ?? vibesData.start,
      fired: [],
      asides: [],
      // A generator of its own, so it never changes anything else about the match
      alterEgo: 1 + Math.floor(createRng(seed ^ 0x5eed).next() * rules.match.innings[stage]),
      events: [],
      due: null,
      boosts: [],
      fairPlay: 0,
      fewer: 0,
      field: options.field ?? 'standard',
      costume: options.ready?.costume ?? null,
      judging: 'byPosition',
      rng: seed,
    });
    if (options.user !== undefined) {
      // A one-off match has crisps, whichever the shop had
      const snack = options.ready ? options.ready.shop !== undefined && varietyFor(options.ready.snacks, options.ready.shop) : varietyFor('crisps', seed);
      if (snack) match.state.snack = snack.id;
      const before = options.before ?? [];
      for (const h of before) match.apply(h, seed);
      for (const e of options.ready ? effectsOf(options.ready) : []) match.applyEffects(e, seed);
      if (options.tip) match.state.boosts.push({ side: options.user, who: options.tip.who, skill: options.tip.skill, by: pub.tip.by, from: 1, to: 99 });
      if (options.events !== false) match.state.umpire = umpireFor(seed);
      if (options.events !== false) match.state.due = duringMatch(seed, before.some((h) => outcomeOf(h).effects.wet), options.seen);
    }
    match.betweenHalves();
    return match;
  }

  /** A copy that is safe to store. */
  snapshot(): MatchState {
    return structuredClone({ ...this.state, rng: this.rng.state() });
  }

  get innings() {
    return rules.match.innings[this.state.stage] - this.state.fewer;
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
  /** Whoever is first up in the next half. */
  get leadsOff(): Player {
    const other = this.state.half === 0 ? 1 : 0;
    const { batting, players } = this.state.teams[other];
    return players[batting[this.state.next[other]]];
  }
  /** Whoever bats after this one. */
  get onDeck(): Player {
    const { batting, players } = this.batting;
    return players[batting[(this.state.next[this.state.half] + 1) % batting.length]];
  }
  /** Whoever bats soon and is not already on base. */
  waiting(n: number): Player[] {
    const { batting, players } = this.batting;
    const from = this.state.next[this.state.half];
    return batting.map((_, i) => batting[(from + 1 + i) % batting.length]).filter((id, i) => i < batting.length - 1 && !this.state.bases.includes(id)).slice(0, n).map((id) => players[id]);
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
  /** Which team is the person's, or null if neither is. */
  get ours(): 0 | 1 | null {
    return this.state.user;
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

  // Traits

  /** Traits that work once a match and have been used. */
  private get used() {
    return [...this.state.log.flatMap((e) => e.traits ?? []), ...this.state.asides.map((a) => a.who)];
  }
  private hasAlterEgo(id: string) {
    return this.state.alterEgo === this.state.inning && traitOf(id)?.trigger === 'randomInnings';
  }
  private boostsFor(side: 0 | 1) {
    const { inning, boosts } = this.state;
    return boosts.filter((b) => (b.side === null || b.side === side) && b.from <= inning && inning <= b.to);
  }
  /** Everyone as good as they are right now. */
  private today(player: Player): Player {
    const side = this.state.teams[0].players[player.id] ? 0 : 1;
    const boosts = this.boostsFor(side).filter((b) => b.skill !== 'depth' && (!b.who || b.who === player.id));
    const by = this.hasAlterEgo(player.id) ? has(player.id, 'allSkillsBonus') : 0;
    if (!by && !boosts.length) return player;
    const change = (skill: string) => boosts.reduce((sum, b) => sum + (b.skill === skill || b.skill === 'all' ? b.by : 0), by);
    return { ...player, skills: Object.fromEntries(Object.entries(player.skills).map(([k, v]) => [k, Math.min(10, Math.max(1, v + change(k)))])) as unknown as Skills };
  }
  /** Whether someone is seeing it well, or due one: 1, 0 or -1. Only counts this match, and starts again after a team talk. */
  form(id: string): number {
    const { streak } = matchTuning.form;
    const from = Math.max(0, ...this.state.asides.filter((a) => has(a.who, 'resetFormAndBoostVibes')).map((a) => a.at));
    const last = this.state.log.slice(from).filter((e) => e.batter === id).slice(-streak);
    if (last.length < streak) return 0;
    const good = last.map((e) => HITS.includes(e.result) || e.result === 'walk');
    return good.every(Boolean) ? 1 : good.some(Boolean) ? 0 : -1;
  }
  /** The batter's skills for this at bat, and whose traits made a difference. */
  private boosted(): { skills: Skills; fired: string[] } {
    const { batter, state } = this;
    const { id } = batter;
    const skills = { ...this.today(batter).skills };
    const fired: string[] = [];
    const add = (skill: keyof Skills, by: number, who?: string) => {
      if (!by) return;
      skills[skill] = Math.min(10, Math.max(1, skills[skill] + by));
      if (who) fired.push(who);
    };
    const form = this.form(id);
    if (form < 0 && has(id, 'ignoreFormPenalty')) fired.push(id);
    else add('contact', form * matchTuning.form.contact);
    const trait = traitOf(id);
    if (has(id, 'infieldDepthBonus')) fired.push(id);
    if (trait?.trigger === 'runnersOn' && state.bases.some(Boolean)) add('power', has(id, 'powerBonus'), id);
    if (trait?.trigger === 'teamMateOut') add('power', has(id, 'powerBonus') * state.outs, id);
    const before = state.log.at(-1);
    if (before && before.half === state.half && before.inning === state.inning && HITS.includes(before.result)) {
      add('contact', has(before.batter, 'nextBatterContactBonus'), before.batter);
      add('power', has(before.batter, 'nextBatterPowerBonus'), before.batter);
    }
    return { skills, fired };
  }
  /** Where the fielders stand for this batter. */
  get positions(): Alignment {
    const usual = alignment(this.state.user !== null && this.state.user !== this.state.half ? this.state.field : undefined);
    const deeper = this.boostsFor(this.state.half === 0 ? 1 : 0).reduce((sum, b) => sum + (b.skill === 'depth' ? b.by : 0), 0);
    if (!deeper && !has(this.batter.id, 'infieldDepthBonus')) return usual;
    const back = has(this.batter.id, 'infieldDepthBonus') * traitTuning.infieldDepth;
    return Object.fromEntries(
      Object.entries(usual).map(([pos, [x, y]]) => {
        const away = 1 + (INFIELD.includes(pos as Position) ? back : OUTFIELD.includes(pos as Position) ? deeper : 0) / Math.hypot(x, y);
        return [pos, [x * away, y * away]];
      }),
    ) as Alignment;
  }
  /** Between half innings, someone may have something to say. Returns whose traits did something. */
  private betweenHalves() {
    const s = this.state;
    const note = (who: string) => s.asides.push({ who, at: s.log.length });
    for (const team of s.teams) for (const id of team.batting) if (this.hasAlterEgo(id) && s.half === 0) note(id);
    if (this.ours === null) return;
    const team = s.teams[this.ours];
    for (const id of team.batting) if (has(id, 'vibesBoost') && s.inning > 1 && !this.used.includes(id)) {
      note(id);
      s.vibes = changeVibes(s.vibes, has(id, 'vibesBoost'));
    }
    const talker = team.batting.find((id) => has(id, 'resetFormAndBoostVibes'));
    const behind = this.score[1 - this.ours] - this.score[this.ours] >= traitTuning.teamTalkBehind;
    if (talker && behind && s.half === this.ours && !this.used.includes(talker)) {
      note(talker);
      s.vibes = changeVibes(s.vibes, has(talker, 'resetFormAndBoostVibes'));
    }
  }
  /** Whose traits did something since the last at bat, to be shown once. */
  get newAsides() {
    return this.state.asides.filter((a) => a.at === this.state.log.length).map((a) => a.who);
  }

  // Events

  private apply(h: Happening, seed: number) {
    this.state.events.push(h);
    this.applyEffects(outcomeOf(h).effects, seed);
  }
  private applyEffects(e: Effects, seed: number) {
    const s = this.state;
    const us = s.user!;
    if (e.vibes) s.vibes = changeVibes(s.vibes, e.vibes);
    s.fairPlay += e.fairPlay ?? 0;
    s.fewer += e.fewer ?? 0;
    if (e.after) s.after = (s.after ?? 0) + e.after;
    for (const b of e.boosts ?? []) s.boosts.push(boost(b, us, s.inning, this.innings));
    if (e.count) s.count = { ...e.count };
    if (e.driest) s.ground = PARKS.find((p) => p.id === s.venue)!.groundStages!.at(-1)!.id;
    if (e.late) arriveLate(s.teams[us], e.late, seed, this.innings);
  }
  /** Something that is happening now and wants an answer before anyone bats. */
  get event(): GameEvent | null {
    const { due, log, count, phase, bases, half, user, outs } = this.state;
    if (!due || phase !== 'atBat' || log.length < due.from || count.balls || count.strikes) return null;
    const event = eventBy(due.id);
    const last = log.at(-1);
    const now = {
      weBat: half === user,
      theyBat: half !== user,
      runnerOn: half === user && bases.some(Boolean),
      newInnings: half === 0 && !outs && last?.inning !== this.state.inning,
      ourHomeRun: last?.half === user && last?.result === 'homeRun' && half === user,
    };
    return !event.when || now[event.when] ? event : null;
  }
  /** Answers it. Returns what came of that. */
  choose(choice: string) {
    const { event, state } = this;
    if (!event) throw new Error('Nothing is happening');
    const h = decide(event, choice, state.due!.seed, state.inning, state.log.length);
    state.due = null;
    this.apply(h, 0);
    return outcomeOf(h);
  }
  /** A call the umpire has just made, right or wrong. Never late in a match, so it never settles one. */
  get umpireCall(): UmpireCall | null {
    const { umpire, phase, log, count, inning, half, user, next, outs, bases } = this.state;
    if (!umpire || phase !== 'atBat' || log.length < umpire.from || inning >= this.innings || count.balls || count.strikes) return null;
    const last = log.at(-1);
    const fresh = !outs && !bases.some(Boolean) && (last?.inning !== inning || last.half !== half);
    return pickCall(umpire, { weBat: half === user, theyBat: half !== user, leadOff: half === user && fresh && inning > 1 && next[half] > 1, runnerOnFirst: !!bases[0] && !bases[1] && outs < rules.match.outsPerHalfInning - 1 });
  }
  /** Whoever takes the catch, if the call is about one. */
  get umpireSaw(): Player {
    return this.fielders['1B'];
  }
  /** Plays on, or appeals for a reason. A call that is wrong stands unless it is put right. Returns what became of an appeal. */
  answerUmpire(reason: string | null): Appeal | null {
    const call = this.umpireCall;
    if (!call) throw new Error('There is no call to answer');
    const s = this.state;
    s.umpire = null;
    const right = call.mistake && reason === call.reasons[0];
    const stands = call.mistake && !right;
    const ruling = stands ? call.wrong : call.right;
    if (reason !== null) s.vibes = changeVibes(s.vibes, right ? 'goodAppeal' : 'wrongAppeal');
    if (call.when === 'leadOff') s.next[s.half] = stands ? 0 : s.next[s.half];
    else if (ruling === 'out' || ruling === 'outAndOn') {
      const [first, , third] = s.bases;
      const out = { player: this.batter.id, base: 0, how: 'caught' as const };
      this.finish({ result: 'caught', runs: [], outs: [out], fielder: this.umpireSaw.id, ...(call.happened === 'caught foul' && { foul: true as const }) }, ruling === 'out' ? s.bases : [null, first, third], 1);
    } else s.count = countAfter(ruling);
    if (reason === null) return null;
    return right ? 'right' : call.mistake ? 'wrongReason' : 'noMistake';
  }
  /** How the other side found us, from 1 to 5. Letting them off a long innings counts too. */
  get fairPlay() {
    const { min, max } = rules.afterMatch.fairPlayScore;
    return Math.min(max, Math.max(min, eventTuning.fairPlay.usual + this.state.fairPlay + (this.state.endedEarly.length ? 1 : 0)));
  }

  /** The at bat going on now, so its traits can go in the log. */
  private atBat: AtBat | null = null;
  startAtBat(): AtBat {
    const timing = (this.userIsBatting ? difficulty(this.state.difficulty).timing : 1) * (this.underPressure ? matchTuning.pressure.timing : 1);
    const { skills, fired } = this.boosted();
    this.atBat = new AtBat(skills, this.today(this.pitcher).skills.pitching, this.rng, { ...this.state.count }, timing, {
      who: this.batter.id,
      used: this.used,
      fired: [...new Set([...fired, ...this.state.fired])],
      ...(this.state.user !== null && !this.userIsBatting && { aimedAt: (this.state.aimedAt ??= []) }),
      exitSpeed: this.userIsBatting ? difficulty(this.state.difficulty).exitSpeed : 1,
    });
    return this.atBat;
  }
  /** Remembers the at bat so far, so it can be picked up after a save. */
  keepAtBat() {
    if (!this.atBat) return;
    this.state.count = this.atBat.count;
    this.state.fired = [...this.atBat.fired.list];
  }
  startPlay(ball: BattedBall, control?: 'running' | 'fielding', foul = false): LivePlay {
    // Including anything used up earlier in this at bat, on a foul that was dropped.
    const already = this.atBat?.fired.list ?? [];
    return new LivePlay({
      foul,
      ground: groundAt(this.state.venue, this.state.ground),
      ball,
      control,
      batter: this.today(this.batter),
      on: this.state.bases.map((id) => (id ? this.today(this.batting.players[id]) : null)),
      outs: this.state.outs,
      fielders: Object.fromEntries(POSITIONS.map((pos) => [pos, this.today(this.fielders[pos])])) as Fielders,
      rng: this.rng,
      positions: this.positions,
      used: [...this.used, ...already],
      slowCatch: this.ours !== null && this.ours !== this.state.half && isFull(this.state.vibes) && !already.includes(VIBES),
      voice: this.batting.batting.find((id) => has(id, 'clearerRiskCue')),
    });
  }

  /** A foul that somebody can get under. If it is caught the batter is out, and if not it is only a strike. Null if nobody can. */
  foulChance(ball: BattedBall, control?: 'fielding'): LivePlay | null {
    const play = this.startPlay(ball, control, true);
    return play.catchable ? play : null;
  }
  /** A foul was dropped, or fell. Anything somebody tried once a match has still been used. */
  foulFell(play: LivePlay) {
    for (const id of play.fired.list) this.atBat?.fired.add(id);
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
  finishPlay(play: PlaySummary, rating?: Rating) {
    const { batter, runs, outs, bases, fielder, carry, traits, foul } = play;
    return this.finish({ result: batter, runs, outs, fielder, feet: Math.round(carry), traits, ...(foul && { foul }), ...(rating && { rating }) }, bases, outs.length);
  }

  private finish(entry: Omit<LogEntry, 'inning' | 'half' | 'batter' | 'pitcher'>, bases: (string | null)[], outs = 0): LogEntry {
    const s = this.state;
    const full: LogEntry = { inning: s.inning, half: s.half, batter: this.batter.id, pitcher: this.pitcher.id, ...entry };
    const traits = [...new Set([...(this.atBat?.fired.list ?? []), ...(entry.traits ?? [])])];
    if (traits.length) full.traits = traits;
    else delete full.traits;
    this.atBat = null;
    s.fired = [];
    s.log.push(full);
    if (this.ours !== null) {
      if (traits.includes(VIBES)) s.vibes = vibesData.start;
      s.vibes = vibesFrom(s.vibes, full, this.ours === s.half);
    }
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

  /** Some teams stop batting when they are well ahead. Only the person can choose to, and only between batters. */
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
    this.betweenHalves();
  }

  /** Whoever on our side can take back the last play, if they have not yet. */
  get rewinder(): string | null {
    const { ours, state } = this;
    return (ours !== null && state.teams[ours].batting.find((id) => has(id, 'rewindPlay') && !this.used.includes(id))) || null;
  }
  /** Goes back to how things were, for another go. It will not play out the same way twice. */
  rewind(to: MatchState) {
    const who = this.rewinder;
    if (!who) throw new Error('Nobody here can do that');
    // The umpire is only ever asked about one call a match.
    Object.assign(this.state, structuredClone(to), { umpire: this.state.umpire });
    this.rng = createRng(to.rng ^ 0x2e317);
    this.atBat = null;
    this.state.asides.push({ who, at: this.state.log.length });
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
    // A slow-motion catch is too good to leave to the computer.
    return (this.state.keyMomentsUsed < k.perHalfInning || play.slow) && play.catchable && play.path.hang >= k.chanceHang;
  }

  /** Plays one at bat with no one watching. */
  simulateAtBat(): LogEntry {
    if (this.event) this.choose(usualChoice(this.event).id);
    const atBat = this.startAtBat();
    let outcome: ReturnType<typeof playOut>;
    do {
      outcome = playOut(atBat, (ball) => this.foulChance(ball));
      const { foul } = outcome;
      if (!foul) continue;
      const play = foul.finish();
      if (foul.caught) return this.finishPlay(play);
      this.foulFell(foul);
    } while (!outcome.result);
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
