import { groundAt } from '../../sim/config';
import { kitOf, mascotOf, mvpLiftOf } from '../../sim/edition';
import { mvpOf, ourSide } from '../../sim/facts';
import type { MatchState } from '../../sim/match';
import { costumeKit } from '../../sim/prep';
import { BATTING, project, stage } from '../view';
import { Brush, hash, ramp, rgb } from './paint';
import type { ParkOrder, ParkPicture } from './parkWorker';
import ParkWorker from './parkWorker?worker';
import { drawArty, drawPerson, lookOf, PERSON_BOX, POSES, type Kit, type PersonPose } from './people';
import { skeleton } from './pose';

/** The end of a final: what everyone is wearing round their neck, and what the banner says. */
export interface Ceremony {
  won: boolean;
  banner: string;
}
const METAL = { gold: '#E8B93A', silver: '#C3CAD6' };
/** The most people who fit across the picture, back row then front. */
const ROWS = [7, 6];
/** Everyone who did something in the match, starting with those still on at the end. */
function whoPlayed(s: MatchState) {
  const team = s.teams[ourSide(s)];
  const seen = new Set(s.log.flatMap((e) => [e.batter, e.fielder, e.pitcher]));
  return [...team.batting, ...team.bench.filter((id) => seen.has(id))].slice(0, ROWS[0] + ROWS[1]);
}
/** A cup with two handles, its foot at x, y. s is game pixels to the foot. */
export function drawCup(b: Brush, x: number, y: number, s: number, won = true) {
  const metal = ramp(won ? METAL.gold : METAL.silver);
  const limb = (x1: number, z1: number, r1: number, x2: number, z2: number, r2: number) => b.limb(metal, x + x1 * s, y - z1 * s, r1 * s, x + x2 * s, y - z2 * s, r2 * s);
  for (const side of [-1, 1]) {
    limb(side * 0.5, 1.75, 0.07, side * 0.85, 1.6, 0.07);
    limb(side * 0.85, 1.6, 0.07, side * 0.72, 1.2, 0.07);
    limb(side * 0.72, 1.2, 0.07, side * 0.3, 1.02, 0.07);
  }
  b.shape(ramp('#5A3A24'), [[x - 0.45 * s, y], [x + 0.45 * s, y], [x + 0.38 * s, y - 0.28 * s], [x - 0.38 * s, y - 0.28 * s]]);
  limb(0, 0.36, 0.2, 0, 0.7, 0.09);
  b.shape(metal, [[x - 0.2 * s, y - 0.72 * s], [x + 0.2 * s, y - 0.72 * s], [x + 0.5 * s, y - 1.15 * s], [x + 0.6 * s, y - 1.95 * s], [x - 0.6 * s, y - 1.95 * s], [x - 0.5 * s, y - 1.15 * s]]);
  b.rect(metal[4], x - 0.64 * s, y - 2.02 * s, 1.28 * s, 0.12 * s);
}
/** Someone held up sideways, like a prize catch. x, y is the middle of them. */
function sideways(b: Brush, x: number, y: number, s: number, id: string, kit: Kit) {
  const upright = new Brush((PERSON_BOX.left + PERSON_BOX.right) * s, (PERSON_BOX.up + PERSON_BOX.down) * s, b.d);
  drawPerson(upright, PERSON_BOX.left * s, PERSON_BOX.up * s, s, { ...POSES.cheer, glove: false }, kit, lookOf(id));
  const [cx, cy] = [Math.round(x * b.d), Math.round(y * b.d)];
  const middle = Math.round((PERSON_BOX.up - 3) * s * b.d);
  for (let v = 0; v < upright.h; v++)
    for (let u = 0; u < upright.w; u++) {
      const i = (v * upright.w + u) * 4;
      // Head to the right
      if (upright.data[i + 3]) b.dot(cx - v + middle, cy + u - (upright.w >> 1), [upright.data[i], upright.data[i + 1], upright.data[i + 2]]);
    }
}

