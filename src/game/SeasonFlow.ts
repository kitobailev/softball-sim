import { Match } from '../sim/match';
import { choicesFor } from '../sim/events';
import { askOnceMore, chooseBefore, claimWin, eveningOf, finishChicken, finishKaraoke, finishQuiz, passOn, quizTonight, tipsTonight, createMatch, createRivalMatch, eventBefore, groundFor, isDone, isOver, keepVibes, newSeason, nextWeek, ourFinish, ourFixture, pastOf, readyFor, record, scoreFor, simulateFixture, toPlay, fixtures, venueFor, weekOf, type Fixture, type SeasonState } from '../sim/season';
import type { Past } from '../sim/draw';
import { change, isCalm, settings } from '../state/settings';
import { careerMatchSave, read, remove, seasonMatchSave, write, type MatchSave } from '../state/save';
import { hasKaraoke } from '../sim/edition';
import { SONGS, wentDownWell } from '../sim/karaoke';
import { comeFrom } from '../ui/pubTonight';
import { eventScreen, summaryScreen } from '../ui/screens';
import { aroundScreen, drawScreen, endSeasonScreen, hubScreen, knockoutsScreen, resultsScreen, seasonEndScreen, tablesScreen, teamName, type Extra, type Honour } from '../ui/seasonScreens';
import history from '../../data/history.json';
import { text } from '../ui/words';
import calendar from '../../data/calendar.json';
import { albumScreen } from '../ui/reportScreens';
import type { App } from './App';
import { takeTurn } from './Microphone';
import type { MatchFlow } from './MatchFlow';
import type { ReportDesk, Story } from './ReportDesk';
import { legendBook, ourTeam, squad, us } from '../state/team';
import { createOldFacesMatch, earn, legendsOf, metBy, nextArrival, OLD_FACES, oldFaces } from '../sim/legends';
import { seasonMedals, type MedalList } from '../sim/medals';
import type { MatchState } from '../sim/match';
import { cupPictures, type Ceremony } from '../ui/art/teamPhoto';
import { cupScreen, medalsScreen } from '../ui/medalScreens';
import { legendScreen, oldFacesScreen } from '../ui/legendScreens';
import { matchTuning } from '../sim/config';
import { drillBy, whoIsHere } from '../sim/prep';
import { pub } from '../sim/pub';
import { roundTonight } from '../sim/ruleQuestions';
import { SECTIONS } from '../sim/rulebook';
import { hasRuleBook, sectionsDone } from '../state/rules';
import { arriveScreen, chickenScreen, photoScreen, pubHasFront, pubScreen, quizScreen, roundScreen, skillName, tipScreen } from '../ui/afterScreens';
import { readyScreen, trainScreen } from '../ui/readyScreen';
import { journeyScreen, mapScreen, prepareMap } from '../ui/map';
import { dayOf, put } from '../ui/seasonWords';
import { afterMatch, callsFor, careerSheet, creditCalls, drillGrowth, grow, tipGrowth, type Career, type CareerNews } from '../sim/career';
import type { Skills } from '../sim/config';
import type { TeamSheet } from '../sim/team';
import { callScreen } from '../ui/callScreen';
import { restartScreen, sheetScreen, youScreen } from '../ui/careerScreens';
import { drill } from './Drill';
import { chosenLevel } from '../state/level';
import { chosenField, prepare } from './prepare';

/** A match we have finished this season, kept whole with its reports. */
type AlbumEntry = Story & { fixture: Fixture };
/** The album of a season gone by. */
interface PastAlbum {
  number: number;
  /** Ended before it was over. */
  unfinished: boolean;
  matches: AlbumEntry[];
}
/** How many of those are kept. Each is about 100 KB, and a phone gives the game 5 MB. */
const KEPT = 3;
/** One album, open, and how to save any new report in it. */
type Open = { name: string; matches: AlbumEntry[]; save(): void };
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];

