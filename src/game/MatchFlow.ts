import type { AtBat } from '../sim/atBat';
import { appeals, type UmpireCall } from '../sim/appeals';
import { matchTuning } from '../sim/config';
import { playOut } from '../sim/computer';
import { usualChoice, type GameEvent } from '../sim/events';
import type { LogEntry, Match, MatchState } from '../sim/match';
import { snackBy, varietyFor } from '../sim/prep';
import { substitute } from '../sim/team';
import type { LivePlay } from '../sim/play';
import { reasonFor, RULE_FOR, type Reason } from '../sim/rulebook';
import { isFull } from '../sim/vibes';
import { countMatch } from '../state/level';
import { read, write, type MatchSave } from '../state/save';
import { change, settings } from '../state/settings';
import { appealScreen } from '../ui/appealScreen';
import type { AtBatView } from '../ui/FieldScene';
import { comeFrom } from '../ui/pubTonight';
import { prepareTavern } from '../ui/tavern';
import { sound } from '../ui/Sound';
import { breakScreen, endInningsScreen, eventScreen, lineupScreen } from '../ui/screens';
import { caughtText, resultText, text, tickerText, type Role } from '../ui/words';
import { put } from '../ui/seasonWords';
import type { App } from './App';

const flow = matchTuning.flow;

/** Runs a match from wherever it has got to. Saved after every pitch and every at bat. */
export class MatchFlow {
  /** The computer plays for the person too. Used for testing. */
  auto = false;
  /** The captain wants to stop batting once this batter is done. */
  private asked = false;
  /** What the last pitch was called, and which rules have been pointed out this match. */
  private lastCall: string | null = null;
  private readonly told = new Set<Reason>();
  /** How things stood before this batter, and before the one before. */
  private now: MatchState | null = null;
  private last: MatchState | null = null;

  constructor(
    private readonly app: App,
    readonly match: Match,
    private readonly save: MatchSave,
    /** finished is called as soon as the last ball is dead, and after once everyone is ready to go to the pub. solo is the one person being played, in a career. Everyone else looks after themselves. short is for a few batters and no more, all played by hand: what it is about, whether it is settled, and what is still wanted. */
    private readonly leave: { home(): void; finished?(match: Match): void; after(match: Match): void; solo?: string; short?: { about: [string, string]; over(match: Match): boolean; goal(match: Match): string } },
  ) {}

  start() {
    this.app.close();
    this.app.scene.stop();
    this.wasFull = isFull(this.match.state.vibes);
    this.app.scene.costume = this.match.state.costume;
    this.app.scene.snack = snackBy(this.match.state.snack);
    this.app.scene.them = this.match.state.teams[1 - this.match.state.user!].id;
    this.app.hud.onEndInnings = () => this.askToEnd();
    this.app.hud.onRewind = () => this.rewind();
    this.app.hud.onFielding = () => {
      change({ everyBatter: !settings().everyBatter });
      this.offerFielding();
    };
    this.app.playing({ label: 'Save and quit', run: this.leave.home });
    if (!this.leave.short) return this.next();
    // Straight into the middle of something, so it gets a moment to be read
    this.app.hud.showMatch(this.match);
    this.app.scene.rest(this.match.userIsBatting ? 'us' : 'them', this.match.fielders, this.match.batter);
    this.app.say(...this.leave.short.about);
    this.app.scene.after(flow.shortIntro, () => this.next());
  }

