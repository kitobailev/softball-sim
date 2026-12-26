import '@fontsource/press-start-2p/400.css';
import '@fontsource/pt-serif/latin-400.css';
import '@fontsource/pt-serif/latin-400-italic.css';
import '@fontsource/pt-serif/latin-700.css';
import Phaser from 'phaser';
import { App } from './game/App';
import { MatchFlow } from './game/MatchFlow';
import { practise } from './game/Practice';
import { chosenField, prepare } from './game/prepare';
import { comeFrom } from './ui/pubTonight';
import { parts } from './debug';
import { afterOneOff, keepOver, lastOver, type Over } from './game/OneOff';
import { Daily, dailyState } from './game/Daily';
import { shout } from './ui/dailyWords';
import { fetchWriter, ReportDesk } from './game/ReportDesk';
import { SeasonFlow } from './game/SeasonFlow';
import { matchTuning, tuning } from './sim/config';
import { settled, type Daily as Today } from './sim/daily';
import { Match } from './sim/match';
import { isNewStarter, type Career } from './sim/career';
import { opposition } from './sim/team';
import { secretCode, welcome } from './sim/legends';
import { chosenLooks, loadLooks, setLook } from './state/looks';
import { isCalm } from './state/settings';
import { chosenLevel } from './state/level';
import { legendBook, loadKit, moveTo, ourTeam, squad, teamInLink, us } from './state/team';
import { CAREER_KEYS, isNew, matchSave, read, remove, write, type MatchSave } from './state/save';
import './style.css';
import { theSite, Updates } from './update';
import { FieldScene } from './ui/FieldScene';
import { journeyScreen } from './ui/map';
import { homeScreen, practiceScreen } from './ui/screens';
import { starterScreen } from './ui/careerScreens';
import { looksScreen } from './ui/looksScreen';
import { legendScreen } from './ui/legendScreens';
import { playEffect, playStep, sound, thump } from './ui/Sound';
import { linkScreen } from './ui/teamScreens';
import { teamBy, TEAMS } from './sim/teams';
import { turnScreen } from './ui/turn';
import { MIN, stage } from './ui/view';

// The picture fills the screen. Art pixels are always a whole number of device pixels, so they stay crisp.
/** About this many art pixels to each game pixel. The exact number depends on the screen. */
const DETAIL = 2.1;
let unit = 1;
function fit() {
  const dpr = window.devicePixelRatio || 1;
  unit = Math.min(innerWidth / MIN.width, innerHeight / MIN.height);
  const pixel = Math.max(1, Math.round((unit * dpr) / DETAIL)) / dpr;
  const across = Math.floor(Math.min(innerWidth, unit * 480) / pixel + 0.01);
  const down = Math.floor(Math.min(innerHeight, unit * 240) / pixel + 0.01);
  stage.detail = unit / pixel;
  stage.width = across / stage.detail;
  stage.height = down / stage.detail;
  const css = document.documentElement.style;
  css.setProperty('--u', `${unit}px`);
  css.setProperty('--wide', `${across * pixel}px`);
  css.setProperty('--tall', `${down * pixel}px`);
}
fit();
loadLooks();
loadKit();
addEventListener('contextmenu', (e) => e.preventDefault());

const scene = new FieldScene();
addEventListener('resize', () => {
  fit();
  scene.resize();
  dispatchEvent(new Event('stagechange'));
});
const app = new App(document.getElementById('ui')!, scene, () => unit);
let current: MatchFlow | null = null;
const updates = import.meta.env.PROD ? new Updates(theSite()) : null;
addEventListener('notsaved', () => updates && (updates.stuck = true));
addEventListener('visibilitychange', () => !document.hidden && void updates?.look());
addEventListener('pageshow', (e) => e.persisted && void updates?.look());
document.body.append(turnScreen(() => app.pause()));

function play(match: Match, save: MatchSave, leave: ConstructorParameters<typeof MatchFlow>[3]) {
  current = new MatchFlow(app, match, save, leave);
  current.auto = debug.auto;
  void app.atPark(match.state.venue, match.state.ground, () => current!.start());
}
const desk = new ReportDesk(app);
const after = { home: () => home(), again: () => newMatch() };
const quick = (match: Match) => {
  let over: Over;
  play(match, matchSave, { home, finished: (m) => (over = keepOver(m)), after: () => afterOneOff(app, desk, over, after) });
};

