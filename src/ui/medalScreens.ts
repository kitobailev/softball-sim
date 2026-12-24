import { kitOf } from '../sim/edition';
import { mvpOf, ourSide } from '../sim/facts';
import type { MatchState } from '../sim/match';
import { awardBy, type MedalList } from '../sim/medals';
import { isCalm } from '../state/settings';
import { hash } from './art/paint';
import { cupPictures, type Ceremony } from './art/teamPhoto';
import { h } from './dom';
import { big, placed, screen, small } from './screens';
import { honourText, type Honour } from './seasonScreens';
import { put } from './seasonWords';
import { sound } from './Sound';
import { text } from './words';

const words = text.medals;
/** Whoever was MVP in the final gets to lift the cup. It waits for a tap. */
export function cupScreen(match: MatchState, ceremony: Ceremony, o: { onDone(): void; onSkip(): void }) {
  const side = ourSide(match);
  const who = mvpOf(match, side) ?? match.teams[side].batting[0];
  const { before, after, ready } = cupPictures(match, ceremony);
  const say = h('p', {}, put(words.ready, { name: match.teams[side].players[who].name }));
  const button = big(words.lift, () => {
    // Nobody lifts it in front of an empty park. If the pictures never come, it still goes up.
    button.disabled = true;
    void Promise.race([ready, new Promise((r) => setTimeout(r, 12_000))]).then(lift);
  });
  const lift = () => {
    el.classList.add('up');
    sound.play('beamer');
    sound.play('cheer');
    say.textContent = words.cheers;
    if (!isCalm()) after.after(confetti([kitOf(match.teams[side].id).sleeves, '#FFD75E', '#F6F2E8', kitOf(match.teams[side].id).shoulders]));
    button.replaceWith(big(words.photo, o.onDone));
  };
  const el = placed('singalong', 'home split cup scenic', before, after, h('div', {}), h('div', { class: 'card' }, h('h1', {}, ceremony.banner), say, button, small(text.after.home, o.onSkip)));
  return el;
}
function confetti(colours: string[]) {
  return h('div', { class: 'confetti', 'aria-hidden': 'true' }, ...Array.from({ length: 40 }, (_, i) =>
    h('i', { style: `left: ${Math.round(hash(i, 1) * 100)}%; background: ${colours[i % colours.length]}; animation-delay: ${(-hash(i, 2) * 3).toFixed(2)}s; animation-duration: ${(2.4 + hash(i, 3) * 1.8).toFixed(2)}s` })));
}

const shared = (names: string[]) => (names.length < 3 ? names.join(' and ') : `${names[0]} and ${names.length - 1} more`);
/** One season's medals, and everything the team has won. */
export function medalsScreen(list: MedalList, honours: Honour[], o: { label: string; /** Whether they have the medal for knowing the rules. */ ruleBook?: boolean; onDone(): void }) {
  const won = honours.slice(-1);
  return screen(
    'board medals',
    h('div', { class: 'top' }, h('h1', {}, put(words.title, { n: `${list.number}` })), big(o.label, o.onDone)),
    h('div', { class: 'faces' }, ...list.medals.map((m) => {
      const { name, said } = awardBy(m.id);
      return h('div', { class: 'choice cell' }, h('small', {}, name), h('b', {}, shared(m.names)), h('span', {}, put(said, { n: `${m.n}` })));
    })),
    (won.length > 0 || o.ruleBook) && h('p', { class: 'cabinet' }, [...won.map((x) => `${put(words.season, { n: `${x.number}` })}: ${honourText(x)}`), ...(o.ruleBook ? [text.rules.medal] : [])].join('. ')),
  );
}