  private next(): void {
    const { match, app } = this;
    this.store();
    app.hud.showMatch(match);
    const { solo } = this.leave;
    if (this.leave.short?.over(match)) return this.leave.after(match);
    app.hud.showEndInnings(match.canEndInnings && !solo && !this.leave.short ? 'offer' : null);
    this.offerFielding();
    app.scene.progress = Math.min(1, (match.state.inning - 1 + match.state.half / 2) / (match.innings - 0.5));
    // Three outs came first, so there is nothing left to end.
    if (!match.canEndInnings) this.asked = false;
    if (match.state.phase === 'over') return this.finish();
    if (solo && !match.state.teams[match.state.user!].batting.includes(solo)) return this.skipAhead(solo);
    if (match.state.phase === 'break') return this.takeBreak();
    const { event } = match;
    if (event) return this.happen(event);
    const call = this.auto || !settings().appeals || (read<number>('seen.matches') ?? 0) < appeals.afterMatches ? null : match.umpireCall;
    if (call) return this.umpireCalls(call);
    if (match.state.inning > match.innings) this.why('extra');
    this.now = match.snapshot();
    this.offerRewind();
    const form = match.userIsBatting ? match.form(match.batter.id) : 0;
    const also = match.underPressure ? text.pressure : form > 0 ? text.form.good : form < 0 ? text.form.bad : '';
    app.hud.showNow(this.leave.short ? `${match.batter.name} to bat. ${this.leave.short.goal(match)}` : `${match.batter.name} to bat${also && `. ${also}`}`);
    for (const id of match.newAsides) app.hud.showTrait(id);
    if (match.hasCrowd) sound.play('murmur', match.underPressure ? 1.6 : 1);
    if (match.userIsBatting && solo && match.batter.id !== solo) return this.watchOurs();
    if (match.userIsBatting) {
      app.clearTicker();
      if (this.asked) return this.confirmEnd();
      return this.playAtBat('bat');
    }
    if (settings().everyBatter || this.leave.short || match.isKeyMoment()) return this.takeTheField();
    this.watch();
  }
  /** Can be changed at any time in the field. It counts from the next batter. */
  private offerFielding() {
    const { match, app } = this;
    app.hud.showFielding(this.leave.short || match.state.phase !== 'atBat' || match.userIsBatting ? null : settings().everyBatter ? 'every' : 'key');
  }
  /** Nothing to do from the bench, so go straight to coming on. */
  private skipAhead(solo: string) {
    const { match, app } = this;
    const team = match.state.teams[match.state.user!];
    while (match.state.phase !== 'over' && !team.batting.includes(solo)) {
      if (match.state.phase !== 'break') {
        match.simulateAtBat();
        continue;
      }
      for (const side of [0, 1] as const) match.makePlannedSubstitutions(side);
      // Plans change, but everyone gets a game.
      const { half, inning } = match.state;
      if (!team.batting.includes(solo) && team.bench.includes(solo) && half === 1 && inning >= match.innings - 1) substitute(team, solo, team.batting.filter((id) => id !== team.fielding.P).at(-1)!);
      match.startNextHalf();
    }
    this.last = this.now = null;
    this.wasFull = isFull(match.state.vibes);
    if (match.state.phase === 'over') return this.next();
    this.store();
    app.hud.showMatch(match);
    app.scene.rest(match.userIsBatting ? 'us' : 'them', match.fielders, match.batter);
    app.hud.showNow('');
    app.say(text.career.on, put(text.career.score, { n: `${match.state.inning}` }));
    app.scene.after(flow.comingOn, () => this.next());
  }
  /** Team mates bat for themselves, in quick commentary. */
  private watchOurs() {
    const { match, app } = this;
    app.scene.rest('us', match.fielders);
    app.say('');
    this.lastCall = null;
    this.commentary(match.simulateAtBat());
  }
  private offerRewind() {
    this.app.hud.showRewind(!this.leave.short && !!this.last && !!this.match.rewinder);
  }
  /** Takes back the last play that finished, even in the middle of the next one. */
  private rewind() {
    if (!this.last || !this.match.rewinder || this.app.scene.paused) return;
    this.match.rewind(this.last);
    this.last = this.now = null;
    this.wasFull = isFull(this.match.state.vibes);
    this.app.scene.stop();
    this.app.say('');
    this.app.clearTicker();
    sound.play('miss');
    this.next();
  }
  /** Something stops play, and wants an answer. */
  private happen(event: GameEvent): void {
    const { match, app } = this;
    if (this.auto) {
      match.choose(usualChoice(event).id);
      return this.next();
    }
    write('seen.events', [event.id, ...(read<string[]>('seen.events') ?? []).filter((id) => id !== event.id)].slice(0, flow.rememberEvents));
    app.scene.rest(match.userIsBatting ? 'us' : 'them', match.fielders, match.batter);
    app.clearTicker();
    app.say('');
    app.hud.showNow('');
    app.hud.showEndInnings(null);
    app.hud.showFielding(null);
    app.open(
      eventScreen({
        event,
        choices: event.choices,
        words: { batter: match.batter.name, opponent: match.state.teams[1 - match.state.user!].name, snack: (snackBy(match.state.snack) ?? varietyFor('crisps', 0)!).last },
        onChoose: (id) => {
          const outcome = match.choose(id);
          this.store();
          app.hud.showMatch(match);
          return outcome;
        },
        onDone: () => {
          app.close();
          this.next();
        },
      }),
    );
  }
  /** The umpire has called one that is worth a thought. If a mistake is missed, a link afterwards says which rule it was. */
  private umpireCalls(call: UmpireCall): void {
    const { match, app } = this;
    const { players, batting } = match.batting;
    const last = match.state.log.filter((e) => e.half === match.state.half).at(-1)?.batter ?? batting[0];
    app.scene.rest(match.userIsBatting ? 'us' : 'them', match.fielders, match.batter);
    app.clearTicker();
    app.say('');
    app.hud.showNow('');
    app.hud.showEndInnings(null);
    app.hud.showFielding(null);
    const screen: HTMLElement = appealScreen({
      call,
      seed: match.state.umpire!.seed,
      words: { batter: match.batter.name, fielder: match.umpireSaw.name, runner: match.state.bases[0] ? players[match.state.bases[0]].name : '', last: players[last].name, first: players[batting[0]].name },
      onAnswer: (reason) => {
        const result = match.answerUmpire(reason);
        this.store();
        app.hud.showMatch(match);
        return result;
      },
      onRule: () => app.rules(() => app.open(screen), call.rule),
      onDone: (appealed) => {
        app.close();
        if (!appealed && call.mistake) app.hud.showRule(put(text.appeal.missed, { n: call.rule }), () => app.lookUp(call.rule));
        this.next();
      },
    });
    app.open(screen);
  }
  /** Asks at once if nothing has been thrown to this batter, or else as soon as the batter is done. Never during a pitch. */
  private askToEnd() {
    if (this.match.canEndInnings && this.app.scene.waiting) return this.confirmEnd();
    this.asked = !this.asked;
    this.app.hud.showEndInnings(this.asked ? 'asked' : 'offer');
  }
  private confirmEnd() {
    const { match, app } = this;
    this.asked = false;
    app.scene.stop();
    app.say('');
    app.hud.showNow('');
    app.hud.showEndInnings(null);
    const then = (run?: () => void) => () => {
      app.close();
      run?.();
      this.next();
    };
    app.open(endInningsScreen({ match, onYes: then(() => match.endInnings()), onNo: then() }));
  }
  private store() {
    this.save.store(this.match.snapshot());
  }