/** Takes the person's team through a season, a week at a time. Saved after everything that changes it. */
export class SeasonFlow {
  private season: SeasonState;
  /** What the last match did for the new starter, until they have seen it. */
  private news: CareerNews | null = null;
  constructor(
    private readonly app: App,
    private readonly desk: ReportDesk,
    /** Set when this is one person's career, not the running of a team. It has a season of its own. */
    private readonly career: Career | null,
    private readonly o: { home(): void; /** Starts a career again with someone new. */ restart(): void; play(match: Match, save: MatchSave, leave: ConstructorParameters<typeof MatchFlow>[3]): void },
  ) {
    const ended = read<{ number: number; past?: Past }>(this.at('season.ended'));
    this.season = read<SeasonState>(this.at('season')) ?? this.begin(ended?.number ?? 1, ended?.past);
  }

  private at = (key: string) => (this.career ? `career.${key}` : key);
  private get slot() {
    return this.career ? careerMatchSave : seasonMatchSave;
  }
  /** Everyone who can play this week. In a career the captain picks them. */
  private team(f?: Fixture): TeamSheet {
    const { career, season: s } = this;
    if (!career) return ourTeam();
    const here = f ? whoIsHere(squad(), readyFor(s, f).away) : squad();
    return careerSheet(career, here, s.seed + s.week);
  }
  private keepCareer() {
    if (this.career) write('career', this.career);
  }
  private begin(number: number, past?: Past) {
    const s = newSeason(seed(), number, us(), past);
    write(this.at('season'), s);
    remove(this.at('season.ended'));
    write(this.at('season.album'), []);
    write(this.at('season.rival'), null);
    write(this.at('season.oldFaces'), null);
    this.slot.clear();
    return s;
  }
  private save() {
    write(this.at('season'), this.season);
  }

  /** Puts this season's album away with the others. */
  private shelve(unfinished: boolean) {
    const matches = this.album();
    if (matches.length) write(this.at('season.albums'), [{ number: this.season.number, unfinished, matches } satisfies PastAlbum, ...this.past()].slice(0, KEPT));
    write(this.at('season.album'), []);
  }
  private past = () => read<PastAlbum[]>(this.at('season.albums')) ?? [];
  /** Gives up on a season, once they are sure. It never happened, as far as medals and honours go. */
  private quit = (back: () => void) => {
    this.app.open(
      endSeasonScreen({
        started: this.season.week > 0 || this.album().length > 0,
        half: !!this.slot.load(),
        who: this.career?.player.name ?? null,
        onNo: back,
        onYes: () => {
          this.shelve(true);
          this.slot.clear();
          // The next one takes its number, and is drawn on the same results as this one was.
          write(this.at('season.ended'), { number: this.season.number, past: pastOf(this.season) });
          remove(this.at('season'));
          this.o.home();
        },
      }),
    );
  };

