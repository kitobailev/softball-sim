import '@fontsource/press-start-2p/400.css';
import Phaser from 'phaser';
import { App } from './game/App';
import { MatchFlow } from './game/MatchFlow';
import { practise } from './game/Practice';
import { difficulty, matchTuning, PARKS, tuning } from './sim/config';
import { Match } from './sim/match';
import { basemakers, opposition, type TeamSheet } from './sim/team';
import { matchSave, read, write } from './state/save';
import './style.css';
import { FieldScene } from './ui/FieldScene';
import { homeScreen, lineupScreen, practiceScreen, tossScreen } from './ui/screens';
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
addEventListener('contextmenu', (e) => e.preventDefault());

const scene = new FieldScene();
addEventListener('resize', () => {
  fit();
  scene.resize();
  dispatchEvent(new Event('stagechange'));
});
const app = new App(document.getElementById('ui')!, scene, () => unit);
let current: MatchFlow | null = null;
document.body.append(turnScreen(() => app.pause()));

function play(match: Match) {
  current = new MatchFlow(app, match, { home, again: newMatch });
  current.auto = debug.auto;
  void app.atPark(match.state.venue, () => current!.start());
}
function savedMatch(): Match | null {
  const state = matchSave.load();
  return state && new Match(state);
}

function home() {
  app.playing(null);
  const saved = savedMatch();
  const resume = saved && saved.state.teams.map((t, i) => `${t.name} ${saved.score[i]}`).join(', ');
  app.open(homeScreen({ resume, onResume: () => play(saved!), onMatch: newMatch, onPractice: practice }));
}
function newMatch() {
  app.playing(null);
  const team = read<TeamSheet>('lineup') ?? basemakers();
  let level = difficulty(read('difficulty'));
  let park = PARKS.find((p) => p.id === read('venue')) ?? PARKS.find((p) => p.id === tuning.venue)!;
  app.open(
    lineupScreen({
      team,
      during: false,
      onDone: () => {
        write('lineup', team);
        void scene.setPark(park.id);
        app.open(
          tossScreen({
            opponent: opposition(matchTuning.opponent).name,
            difficulty: level,
            onDifficulty: (d) => {
              level = d;
              write('difficulty', d.id);
            },
            park,
            onPark: (p) => {
              park = p;
              write('venue', p.id);
              void scene.setPark(p.id);
            },
            onDone: (batFirst) => {
              const seed = crypto.getRandomValues(new Uint32Array(1))[0];
              const ours = structuredClone(team);
              const opponent = opposition(matchTuning.opponent, level.opponentBoost);
              play(batFirst ? Match.create(ours, opponent, seed, { user: 0, difficulty: level.id, venue: park.id }) : Match.create(opponent, ours, seed, { user: 1, difficulty: level.id, venue: park.id }));
            },
          }),
        );
      },
    }),
  );
}
function practice() {
  app.playing(null);
  const players = Object.values(basemakers().players);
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
  callbacks: { postBoot: () => home() },
});
if (new URLSearchParams(location.search).has('debug')) {
  Object.assign(window, { softball: { game, scene, stage, debug, match: () => current?.match } });
}
