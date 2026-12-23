import { kitOf } from '../sim/edition';
import { mvpOf, ourSide } from '../sim/facts';
import type { MatchState } from '../sim/match';
import { awardBy, type MedalList } from '../sim/medals';
import { isCalm } from '../state/settings';
import { Brush, hash } from './art/paint';
import { drawPerson, lookOf, POSES, type PersonPose } from './art/people';
import { drawCup, type Ceremony } from './art/teamPhoto';
import { h } from './dom';
import { big, placed, screen, small } from './screens';
import { honourText, type Honour } from './seasonScreens';
import { put } from './seasonWords';
import { sound } from './Sound';
import { text } from './words';

const words = text.medals;
const picture = (cls: string, w: number, h2: number, draw: (b: Brush) => void) => {
  const b = new Brush(w, h2, 2);
  draw(b);
  b.outline();
  const canvas = h('canvas', { class: cls, 'aria-hidden': 'true' });
  [canvas.width, canvas.height] = [b.w, b.h];
  b.to(canvas.getContext('2d')!);
  return canvas;
};
/** Whoever was MVP in the final gets to lift the cup. It waits for a tap. */
export function cupScreen(match: MatchState, ceremony: Ceremony, o: { onDone(): void; onSkip(): void }) {
  const side = ourSide(match);
  const who = mvpOf(match, side) ?? match.teams[side].batting[0];
  const person = (pose: PersonPose) => picture(`lifter ${pose}`, 100, 150, (b) => drawPerson(b, 50, 146, 16, { ...POSES[pose], glove: false }, kitOf(match.teams[side].id), lookOf(who)));
  const say = h('p', {}, put(words.ready, { name: match.teams[side].players[who].name }));
  const button = big(words.lift, () => {
    el.classList.add('up');
    sound.play('beamer');
    sound.play('cheer');
    say.textContent = words.cheers;
    if (!isCalm()) el.prepend(confetti([kitOf(match.teams[side].id).sleeves, '#FFD75E', '#F6F2E8', kitOf(match.teams[side].id).shoulders]));
    button.replaceWith(big(words.photo, o.onDone));
  });
  const el = placed('singalong', 'home split cup scenic', h('div', { class: 'plinth' }, person('stand'), person('reach'), picture('trophy', 60, 64, (b) => drawCup(b, 30, 62, 28))), h('div', { class: 'card' }, h('h1', {}, ceremony.banner), say, button, small(text.after.home, o.onSkip)));
  return el;
}
function confetti(colours: string[]) {
  return h('div', { class: 'confetti', 'aria-hidden': 'true' }, ...Array.from({ length: 40 }, (_, i) =>
    h('i', { style: `left: ${Math.round(hash(i, 1) * 100)}%; background: ${colours[i % colours.length]}; animation-delay: ${(-hash(i, 2) * 3).toFixed(2)}s; animation-duration: ${(2.4 + hash(i, 3) * 1.8).toFixed(2)}s` })));
}

const shared = (names: string[]) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`);
/** One season's medals, and everything the team has won. */
export function medalsScreen(list: MedalList, honours: Honour[], o: { label: string; onDone(): void }) {
  const won = [...honours].reverse().slice(0, 2);
  return screen(
    'board medals',
    h('div', { class: 'top' }, h('h1', {}, put(words.title, { n: `${list.number}` })), big(o.label, o.onDone)),
    h('div', { class: 'faces' }, ...list.medals.map((m) => {
      const { name, said } = awardBy(m.id);
      return h('div', { class: 'choice cell' }, h('small', {}, name), h('b', {}, shared(m.names)), h('span', {}, put(said, { n: `${m.n}` })));
    })),
    won.length > 0 && h('p', { class: 'cabinet' }, won.map((x) => `${put(words.season, { n: `${x.number}` })}: ${honourText(x)}`).join('. ')),
  );
}
