import { groundAt } from '../../sim/config';
import { mascotOf, kitOf } from '../../sim/edition';
import { mvpOf, ourSide } from '../../sim/facts';
import type { MatchState } from '../../sim/match';
import { costumeKit } from '../../sim/prep';
import { BATTING, project, stage } from '../view';
import { Brush, hash } from './paint';
import type { ParkOrder, ParkPicture } from './parkWorker';
import ParkWorker from './parkWorker?worker';
import { drawArty, drawPerson, lookOf, POSES, type PersonPose } from './people';

/** The most people who fit across the picture, back row then front. */
const ROWS = [7, 6];
/** Everyone who did something in the match, starting with those still on at the end. */
function whoPlayed(s: MatchState) {
  const team = s.teams[ourSide(s)];
  const seen = new Set(s.log.flatMap((e) => [e.batter, e.fielder, e.pitcher]));
  return [...team.batting, ...team.bench.filter((id) => seen.has(id))].slice(0, ROWS[0] + ROWS[1]);
}

/** The whole team after a match, with the MVP lifted up. The park fills in behind them a moment later. */
export function teamPhoto(s: MatchState, onReady: () => void = () => {}): HTMLCanvasElement {
  const team = s.teams[ourSide(s)];
  const kit = costumeKit(s.costume) ?? kitOf(team.id);
  const mvp = mvpOf(s, ourSide(s));
  const others = whoPlayed(s).filter((id) => id !== mvp);
  const people = new Brush(stage.width, stage.height, stage.detail);
  const figure = (id: string, pose: PersonPose, x: number, y: number, z = 0) => {
    const p = project(x, y, z, BATTING);
    drawPerson(people, p.x, p.y, p.scale, { ...POSES[pose], glove: false }, kit, lookOf(id));
  };
  // Two people in the middle of the back row do the lifting.
  const back = others.slice(0, Math.min(ROWS[0] - 1, Math.ceil(others.length / 2)));
  const front = others.slice(back.length);
  const across = (n: number, i: number, gap: number) => (i - (n - 1) / 2) * gap;
  // Nobody stands right behind anyone else. The mascot evens it up.
  const shift = front.length % 2 === back.length % 2 ? -1.7 : 0;
  if (mvp) figure(mvp, 'cheer', 0, 11.5, 3.3);
  back.forEach((id, i) => {
    const x = across(back.length, i, 3.3);
    figure(id, Math.abs(x) < 3 ? 'reach' : hash(i, s.log.length) > 0.55 ? 'cheer' : 'stand', x, 11);
  });
  front.forEach((id, i) => figure(id, 'crouch', across(front.length, i, 3.4) + shift, 7.5));
  if (mascotOf(team.id) === 'arty') {
    const p = project(across(front.length, front.length, 3.4) + shift + 0.4, 7, 0, BATTING);
    drawArty(people, p.x, p.y, p.scale * 1.5);
  }

  const canvas = document.createElement('canvas');
  canvas.className = 'backdrop photo';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${team.name}, all together${mvp ? `, with ${team.players[mvp].name} lifted up` : ''}`);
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
  worker.onmessage = ({ data: p }: MessageEvent<ParkPicture>) => {
    worker.terminate();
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
    canvas.dataset.ready = 'true';
    onReady();
  };
  // The mascot is with everyone else today.
  worker.postMessage({ id: 1, size: { ...stage }, venue: s.venue, ground: groundAt(s.venue, s.ground), mascot: null } satisfies ParkOrder);
  return canvas;
}
