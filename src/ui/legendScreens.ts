import { kitOf } from '../sim/edition';
import { legendsOf, reasonFor, type Legend, type LegendBook } from '../sim/legends';
import { us } from '../state/team';
import { Brush } from './art/paint';
import { drawPerson, lookOf, POSES } from './art/people';
import { backdrop } from './art/places';
import { h } from './dom';
import { big, placed, screen, small } from './screens';
import { put } from './seasonWords';
import { sound } from './Sound';
import { text } from './words';

const words = text.legends;
/** Drawn large, waving. */
function figure(id: string) {
  const b = new Brush(110, 140, 2);
  drawPerson(b, 55, 134, 16, { ...POSES.cheer, glove: false }, kitOf(us()), lookOf(id));
  b.outline();
  const canvas = h('canvas', { class: 'figure', 'aria-hidden': 'true' });
  [canvas.width, canvas.height] = [b.w, b.h];
  b.to(canvas.getContext('2d')!);
  return canvas;
}
/** Someone the team used to play with walks in. The league's own MVP gets the grandest entrance. */
export function legendScreen(legend: Legend, onDone: () => void) {
  const [season] = legend.leagueMvp;
  if (season) sound.play('win');
  else sound.play('cheer');
  return placed(
    'pub',
    `home split legend${season ? ' grand' : ''}`,
    backdrop('pub'),
    season ? h('div', { class: 'rays' }) : null,
    figure(legend.id),
    h('div', { class: 'card' },
      h('p', {}, words.welcome),
      h('h1', {}, put(words.back, { name: legend.name })),
      season ? h('p', {}, h('b', {}, put(words.mvp, { season: `${season}` }))) : null,
      h('p', {}, h('b', {}, legend.trait.name), `. ${legend.trait.description}.`),
      h('p', {}, words.offer),
      big(words.carry, onDone),
    ),
  );
}

/** Everyone who might come back, and what would bring them. */
export function oldFacesScreen(team: string, book: LegendBook, onBack: () => void) {
  return screen(
    'board old-faces',
    h('div', { class: 'top' }, h('h1', {}, words.list), small('Back', onBack)),
    h('div', { class: 'faces' }, ...legendsOf(team).map((l) => {
      const met = book.met.includes(l.id);
      return h('div', { class: `choice cell${met ? '' : ' away'}` }, h('b', {}, met ? l.name : words.locked), h('span', {}, met ? l.trait.name : reasonFor(team, l.unlock)));
    })),
  );
}