  private view(role: Role, atBat = this.match.startAtBat()): AtBatView {
    const { match, app } = this;
    return {
      role,
      auto: this.auto,
      batting: match.userIsBatting ? 'us' : 'them',
      batter: match.batter,
      onDeck: match.onDeck,
      bench: match.userIsBatting ? match.waiting(flow.life.benchAt.length) : [],
      atBat,
      fielders: match.fielders,
      positions: match.positions,
      on: match.state.bases.map((id) => (id ? match.batting.players[id] : null)),
      foulChance: (ball) => match.foulChance(ball, role === 'pitch' && !this.auto ? 'fielding' : undefined),
      foulFell: (play) => match.foulFell(play),
      onCatch: (play) => this.app.say(...caughtText(play, role, match.state.log.length, { fielder: match.fielders[play.chaser].name })),
      startPlay: (ball) => match.startPlay(ball, this.auto ? undefined : role === 'bat' ? 'running' : 'fielding'),
      onPitch: (o, why) => {
        this.lastCall = o.call;
        app.hud.showCount(o.count);
        if (o.result) return;
        const [big, small] = text.calls[role][o.call as keyof typeof text.calls.bat];
        app.say(big, why || small);
        match.keepAtBat();
        this.store();
      },
      onEnd: (end) => {
        const entry = end.result === 'play' ? match.finishPlay(end.play.summary(), end.rating) : end.result === 'walk' ? match.finishWalk() : match.finishStrikeout();
        this.show(entry, role);
      },
    };
  }
  private namesIn(entry: LogEntry) {
    const { players } = this.match.state.teams[1 - entry.half];
    return { fielder: entry.fielder && players[entry.fielder]?.name, pitcher: players[entry.pitcher]?.name };
  }
  private show(entry: LogEntry, role: Role) {
    const on = this.someoneOn;
    this.played();
    // With one go that counts, what has happened has happened
    if (this.leave.short) this.store();
    const [what, more] = resultText(entry, role, on, this.match.state.log.length - 1, this.namesIn(entry));
    // The end of a half is worth marking, whatever ended it.
    const third = this.match.state.phase === 'break' && entry.outs.length > 0;
    this.app.say(what, third ? [more, text.thirdOut].filter(Boolean).join('. ') : more);
    this.why(reasonFor(entry, this.lastCall, on));
    this.app.hud.showMatch(this.match);
    if (this.wasFull !== isFull(this.match.state.vibes)) this.fullVibes();
    if (entry.result === 'homeRun' && role === 'bat') {
      this.app.scene.celebrate();
      sound.play('beamer');
    } else if (entry.runs.length) sound.play('run');
    else if (third) sound.play('change');
    if (this.match.hasCrowd && (entry.runs.length || entry.outs.length)) sound.play('cheer', role === 'bat' && entry.runs.length ? 1 : 0.6);
    // Something worth enjoying gets longer than another routine out.
    const big = third || entry.runs.length > 0 || entry.outs.length > 1 || this.match.state.phase === 'over';
    this.app.scene.after(flow.afterPlay[big ? 'big' : 'usual'], () => this.next());
  }

