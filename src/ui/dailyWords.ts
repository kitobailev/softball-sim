import type { DailyBook, Situation } from '../sim/daily';
import { put } from './seasonWords';
import { text } from './words';

const words = text.daily;
const count = (n: number) => words.numbers[n] ?? `${n}`;
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** All of it in a sentence, such as "Bases loaded, two out, four to win." */
export function describe({ kind, outs, on, n, of }: Situation) {
  const start = `${words.on[on.join('') as keyof typeof words.on]}, ${words.outs[outs]}`;
  return capital(put(words.sentence[kind], { start, n: count(n), of: count(of ?? 0) }));
}
/** The same as two lines, to go over the pitch. */
export const shout = ({ kind, outs, on, n, of }: Situation): [string, string] => [capital(put(words.goal[kind], { n: count(n), of: count(of ?? 0) })), capital(`${words.on[on.join('') as keyof typeof words.on]}, ${words.outs[outs]}`)];
/** What is still wanted, for the line above the batter. */
export function stillToDo(s: Situation, now: { ahead: number; out: number; faced: number }) {
  if (s.kind === 'win') return put(words.left.win, { n: count(1 - now.ahead) });
  if (s.kind === 'hold') return put(words.left.hold, { n: count(now.ahead) });
  const [n, of] = [s.n - (now.out - s.outs), s.of! - now.faced];
  return put(words.left.outs, { n: count(n), of: count(of) });
}
export const inARow = (n: number) => put(n === 1 ? words.streak.one : words.streak.many, { n: `${n}` });
export const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
/** Says nothing about what today's is. */
export const toTell = (b: DailyBook) => [put(words.tell, { game: text.title, day: shortDay(b.day) }), `${b.result!.did ? words.did.short : words.didNot.short} ${b.result!.went.map((ok) => (ok ? '\u2705' : '\u274C')).join('')}`, ...(b.streak > 1 ? [inARow(b.streak)] : []), text.site.address].join('\n');