/** Straight to the front door, unless a link asks about another team first. */
function begin() {
  const team = teamInLink();
  if (!teamBy(team) || team === us()) {
    // Closed before leaving the last result, so that is where it opens
    const over = lastOver();
    return over ? afterOneOff(app, desk, over, after) : home();
  }
  app.open(linkScreen({ team: team!, now: us(), fresh: isNew(), onYes: () => moveTo(team!), onNo: home }));
}
function home() {
  app.playing(null);
  comeFrom(null);
  if (!app.progress.greet(title)) title();
}
function title() {
  const state = matchSave.load();
  const saved = state && new Match(state);
  const code = secretCode(us());
  const onBase = (base: string) => {
    const { who, right } = code!.tap(base);
    if (right) sound.play('tap');
    if (!who) return right;
    const book = legendBook();
    const legend = welcome(book, who);
    write('legends', book);
    app.open(legendScreen(legend, home));
    return true;
  };
  const resume = saved && saved.state.teams.map((t, i) => `${t.name} ${saved.score[i]}`).join(', ');
  const screen = homeScreen({ resume, onResume: () => quick(saved!), onMatch: newMatch, onSettings: () => app.settings(home, true), onSeason: () => season(null), onCareer: career, onPractice: practice, daily: { state: dailyState(), onOpen: () => daily.show() }, secret: code ? { bases: code.bases, onBase } : undefined });
  app.open(screen);
  updates?.atTitle(screen);
}
const daily = new Daily(app, { home, play });
const season = (who: Career | null) => {
  // Settled before there is a season, as someone who has one is not new
  chosenLevel();
  new SeasonFlow(app, desk, who, { home, play, restart: newStarter }).show();
};
function career() {
  chosenLevel();
  const saved = read<Career>('career');
  if (saved?.team === us()) season(saved);
  else newStarter();
}
function newStarter() {
  const back = () => (read<Career>('career')?.team === us() ? career() : home());
  // Whoever comes along next has a look of their own, whatever someone who never started was given.
  const kept = read<Career>('career')?.player.id;
  for (const id of Object.keys(chosenLooks())) if (id !== kept && isNewStarter(id)) setLook(id, null);
  const start = starterScreen(squad(), crypto.getRandomValues(new Uint8Array(1))[0], {
      onBack: back,
      onDone: (c) => {
        for (const key of CAREER_KEYS) remove(key);
        write('career', c);
        season(c);
      },
      onLook: (id, name, done) => app.open(looksScreen(us(), [{ id, name }], { calm: isCalm(), onDone: () => (done(), app.open(start)) })),
    });
  app.open(start);
}
/** Who a one-off match is against: somebody new each time, all as good as each other. */
const [USUAL] = matchTuning.opponents;
function rivals() {
  const others = [USUAL, ...TEAMS.map((t) => t.id).filter((id) => id !== USUAL)].filter((id) => id !== us());
  // A step that visits everybody before anybody comes round again
  return others[((read<number>('seen.matches') ?? 0) * matchTuning.opponentStep) % others.length];
}
/** The way there on the map, the first time they go to a park. After that they know the way, and go straight in. */
function firstTimeAt(venue: string, then: () => void) {
  const been = read<string[]>('seen.parks') ?? [];
  const way = been.includes(venue) ? null : journeyScreen({ park: venue, to: 'park', onDone: then });
  if (!way) return then();
  write('seen.parks', [...been, venue]);
  app.open(way);
}
function newMatch() {
  prepare(app, {
    opponent: opposition(rivals()).name,
    kind: 'friendly',
    onReady: ({ team, level, venue, batFirst }) => {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      const them = opposition(rivals(), level.opponentBoost, 0, teamBy(USUAL)!.strength);
      const match = Match.create(batFirst ? team : them, batFirst ? them : team, seed, { user: batFirst ? 0 : 1, difficulty: level.id, venue, field: chosenField(), seen: read<string[]>('seen.events') ?? [] });
      firstTimeAt(venue, () => quick(match));
    },
  });
}
function practice() {
  app.playing(null);
  const players = Object.values(ourTeam().players);
  app.open(
    practiceScreen({
      players,
      player: players.find((p) => p.id === read('practice.player')) ?? players[0],
      pitcher: tuning.pitchers.find((p) => p.id === read('practice.pitcher')) ?? tuning.pitchers[0],
      onBack: home,
      onStart: (player, pitcher) => {
        write('practice.player', player.id);
        write('practice.pitcher', pitcher.id);
        practise(app, player, pitcher, { home, change: practice });
      },
    }),
  );
}

// Adding ?debug to the address gives tests a way to look inside and speed things up.
const debug = { auto: false };
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'field',
  width: Math.round(stage.width * stage.detail),
  height: Math.round(stage.height * stage.detail),
  pixelArt: true,
  banner: false,
  audio: { noAudio: true },
  input: { mouse: false, touch: false, keyboard: false },
  scale: { mode: Phaser.Scale.NONE },
  scene,
  callbacks: { postBoot: () => begin() },
});
// Once the title is up and settled, so that the first report is there as soon as it is wanted.
setTimeout(() => void fetchWriter().catch(() => {}), 4000);
// A copy on the phone, so it opens without a signal.
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => void navigator.serviceWorker.register('./offline.js').catch(() => {}));

if (new URLSearchParams(location.search).has('debug')) {
  Object.assign(window, { softball: { app, parts, game, scene, stage, debug, match: () => current?.match, flow: () => current, play: quick, playDaily: (d: Today, match: Match, after: (m: Match) => void) => play(match, { load: () => null, store() {}, clear() {} }, { home, after, short: { about: shout(d.situation), over: (m) => settled(d, m) !== null, goal: () => '' } }), audio: { playEffect, playStep, sound, thump } } });
}
