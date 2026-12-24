import { ruleOf, type Asked } from '../sim/ruleQuestions';
import { isCalm } from '../state/settings';
import { h } from './dom';
import { drawPlay } from './ruleArt';
import { big, col, screen, small } from './screens';
import { put } from './seasonWords';
import { sound } from './Sound';
import { text } from './words';

const words = text.call;
/** The captain draws a play and asks what the umpire should say. Nothing is lost by getting it wrong, or by not playing. */
export function callScreen(questions: Asked[], o: { /** Looks a rule up, then comes back here. */ onRule(n: string, back: HTMLElement): void; onAnswer(q: Asked, right: boolean): void; /** What to say at the end, once every answer is in. */ onResult(right: number): string; onDone(): void }) {
  let at = 0;
  let right = 0;
  const board = h('div', { class: 'call-play' });
  const side = col();
  const count = h('p', { class: 'blurb' });
  const ask = () => {
    const q = questions[at];
    board.replaceChildren(drawPlay({ ...q.play!, moving: !isCalm() }, words.drawing));
    count.textContent = put(words.asks, { n: `${at + 1}`, of: `${questions.length}` });
    side.replaceChildren(
      h('div', { class: 'card' }, h('p', {}, q.ask)),
      ...q.answers.map((a) => small(a, () => answer(q, a))),
    );
  };
  const answer = (q: Asked, a: string) => {
    const good = a === q.right;
    if (good) right++;
    at++;
    sound.play(good ? 'run' : 'drop');
    o.onAnswer(q, good);
    const last = at === questions.length;
    if (last) count.textContent = o.onResult(right);
    side.replaceChildren(
      h('div', { class: 'card', role: 'status' }, h('h2', { class: good ? 'good' : '' }, good ? words.right : put(words.wrong, { answer: q.right })), h('p', {}, q.why)),
      h('div', { class: 'pair' }, small(put(words.rule, { n: ruleOf(q).n.split(' ')[0] }), () => o.onRule(q.rule, el)), big(last ? words.done : words.next, () => (last ? o.onDone() : ask()))),
    );
  };
  ask();
  const el = screen('board call-it', h('div', { class: 'top' }, h('h1', {}, words.title), count, small(words.skip, o.onDone)), h('div', { class: 'split' }, board, side));
  return el;
}
