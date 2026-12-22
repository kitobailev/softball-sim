import '@fontsource/press-start-2p/400.css';
import Phaser from 'phaser';
import squad from '../data/basemakers.json';
import skillData from '../data/skills.json';
import text from '../data/text.json';
import type { BatterAction, PitchOutcome } from './sim/atBat';
import { rules, tuning, type Skills } from './sim/config';
import { timingWindow } from './sim/contact';
import type { Pitch } from './sim/pitch';
import './style.css';
import { FieldScene } from './ui/FieldScene';
import { HEIGHT, WIDTH } from './ui/view';

const stage = document.getElementById('stage')!;
const ui = document.getElementById('ui')!;

let unit = 1;
function fit() {
  const dpr = window.devicePixelRatio || 1;
  const whole = Math.max(1, Math.floor(Math.min((innerWidth * dpr) / WIDTH, (innerHeight * dpr) / HEIGHT)));
  unit = whole / dpr;
  document.documentElement.style.setProperty('--u', `${unit}px`);
}
fit();
addEventListener('resize', fit);

const players = squad.players.filter((p) => p.agreedToAppear === true);
const store = {
  get: (key: string) => {
    try {
      return localStorage.getItem(`softball.${key}`);
    } catch {
      return null;
    }
  },
  set: (key: string, value: string) => {
    try {
      localStorage.setItem(`softball.${key}`, value);
    } catch {
      /* Private browsing. Choices just are not remembered. */
    }
  },
};
let player = players.find((p) => p.id === store.get('player')) ?? players[0];
let pitcher = tuning.pitchers.find((p) => p.id === store.get('pitcher')) ?? tuning.pitchers[0];

function title(id: string, value: number) {
  const skill = skillData.skills.find((s) => s.id === id)!;
  const band = skillData.titleBands.findIndex(([lo, hi]) => value >= lo && value <= hi);
  return `${skill.name}: <b>${skill.titles[band]}</b>`;
}

const pips = (n: number) => '<i class="pip"></i>'.repeat(n);
ui.innerHTML = `
  <div class="hud" hidden>
    <div><span class="who"></span><small class="versus"></small></div>
    <div class="count" role="status">
      <div class="row balls"><span>Balls</span>${pips(rules.atBat.ballsForWalk - 1)}</div>
      <div class="row strikes"><span>Strikes</span>${pips(rules.atBat.strikesForOut - 1)}</div>
    </div>
  </div>
  <div class="call" role="status" aria-live="polite"></div>
  <button class="swing" hidden><span>SWING</span><small>Hold early to bunt</small></button>
  <div class="how" hidden>${text.how.map(([a, b]) => `<p><b>${a}</b> ${b}</p>`).join('')}<button class="go">Play ball</button></div>
  <div class="after" hidden><button class="go">Go again</button><button class="choice">Change players</button></div>
  <section class="panel">
    <h1>${text.title}</h1>
    <h2 id="l1">Who is batting?</h2>
    <div class="squad" role="radiogroup" aria-labelledby="l1"></div>
    <div class="titles" aria-live="polite"></div>
    <h2 id="l2">Who is pitching?</h2>
    <div class="pitchers" role="radiogroup" aria-labelledby="l2"></div>
    <button class="go">Bat</button>
  </section>`;
const $ = <T extends HTMLElement>(sel: string) => ui.querySelector<T>(sel)!;
const hud = $('.hud');
const call = $('.call');
const swingButton = $<HTMLButtonElement>('.swing');
const how = $('.how');
const after = $('.after');
const panel = $('.panel');

function options<T extends { id: string; name: string }>(into: HTMLElement, list: T[], current: () => T, choose: (item: T) => void) {
  const buttons = list.map((item) => {
    const b = document.createElement('button');
    b.className = 'choice';
    b.textContent = item.name;
    b.setAttribute('role', 'radio');
    b.onclick = () => {
      choose(item);
      refresh();
    };
    into.append(b);
    return b;
  });
  const refresh = () => buttons.forEach((b, i) => b.setAttribute('aria-checked', String(list[i].id === current().id)));
  refresh();
}
function describe() {
  const shown = ['power', 'contact', 'discipline', 'speed'] as const;
  $('.titles').innerHTML = shown.map((id) => title(id, player.skills[id])).join('<br>') + `<br>Pitcher: <b>${pitcher.blurb}</b>`;
}
options($('.squad'), players, () => player, (p) => {
  player = p;
  store.set('player', p.id);
  describe();
});
options($('.pitchers'), tuning.pitchers, () => pitcher, (p) => {
  pitcher = p;
  store.set('pitcher', p.id);
  describe();
});
describe();

