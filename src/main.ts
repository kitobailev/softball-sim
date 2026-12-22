import '@fontsource/press-start-2p/400.css';
import Phaser from 'phaser';
import { App } from './game/App';
import { MatchFlow } from './game/MatchFlow';
import { practise } from './game/Practice';
import { difficulty, matchTuning, tuning } from './sim/config';
import { Match } from './sim/match';
import { basemakers, opposition, type TeamSheet } from './sim/team';
import { matchSave, read, write } from './state/save';
import './style.css';
import { FieldScene } from './ui/FieldScene';
import { homeScreen, lineupScreen, practiceScreen, tossScreen } from './ui/screens';
import { turnScreen } from './ui/turn';
import { MIN, stage } from './ui/view';

// The picture fills the screen. Game pixels are always a whole number of device pixels, so the art stays crisp.
let unit = 1;
function fit() {
  const dpr = window.devicePixelRatio || 1;
  const room = Math.min(innerWidth / MIN.width, innerHeight / MIN.height);
  unit = Math.max(1, Math.floor(room * dpr)) / dpr;
  const size = (space: number, min: number, max: number) => Math.min(max, Math.max(min, Math.floor(space / unit + 0.01)));
  stage.width = size(innerWidth, MIN.width, 480);
  stage.height = size(innerHeight, MIN.height, 240);
  const css = document.documentElement.style;
  css.setProperty('--px', `${unit}px`);
  css.setProperty('--wide', String(stage.width));
  css.setProperty('--tall', String(stage.height));
  // Buttons and words need no pixel grid, so they use all the room there is.
  css.setProperty('--u', `${room}px`);
}
fit();
addEventListener('contextmenu', (e) => e.preventDefault());

const scene = new FieldScene();
addEventListener('resize', () => {
  fit();
  scene.resize();
});
const app = new App(document.getElementById('ui')!, scene, () => unit);
let current: MatchFlow | null = null;
document.body.append(turnScreen(() => app.pause()));

function play(match: Match) {
  current = new MatchFlow(app, match, { home, again: newMatch });
  current.auto = debug.auto;
  current.start();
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
  app.open(
    lineupScreen({
      team,
      during: false,
      onDone: () => {
        write('lineup', team);
        app.open(
          tossScreen({
            opponent: opposition(matchTuning.opponent).name,
            difficulty: level,
            onDifficulty: (d) => {
              level = d;
              write('difficulty', d.id);
            },
            onDone: (batFirst) => {
              const seed = crypto.getRandomValues(new Uint32Array(1))[0];
              const ours = structuredClone(team);
              const opponent = opposition(matchTuning.opponent, level.opponentBoost);
              play(batFirst ? Match.create(ours, opponent, seed, { user: 0, difficulty: level.id }) : Match.create(opponent, ours, seed, { user: 1, difficulty: level.id }));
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
  width: stage.width,
  height: stage.height,
  pixelArt: true,
  banner: false,
  audio: { noAudio: true },
  input: { mouse: false, touch: false, keyboard: false },
  scale: { mode: Phaser.Scale.NONE },
  scene,
  callbacks: { postBoot: () => home() },
});
if (new URLSearchParams(location.search).has('debug')) {
  Object.assign(window, { softball: { game, scene, debug, match: () => current?.match } });
}