  /** Goes to wherever the season has got to. */
  show = (): void => {
    const { season: s, app } = this;
    app.playing(null);
    if (isOver(s)) return this.end();
    const ours = ourFixture(s);
    if (ours && isDone(s, ours)) return toPlay(s).length ? void this.playOthers() : this.results();
    const kept = this.slot.load();
    // A match with the old faces can be waiting alongside this week's own.
    const aside = !!kept?.teams.some((t) => t.id === OLD_FACES);
    const saved = ours && !aside && kept;
    const match = saved ? new Match(saved) : null;
    const hub = hubScreen(s, {
        ...this.links,
        fixture: ours,
        extra: saved ? null : this.oldFaces(),
        you: this.career && { label: this.career.player.name, run: this.you },
        album: this.albums().length > 0,
        onQuit: this.career ? null : () => this.quit(this.show),
        saved: match && match.state.teams.map((t, i) => `${t.name} ${match.score[i]}`).join(', '),
        every: settings().everyBatter,
        onEvery: (everyBatter) => change({ everyBatter }),
        onPlay: () => (match ? this.play(ours!, match) : this.prepare(ours!)),
        onSimulate: () => {
          const played = simulateFixture(s, ours!, { us: this.team(ours!), difficulty: chosenLevel().id });
          comeFrom(played.state.venue, played.state);
          this.remember(ours!, played);
          const summary = (): void => app.open(summaryScreen({ match: played, next: { label: 'Carry on', run: () => (this.ceremony(ours!, played.state) ? this.celebrate(ours!, played, [{ label: text.after.home, run: () => this.arrivals(this.show) }]) : this.arrivals(this.show)) }, onReport: () => this.report(ours!, summary) }));
          summary();
        },
        onNext: () => {
          if (toPlay(s).length) return void this.playOthers();
          if (fixtures(s).length) return this.results();
          if (weekOf(s)!.stage === 'draw' && s.pots) return app.open(drawScreen(s, { calm: isCalm(), onBack: this.show, onDone: this.moveOn }));
          this.moveOn();
        },
      });
    this.openHere(hub, !!ours);
  };
  /** Puts this week's park behind a screen. In a week with no match for us, there is none unless asked. */
  private openHere(screen: HTMLElement, park = true) {
    const stage = weekOf(this.season)?.stage ?? '';
    if (park && fixtures(this.season).length) this.app.openAt(venueFor(stage), groundFor(this.season, stage), screen);
    else this.app.open(screen);
  }
  /** How the new starter is doing. */
  private you = (): void => {
    const career = this.career!;
    this.app.open(youScreen(career, null, { label: 'Back', onDone: this.show, onQuit: isOver(this.season) ? null : () => this.quit(this.you), onRestart: () => this.app.open(restartScreen(career, { onNo: this.you, onYes: this.o.restart })) }));
  };
  private day = () => weekOf(this.season)!.day;
  /** The way to the park or the pub on the map, and then whatever is there. */
  private travel(f: Fixture, to: 'park' | 'pub', then: () => void) {
    const el = journeyScreen({ park: venueFor(f.stage), to, day: this.day(), onDone: then });
    if (el) this.app.open(el);
    else then();
  }
  private links = {
    onAlbum: () => this.showAlbum(),
    onMap: () => {
      const f = ourFixture(this.season);
      this.app.open(mapScreen({ day: this.day(), park: f && !isDone(this.season, f) ? venueFor(f.stage) : null, onBack: this.show }));
    },
    onTables: () => this.openHere(tablesScreen(this.season, this.show)),
    onKnockouts: () => this.openHere(knockoutsScreen(this.season, this.show)),
    onHome: () => this.o.home(),
  };
  private moveOn = () => {
    // Anything left half played was not part of the season.
    this.slot.clear();
    nextWeek(this.season);
    if (isOver(this.season)) {
      const finish = ourFinish(this.season);
      if (finish) write(this.at('season.honours'), [...this.honours(), { number: this.season.number, ...finish }]);
      const medals = seasonMedals(this.album().map((x) => x.match));
      if (medals.length) write(this.at('season.medals'), [...this.medals(), { number: this.season.number, medals }]);
      this.save();
      if (medals.length) return this.showMedals('Carry on', this.show);
    }
    this.save();
    this.show();
  };
  private medals = () => read<MedalList[]>(this.at('season.medals')) ?? [];
  private showMedals(label: string, onDone: () => void) {
    this.app.open(medalsScreen(this.medals().at(-1)!, this.honours(), { label, onDone, ruleBook: hasRuleBook() }));
  }
  private honours = () => read<Honour[]>(this.at('season.honours')) ?? [];