/** The whole team after a match, with the MVP lifted up. The park fills in behind them a moment later. */
export function teamPhoto(s: MatchState, onReady: () => void = () => {}, ceremony?: Ceremony): HTMLCanvasElement {
  const team = s.teams[ourSide(s)];
  const kit = costumeKit(s.costume) ?? kitOf(team.id);
  const mvp = mvpOf(s, ourSide(s));
  const others = whoPlayed(s).filter((id) => id !== mvp);
  const people = new Brush(stage.width, stage.height, stage.detail);
  const figure = (id: string, pose: PersonPose, x: number, y: number) => {
    const p = project(x, y, 0, BATTING);
    drawPerson(people, p.x, p.y, p.scale, { ...POSES[pose], glove: false }, kit, lookOf(id));
    if (!ceremony) return;
    const chest = skeleton(POSES[pose]).chest.at[2] * p.scale;
    const [cx, cy] = [p.x, p.y - chest + 1.35 * p.scale];
    for (const side of [-1, 1]) people.line(rgb('#2F5FA8'), p.x + side * 0.34 * p.scale, p.y - chest + 0.05 * p.scale, cx, cy, 0.16 * p.scale);
    people.limb(ramp(ceremony.won ? METAL.gold : METAL.silver), cx, cy, 0.27 * p.scale, cx, cy, 0.27 * p.scale);
  };
  const back = others.slice(0, Math.min(ROWS[0], Math.ceil(others.length / 2)));
  const front = others.slice(back.length);
  const across = (n: number, i: number, gap: number) => (i - (n - 1) / 2) * gap;
  // Nobody stands right behind anyone else. The mascot evens it up.
  const shift = front.length % 2 === back.length % 2 ? -1.7 : 0;
  const lift = mvpLiftOf(team.id);
  // Up on their shoulders, so the back row hides their legs.
  if (mvp && lift.how !== 'sideways') {
    const p = project(0, 11.2, 2.6, BATTING);
    drawPerson(people, p.x, p.y, p.scale, { ...POSES.cheer, glove: false }, kit, lookOf(mvp));
  }
  back.forEach((id, i) => {
    const x = across(back.length, i, 3.3);
    // Everyone in the middle has a hand under the MVP.
    figure(id, Math.abs(x) < 4 ? 'reach' : hash(i, s.log.length) > 0.55 ? 'cheer' : 'stand', x, 11);
  });
  if (mvp && lift.how === 'sideways') {
    const p = project(0, 10.8, 7.1, BATTING);
    sideways(people, p.x, p.y, p.scale, mvp, kit);
  }
  front.forEach((id, i) => figure(id, 'crouch', across(front.length, i, 3.4) + shift, 7.5));
  const end = project(across(front.length, front.length, 3.4) + shift + 0.4, 7, 0, BATTING);
  if (mascotOf(team.id) === 'arty') drawArty(people, end.x, end.y, end.scale * 1.5);
  if (ceremony?.won) {
    const p = project(across(front.length, -1, 3.4) + shift - 0.4, 7, 0, BATTING);
    drawCup(people, p.x, p.y, p.scale * 1.5);
  }
  // Held along the front, below everyone's chin
  const cloth = project(0, 6.4, 0, BATTING);
  const flag = { x: cloth.x - 8.6 * cloth.scale + shift * cloth.scale * 0.5, y: cloth.y - 2.35 * cloth.scale, w: 17.2 * cloth.scale, h: 1.9 * cloth.scale };
  if (ceremony) {
    people.rect(rgb('#20242F'), flag.x - 1, flag.y - 1, flag.w + 2, flag.h + 2);
    people.rect(rgb(kit.sleeves), flag.x, flag.y, flag.w, flag.h);
    for (const y of [flag.y + 1.5, flag.y + flag.h - 2.5]) people.rect(rgb('#F6F2E8'), flag.x + 2, y, flag.w - 4, 1);
  }

  const canvas = document.createElement('canvas');
  canvas.className = 'backdrop photo';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${team.name}, all together${mvp ? `, with ${team.players[mvp].name} ${lift.said}` : ''}${ceremony ? `, behind a banner that says ${ceremony.banner}` : ''}`);
  [canvas.width, canvas.height] = [people.w, people.h];
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#6F8A4A';
  c.fillRect(0, 0, people.w, people.h);
  // Drawn on their own first, since painting pixels straight in would rub out the park.
  const cut = document.createElement('canvas');
  [cut.width, cut.height] = [people.w, people.h];
  people.to(cut.getContext('2d')!);
  c.drawImage(cut, 0, 0);
  const worker = new ParkWorker();
  worker.onmessage = async ({ data: p }: MessageEvent<ParkPicture>) => {
    worker.terminate();
    await document.fonts.load("8px 'Press Start 2P'");
    c.putImageData(new ImageData(p.data, p.w, p.h), 0, 0);
    c.fillStyle = '#181A2C61';
    for (const [n, y, gap, by] of [[back.length, 11, 3.3, 0], [front.length, 7.5, 3.4, shift]])
      for (let i = 0; i < n; i++) {
        const at = project(across(n, i, gap) + by, y, 0, BATTING);
        c.beginPath();
        c.ellipse(at.x * people.d, at.y * people.d, at.scale * 1.5 * people.d, at.scale * 0.35 * people.d, 0, 0, Math.PI * 2);
        c.fill();
      }
    c.drawImage(cut, 0, 0);
    if (ceremony) {
      let size = Math.floor(flag.h * 0.5 * people.d);
      const fits = () => ((c.font = `${size}px 'Press Start 2P'`), c.measureText(ceremony.banner).width < (flag.w - 8) * people.d);
      while (!fits()) size--;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#F6F2E8';
      c.fillText(ceremony.banner, (flag.x + flag.w / 2) * people.d, (flag.y + flag.h / 2 + 0.4) * people.d);
    }
    canvas.dataset.ready = 'true';
    onReady();
  };
  // The mascot is with everyone else today.
  worker.postMessage({ id: 1, size: { ...stage }, venue: s.venue, ground: groundAt(s.venue, s.ground), mascot: null } satisfies ParkOrder);
  return canvas;
}
