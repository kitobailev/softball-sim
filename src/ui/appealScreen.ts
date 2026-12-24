import { reasonsFor, type Appeal, type UmpireCall } from '../sim/appeals';
import { h } from './dom';
import { big, screen, small } from './screens';
import { put } from './seasonWords';
import { sound } from './Sound';
import { text } from './words';

const words = text.appeal;
/** The umpire has called something. Play on with one tap, or say what is wrong with it. */
export function appealScreen(o: { call: UmpireCall; seed: number; words: Record<string, string>; onAnswer(reason: string | null): Appeal | null; onRule(): void; onDone(appealed: boolean): void }) {
  const { call } = o;
  const say = (line: string) => put(line, o.words);
  const card = h('div', { class: 'card', role: 'status' });
  const buttons = h('div', { class: 'answers' });
  const playOn = () => {
    o.onAnswer(null);
    o.onDone(false);
  };
  const appeal = (reason: string) => {
    const result = o.onAnswer(reason)!;
    sound.play(result === 'right' ? 'run' : 'drop');
    const [title, line] = words.results[result];
    card.replaceChildren(h('h1', {}, title), h('p', {}, line), h('p', { class: 'blurb' }, call.why));
    buttons.className = 'answers';
    buttons.replaceChildren(small(put(text.call.rule, { n: call.rule }), o.onRule), big(words.done, () => o.onDone(true)));
  };
  const ask = () => {
    card.replaceChildren(h('h1', {}, put(words.umpire, { call: say(call.call) })), h('p', {}, words.why));
    buttons.className = 'answers three';
    buttons.replaceChildren(...reasonsFor(call, o.seed).map((r) => small(say(r), () => appeal(r))), big(words.never, playOn));
  };
  card.append(h('h1', {}, words.title), h('p', {}, say(call.text)), h('p', { class: 'said' }, put(words.umpire, { call: say(call.call) })));
  buttons.append(small(words.appeal, ask), big(words.on, playOn));
  return screen('paused ask event asking appeal scenic', card, buttons);
}