  /** Anything that happens before the match, then the line-up. */
  private prepare(f: Fixture) {
    const s = this.season;
    const event = eventBefore(s, f);
    if (!event) return this.getReady(f);
    let claimed = false;
    this.openHere(
      eventScreen({
        event,
        choices: choicesFor(event, f.competition),
        words: { opponent: teamName(f.teams.find((t) => t !== s.us)!) },
        onChoose: (id) => {
          const outcome = chooseBefore(s, f, event, id);
          claimed = !!outcome.effects.walkover;
          if (claimed) claimWin(s, f);
          this.save();
          return outcome;
        },
        onDone: () => (claimed ? this.show() : this.getReady(f)),
      }),
    );
  }
  /** Snacks, tunes and the rest. Everything has an answer already, so it can be skipped with one tap. */
  private getReady(f: Fixture, back = false) {
    const s = this.season;
    const ready = readyFor(s, f);
    if (!back) this.save();
    prepareMap(this.day());
    this.openHere(
      readyScreen({
        knowsRules: hasRuleBook(),
        ready,
        names: Object.fromEntries(Object.values(this.team().players).map((p) => [p.id, p.name])),
        fields: matchTuning.alignments,
        field: chosenField(),
        tip: s.tip && put(text.after.waiting, { name: this.team().players[s.tip.who].name, skill: skillName(s.tip.skill).toLowerCase() }),
        onAsk: () => {
          const who = askOnceMore(s, f);
          this.save();
          return who;
        },
        onField: (id) => write('field', id),
        onChange: () => this.save(),
        onTrain: () => this.openHere(trainScreen({ onDrill: (id) => this.train(f, id), onBack: () => this.getReady(f, true) })),
        onBack: this.show,
        onDone: () => this.travel(f, 'park', () => this.lineUp(f)),
      }),
    );
  }
  private train(f: Fixture, id: string) {
    const ready = readyFor(this.season, f);
    const { career } = this;
    const team = career ? this.team(f) : whoIsHere(ourTeam(), ready.away);
    if (career) team.batting = [career.player.id];
    drill(this.app, team, id, { venue: venueFor(f.stage), ground: groundFor(this.season, f.stage) }, (level) => {
      ready.drill = { id, level };
      if (career) grow(career, drillBy(id).skill as keyof Skills, drillGrowth(level));
      this.keepCareer();
      this.save();
      this.getReady(f, true);
    }, () => {
      this.app.playing(null);
      this.getReady(f, true);
    });
  }
  private lineUp(f: Fixture) {
    const at = { venue: venueFor(f.stage), ground: groundFor(this.season, f.stage) };
    prepare(this.app, {
      opponent: teamName(f.teams.find((t) => t !== this.season.us)!),
      at,
      kind: f.competition,
      sheet: this.career ? { team: this.team(f), show: (onDone) => sheetScreen(this.career!, this.team(f), onDone) } : undefined,
      away: readyFor(this.season, f).away,
      onReady: ({ team, level, batFirst }) => {
        const us = f.teams.indexOf(this.season.us) as 0 | 1;
        this.play(f, createMatch(this.season, f, { us: team, difficulty: level.id, watched: true, solo: !!this.career, field: chosenField(), batFirst: batFirst ? us : us === 0 ? 1 : 0 }));
      },
    });
  }
  private play(f: Fixture, match: Match) {
    this.o.play(match, this.slot, {
      solo: this.career?.player.id,
      home: this.o.home,
      after: (m) => {
        const home = { label: text.after.home, run: () => this.arrivals(this.show) };
        const summary = (): void => this.app.open(summaryScreen({ match: m, next: { label: text.after.toPub, run: () => this.arrivals(() => this.outside(f)) }, onReport: () => this.report(f, summary), onSing: this.singable(f) ? () => this.arrivals(() => this.sing(f)) : undefined, onHome: home }));
        this.celebrate(f, m, [home, { label: text.after.how, run: () => this.travel(f, 'pub', summary) }]);
      },
      finished: (m) => {
        record(this.season, f, scoreFor(f, m));
        keepVibes(this.season, m);
        this.remember(f, m);
      },
    });
  }
  /** What a final means for us, or nothing if it was any other match. */
  private ceremony(f: Fixture, match: MatchState): Ceremony | undefined {
    if (f.stage !== 'final') return undefined;
    const [ours, theirs] = [0, 1].map((i) => match.line[i ? 1 - match.user! : match.user!].reduce((a, b) => a + b, 0));
    const won = ours > theirs;
    return { won, banner: put(won ? text.medals.winners : text.medals.finalists, { cup: text.season.competitions[f.competition] }) };
  }
  /** The photo, after lifting the cup if there is one to lift. */
  private celebrate(f: Fixture, m: Match, buttons: { label: string; run(): void }[]) {
    const match = m.snapshot();
    const ceremony = this.ceremony(f, match);
    const photo = () => this.app.open(photoScreen(match, buttons, ceremony, dayOf(f.stage)));
    if (ceremony?.won) this.openHere(cupScreen(match, ceremony, { onDone: photo, onSkip: buttons[0].run }));
    else photo();
  }
  /** Whether the captain has asked about the rules since the last match. */
  private called = false;
  /** The captain has a play or two to talk through. Skipping it, or getting it wrong, costs nothing. */
  private makeTheCall(career: Career, news: CareerNews, then: () => void) {
    const words = text.call;
    const el: HTMLElement = callScreen(callsFor(career, seed()), {
      onRule: (n, back) => this.app.rules(() => this.app.open(back), n),
      onAnswer: (q) => {
        career.calls.seen.push(q.id);
        this.keepCareer();
      },
      onResult: (right) => {
        const { added, rung } = creditCalls(career, right);
        news.rung = rung ?? news.rung;
        this.keepCareer();
        return added ? words.helps : right ? words.full : words.none;
      },
      onDone: then,
    });
    this.app.open(el);
  }
  /** If anyone has a reason to come back, they walk in now. */
  private arrivals(then: () => void): void {
    const { career, news } = this;
    if (career && news && !this.called) {
      this.called = true;
      return this.makeTheCall(career, news, () => this.arrivals(then));
    }
    if (career && news) {
      this.news = null;
      return this.app.open(youScreen(career, news, { label: 'Carry on', onDone: () => this.arrivals(then), onRestart: null, onQuit: null }));
    }
    const book = legendBook();
    const legend = nextArrival(book);
    write('legends', book);
    if (legend) this.app.open(legendScreen(legend, then));
    else then();
  }
  /** Seen once, straight after a match. Coming back from the quiz or a tip is already inside. */
  private outside(f: Fixture) {
    if (pubHasFront()) this.app.open(arriveScreen({ onIn: () => this.pub(f), onHome: this.show, onSing: this.singable(f) ? () => this.sing(f) : undefined }));
    else this.pub(f);
  }
  private canSing = (f: Fixture) => hasKaraoke(this.season.us, venueFor(f.stage));
  /** There is a microphone, and nobody has had their turn. */
  private singable = (f: Fixture) => this.canSing(f) && eveningOf(this.season, f).karaoke === null;
  private storyOf = (f: Fixture) => this.album().find((x) => x.fixture.stage === f.stage);
  /** A turn at the microphone, for anyone who played, or the mascot. */
  private sing(f: Fixture) {
    const { season: s, app, career } = this;
    const story = this.storyOf(f);
    comeFrom(venueFor(f.stage), story?.match ?? f.teams.find((t) => t !== s.us));
    const people = { ...this.team().players, ...story?.match.teams.find((t) => t.id === s.us)?.players };
    const back = () => this.pub(f);
    // In a career, it is their night
    takeTurn(app, people, {
      star: career?.player.id,
      song: SONGS[s.week % SONGS.length].id,
      vibes: true,
      onBack: back,
      onSung: (place, song) => {
        finishKaraoke(s, f, place);
        const album = this.album();
        const entry = album.find((x) => x.fixture.stage === f.stage);
        if (entry && wentDownWell(place)) {
          entry.match.sang = song;
          write(this.at('season.album'), album);
          this.writeUp(f);
        }
        this.save();
      },
      onDone: back,
    });
  }
  private pub = (f: Fixture): void => {
    const { season: s, app } = this;
    comeFrom(venueFor(f.stage), this.storyOf(f)?.match ?? f.teams.find((t) => t !== s.us));
    const team = this.team();
    const { career } = this;
    const name = (id: string) => team.players[id].name;
    const back = () => this.pub(f);
    // Nothing to get ready for once the season is over.
    const tips = ourFinish(s) ? null : tipsTonight(s, f, team, metBy(legendBook()));
    const done = () => {
      this.save();
      back();
    };
    app.open(
      pubScreen({
        evening: eveningOf(s, f),
        mentor: tips && tips.mentor.name,
        vibes: s.vibes,
        onDone: this.show,
        onTip: () =>
          app.open(tipScreen({
            mentor: tips!.mentor.name,
            skills: tips!.skills,
            pupils: (career ? [career.player.id] : tips!.pupils).map((id) => ({ id, name: name(id) })),
            onDone: (who, skill) => {
              passOn(s, f, { who, skill, from: tips!.mentor.id });
              if (career) grow(career, skill, tipGrowth);
              this.keepCareer();
              done();
            },
            onBack: back,
          })),
        onSing: this.canSing(f) ? () => this.sing(f) : undefined,
        onQuiz: () => {
          const finish = (right: number) => {
            finishQuiz(s, f, right);
            done();
          };
          const section = roundTonight(sectionsDone(), s.week);
          app.open(roundScreen({ section: SECTIONS.find((x) => x.id === section)!.name, onGeneral: () => app.open(quizScreen(quizTonight(s), finish)), onRules: () => app.testRules(section, finish), onBack: back }));
        },
        onChicken: () => app.open(chickenScreen({
          names: ['', ...team.batting.filter((id) => id !== career?.player.id).slice(0, pub.chicken.others).map(name)],
          onDone: (place) => {
            finishChicken(s, f, place);
            done();
          },
          onBack: back,
        })),
      }),
    );
  };
  private remember(fixture: Fixture, match: Match) {
    const album = this.album();
    const entry: AlbumEntry = { fixture, match: match.snapshot() };
    album.push(entry);
    // Painted while they read the summary, so the cup is there when they get to it
    const ceremony = this.ceremony(fixture, entry.match);
    if (ceremony?.won) cupPictures(entry.match, ceremony);
    this.desk.file(entry, album.length, album.map((x) => x.fixture.stage));
    write(this.at('season.album'), album);
    if (this.career) {
      this.news = afterMatch(this.career, entry.match);
      this.called = false;
      this.keepCareer();
    }
    const book = legendBook();
    earn(book, album.map((x) => x.match), this.season);
    write('legends', book);
    this.save();
    this.writeUp(fixture);
  }
  private writeUp(fixture: Fixture) {
    void this.desk.writeUp(() => {
      const album = this.album();
      const at = album.findIndex((x) => x.fixture.stage === fixture.stage);
      return at < 0 ? null : { story: album[at], earlier: album.slice(0, at), keep: () => write(this.at('season.album'), album) };
    });
  }
  private album = () => read<AlbumEntry[]>(this.at('season.album')) ?? [];
  /** This season's album, then the ones before it. */
  private albums(): Open[] {
    const now = this.album();
    const past = this.past();
    return [
      ...(now.length ? [{ name: put(text.season.album.now, { n: `${this.season.number}` }), matches: now, save: () => write(this.at('season.album'), now) }] : []),
      ...past.map((a) => ({ name: put(a.unfinished ? text.season.album.unfinished : text.season.album.now, { n: `${a.number}` }), matches: a.matches, save: () => write(this.at('season.albums'), past) })),
    ];
  }
  private report(fixture: Fixture, back: () => void, album = this.albums()[0]) {
    const entry = album.matches.find((x) => x.fixture.stage === fixture.stage);
    if (entry) this.desk.show(entry, back, album.save, album.matches.slice(0, album.matches.indexOf(entry)));
  }
  /** One page of an album: the photo, with the report behind it. */
  private page(fixture: Fixture, at: number): void {
    const album = this.albums()[at];
    const { match } = album.matches.find((x) => x.fixture.stage === fixture.stage)!;
    this.app.open(photoScreen(match, [{ label: 'Back', run: () => this.showAlbum(at) }, { label: 'Match report', run: () => this.report(fixture, () => this.page(fixture, at), album) }], this.ceremony(fixture, match), dayOf(fixture.stage)));
  }
  private showAlbum(at = 0): void {
    const albums = this.albums();
    const back = () => this.showAlbum(at);
    this.app.open(
      albumScreen({
        albums: albums.map((a, i) => ({ id: `${i}`, name: a.name })),
        at,
        onAlbum: (i) => this.showAlbum(i),
        matches: (albums[at]?.matches ?? []).map(({ fixture, match, reports, shown }) => ({
          name: `${calendar.weeks.find((w) => w.stage === fixture.stage)!.label}: ${teamName(fixture.teams.find((t) => t !== this.season.us)!)}`,
          score: scoreFor({ ...fixture, teams: [this.season.us, ''] }, new Match(match)).join(' - '),
          title: (shown && reports?.[shown]?.title) || 'Not written up yet',
          run: () => this.page(fixture, at),
        })),
        onMedals: this.medals().length ? () => this.showMedals('Back', back) : null,
        onOldFaces: legendsOf(us()).length ? () => this.app.open(oldFacesScreen(us(), legendBook(), back)) : null,
        onBack: this.show,
      }),
    );
  }