  /** Whether anyone was on base when this batter came up. */
  private get someoneOn() {
    return !!this.now?.bases.some(Boolean);
  }
  /** Points to the rule behind what just happened, the first time it comes up in a match. */
  private why(reason: Reason | null) {
    if (!reason || this.told.has(reason) || this.auto) return;
    this.told.add(reason);
    this.app.hud.showRule(text.rules.why[reason], () => this.app.lookUp(RULE_FOR[reason]));
  }
  /** The play is over, so from now on it is the one a rewind would take back. */
  private played() {
    this.last = this.now;
    this.now = null;
    this.offerRewind();
  }
  /** Says so the moment the meter fills. */
  private wasFull = false;
  private fullVibes() {
    this.wasFull = !this.wasFull;
    if (this.wasFull) this.app.hud.showNotice(text.vibes.full);
  }
  private playAtBat(role: Role) {
    this.app.scene.playAtBat(this.view(role));
  }

  // The opposition batting

  private announce([big, small]: string[], then: () => void) {
    this.app.scene.rest('them', this.match.fielders, this.match.batter);
    this.app.say(big, small);
    this.app.scene.after(flow.keyMomentIntro, then);
  }
  private takeTheField() {
    const s = this.match.state;
    // Fielding everyone, only the moments that matter are worth stopping to announce.
    const key = !this.leave.short && this.match.isKeyMoment();
    const on = s.bases.filter(Boolean).length;
    const why = on === 3 ? 'loaded' : s.outs === 2 && on > 0 ? 'twoOut' : on === 0 && s.outs === 0 && s.inning < this.match.innings ? 'first' : 'tight';
    this.app.clearTicker();
    const go = () => {
      if (!key) {
        this.app.say('');
        return this.playAtBat('pitch');
      }
      s.keyMomentsUsed++;
      this.announce(text.keyMoment[why], () => this.playAtBat('pitch'));
    };
    // Anyone who learnt to field before pitches could be aimed is told once. Anyone new is taught it as they go.
    if (read<boolean>('seen.fielding')) this.app.explainOnce('aiming', go);
    else go();
  }
  /** Quick commentary, unless the ball goes up and there is a catch to be had. */
  private watch(atBat = this.match.startAtBat()): void {
    const { match, app } = this;
    app.scene.rest('them', match.fielders);
    app.say('');
    const outcome = playOut(atBat, (ball) => match.foulChance(ball, this.auto ? undefined : 'fielding'));
    const { foul } = outcome;
    // Dropped, it is only a strike. They may have more to come.
    const fell = (): void => {
      match.foulFell(foul!);
      if (!outcome.result) return this.watch(atBat);
      this.lastCall = outcome.call;
      this.commentary(match.finishStrikeout());
    };
    if (foul && match.isChance(foul)) return this.getUnder(foul, atBat, fell);
    if (foul) {
      const live = this.auto ? foul : match.foulChance(outcome.ball!)!;
      const play = live.finish();
      return live.caught ? this.commentary(match.finishPlay(play)) : fell();
    }
    if (outcome.result === 'inPlay') {
      const live: LivePlay = match.startPlay(outcome.ball!, this.auto ? undefined : 'fielding');
      if (match.isChance(live)) return this.getUnder(live, atBat);
    }
    this.lastCall = outcome.call;
    const entry =
      outcome.result === 'walk' ? match.finishWalk() : outcome.result === 'strikeout' ? match.finishStrikeout() : match.finishPlay(match.startPlay(outcome.ball!).finish());
    this.commentary(entry);
  }
  /** Hands over a high ball that is already in the air. */
  private getUnder(live: LivePlay, atBat: AtBat, fell?: () => void) {
    const { match, app } = this;
    app.clearTicker();
    match.state.keyMomentsUsed++;
    this.announce(live.foul ? text.keyMoment.foul : text.keyMoment.chance, () =>
      app.scene.playBall(this.view('pitch', atBat), live, () => {
        app.hud.showCount(atBat.count);
        app.say(text.calls.pitch.foul[0], text.calls.foulDropped);
        app.scene.after(flow.afterPitch, fell!);
      }));
  }
  private commentary(entry: LogEntry) {
    const { match, app } = this;
    const on = this.someoneOn;
    this.played();
    app.tick(tickerText(match, entry));
    this.why(reasonFor(entry, this.lastCall, on));
    app.hud.showMatch(match);
    if (this.wasFull !== isFull(match.state.vibes)) this.fullVibes();
    for (const id of entry.traits ?? []) app.hud.showTrait(id);
    app.scene.after(flow.tickerTime, () => this.next());
  }