const scene = new FieldScene();
const say = (big: string, small = '') => {
  call.innerHTML = big ? `${big}${small ? `<small>${small}</small>` : ''}` : '';
};
function showCount(balls: number, strikes: number) {
  hud.querySelectorAll('.balls .pip').forEach((p, i) => p.classList.toggle('on', i < balls));
  hud.querySelectorAll('.strikes .pip').forEach((p, i) => p.classList.toggle('on', i < strikes));
}

let detail = '';
function explain(o: PitchOutcome, action: BatterAction, pitch: Pitch) {
  if (o.call !== 'swingingStrike') return '';
  if (action.type !== 'swing') return text.missed.bunt;
  const off = action.tapTime + tuning.swing.delay - pitch.duration;
  if (Math.abs(off) <= timingWindow(player.skills.contact)) return text.missed.aim;
  return off < 0 ? text.missed.early : text.missed.late;
}
scene.events2 = {
  pitchStart: () => say(''),
  stance: (bunting) => {
    swingButton.classList.toggle('bunting', bunting);
    swingButton.firstElementChild!.textContent = bunting ? 'BUNT' : 'SWING';
    swingButton.lastElementChild!.textContent = bunting ? 'Slide to aim' : 'Hold early to bunt';
  },
  outcome: (o, action, pitch) => {
    detail = explain(o, action, pitch);
  },
  settled: (o) => {
    showCount(o.count.balls, o.count.strikes);
    if (!o.result) {
      const [big, small] = text.calls[o.call as keyof typeof text.calls];
      say(big, detail || small);
      return;
    }
    const [big, small] = text.results[o.result];
    say(big, o.play && o.path && o.path.carry > 60 && o.play.result !== 'forceOut' ? `${Math.round(o.path.carry)} feet` : small);
    swingButton.hidden = true;
    after.hidden = false;
  },
};

function startAtBat() {
  panel.hidden = after.hidden = how.hidden = true;
  hud.hidden = swingButton.hidden = false;
  $('.who').textContent = player.name;
  $('.versus').textContent = `v ${pitcher.name} pitcher`;
  showCount(0, 0);
  say('');
  scene.begin(player.skills as Skills, pitcher.pitching, Date.now());
}
$('.panel .go').onclick = () => {
  if (store.get('seenHow')) return startAtBat();
  panel.hidden = true;
  how.hidden = false;
};
$('.how .go').onclick = () => {
  store.set('seenHow', '1');
  startAtBat();
};
$('.after .go').onclick = startAtBat;
$('.after .choice').onclick = () => {
  scene.stop();
  after.hidden = hud.hidden = true;
  say('');
  panel.hidden = false;
};

let drag: { id: number; x: number; y: number } | null = null;

// Swing button. Fires the moment it is touched.
const press = (t: number) => {
  swingButton.classList.add('down');
  scene.press(t);
};
const letGo = () => {
  swingButton.classList.remove('down');
  scene.release();
};
swingButton.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  try {
    swingButton.setPointerCapture(e.pointerId);
  } catch {
    /* The pointer has already gone. */
  }
  press(e.timeStamp);
  // Sliding the same thumb aims a bunt.
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) swingButton.addEventListener(type, letGo);
addEventListener('blur', letGo);
addEventListener('contextmenu', (e) => e.preventDefault());

// Drag anywhere else to aim.
addEventListener('pointerdown', (e) => {
  if (!(e.target as HTMLElement).closest('button, .panel, .how')) drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  scene.moveAim((e.clientX - drag.x) / unit, (e.clientY - drag.y) / unit);
  drag.x = e.clientX;
  drag.y = e.clientY;
});
for (const type of ['pointerup', 'pointercancel'] as const) {
  addEventListener(type, (e) => {
    if (drag?.id === e.pointerId) drag = null;
  });
}

// Keyboard: space to swing or bunt, arrows to aim.
addEventListener('keydown', (e) => {
  if (swingButton.hidden) return;
  const step: Record<string, [number, number]> = { ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] };
  if (step[e.key]) scene.moveAim(...step[e.key]);
  else if (e.key === ' ' && !e.repeat) press(e.timeStamp);
  else return;
  e.preventDefault();
});
addEventListener('keyup', (e) => {
  if (e.key === ' ' && !swingButton.hidden) {
    e.preventDefault();
    letGo();
  }
});

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'field',
  width: WIDTH,
  height: HEIGHT,
  pixelArt: true,
  banner: false,
  audio: { noAudio: true },
  input: { mouse: false, touch: false, keyboard: false },
  scale: { mode: Phaser.Scale.NONE },
  scene,
});
if (import.meta.env.DEV) Object.assign(window, { game, scene });
stage.dataset.ready = 'true';