  /** Every other match this week, a few at a time so the screen keeps moving. */
  private async playOthers() {
    const { season: s, app } = this;
    const { el, progress } = aroundScreen();
    app.open(el);
    const list = toPlay(s);
    for (const [i, f] of list.entries()) {
      simulateFixture(s, f);
      progress((i + 1) / list.length);
      await new Promise((done) => setTimeout(done, 0));
    }
    this.save();
    this.results();
  }
  private results() {
    this.openHere(resultsScreen(this.season, { ...this.links, onNext: this.moveOn }));
  }
  /** Once the Cup is won, someone wants a word. */
  private rival() {
    if (this.career || !this.honours().some((x) => x.competition === 'cup' && x.won)) return null;
    return this.extra('season.rival', text.rival, (start) =>
      prepare(this.app, {
        opponent: history.rival.name,
        kind: 'rival',
        at: { venue: venueFor('final'), ground: groundFor(this.season, 'final') },
        onReady: ({ team, level, batFirst }) => start(createRivalMatch(seed(), { field: chosenField(), us: team, difficulty: level.id, batFirst })),
      }),
    );
  }
  /** Before the season starts, the old faces fancy a game. */
  private oldFaces() {
    const faces = this.career ? null : oldFaces(ourTeam(), legendBook());
    if (!faces || weekOf(this.season)?.stage !== faces.stage) return null;
    const ground = groundFor(this.season, faces.stage);
    return this.extra('season.oldFaces', text.oldFaces, (start) =>
      prepare(this.app, {
        opponent: faces.name,
        kind: 'oldFaces',
        away: faces.side.map((x) => x.player.id),
        at: { venue: faces.venue, ground },
        onReady: ({ team, level, batFirst }) => start(createOldFacesMatch(faces, seed(), { field: chosenField(), us: team, difficulty: level.id, batFirst, ground })),
      }),
    );
  }
  /** A match that counts for nothing but pride. It can be left, carried on and played again. */
  private extra(key: 'season.rival' | 'season.oldFaces', words: typeof text.rival & { drawn?: string; resume?: string }, ready: (start: (match: Match) => void) => void): Extra {
    const last = read<{ us: number; them: number }>(this.at(key));
    const saved = this.slot.load();
    const start = (match: Match) => {
      this.o.play(match, this.slot, {
        home: this.o.home,
        after: (m) => {
          const story = { match: m.snapshot() };
          const summary = (): void => this.app.open(summaryScreen({ match: m, next: { label: 'Carry on', run: this.show }, onReport: () => this.desk.show(story, summary), onHome: { label: 'Home', run: this.o.home } }));
          summary();
        },
        finished: (m) => write(this.at(key), { us: m.score[m.state.user!], them: m.score[1 - m.state.user!] }),
      });
    };
    const ended = last && (last.us > last.them ? words.beaten : last.us === last.them && words.drawn ? words.drawn : words.lost);
    return {
      note: last ? `${ended}, ${Math.max(last.us, last.them)} to ${Math.min(last.us, last.them)}.` : words.message,
      label: saved ? (words.resume ?? 'Carry on') : last ? words.again : words.play,
      run: () => (saved ? start(new Match(saved)) : ready(start)),
    };
  }
  private end() {
    // Looking back on the season, in the usual place.
    comeFrom(null);
    this.app.open(
      seasonEndScreen(this.season, this.honours(), {
        ...this.links,
        rival: this.rival(),
        onAgain: () => {
          this.shelve(false);
          this.season = this.begin(this.season.number + 1, pastOf(this.season));
          this.show();
        },
      }),
    );
  }
}