  // Between innings and at the end

  private takeBreak() {
    const { match, app } = this;
    const user = match.state.user!;
    const changes = match.makePlannedSubstitutions(user);
    this.store();
    app.clearTicker();
    app.say('');
    app.hud.showNow('');
    app.scene.rest(match.userIsBatting ? 'us' : 'them', match.fielders);
    app.scene.expect(match.userIsBatting ? 'them' : 'us', match.leadsOff);
    const carryOn = () => {
      app.close();
      match.startNextHalf();
      this.next();
    };
    const show = () =>
      app.open(
        breakScreen({
          match,
          changes,
          onDone: carryOn,
          every: settings().everyBatter,
          onEvery: (everyBatter) => change({ everyBatter }),
          onField: (id) => {
            match.state.field = id;
            write('field', id);
            this.store();
          },
          onLineup: this.leave.solo ? null : () =>
            app.open(
              lineupScreen({
                team: match.state.teams[user],
                during: true,
                onDone: () => {
                  this.store();
                  changes.length = 0;
                  show();
                },
              }),
            ),
        }),
      );
    show();
    if (this.auto) carryOn();
  }
  private finish() {
    countMatch(this.match);
    this.leave.finished?.(this.match);
    this.save.clear();
    // Painted while the last play is still being enjoyed
    comeFrom(this.match.state.venue, this.match.state);
    prepareTavern();
    if (this.auto) return this.afterwards();
    const { match, app } = this;
    const user = match.state.user!;
    const { winner } = match;
    const [us, them] = [match.state.teams[user], match.state.teams[1 - user]];
    // Won with the last swing of the game
    const walkOff = winner === user && match.state.log.at(-1)?.half === user && user === 1 && match.state.log.at(-1)!.runs.length > 0;
    const [big, small] = text.end[winner === null ? 'drew' : winner !== user ? 'lost' : walkOff ? 'walkOff' : 'won'];
    app.clearTicker();
    app.hud.showNow('');
    app.scene.gather(winner === null ? null : winner === user ? 'us' : 'them', us.batting, them.batting);
    app.say(big, put(small, { us: us.name, them: them.name, a: `${match.score[user]}`, b: `${match.score[1 - user]}` }));
    if (winner !== null) sound.play(winner === user ? 'win' : 'lose');
    if (winner === user) {
      app.scene.celebrate();
      if (match.hasCrowd) sound.play('cheer');
    }
    app.scene.after(flow.moments.end, () => this.afterwards());
  }
  private afterwards() {
    comeFrom(this.match.state.venue, this.match.state);
    this.app.playing(null);
    this.leave.after(this.match);
  }
}
