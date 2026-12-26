import type { Daily, DailyBook } from '../sim/daily';
import { PARKS } from '../sim/config';
import { teamBy } from '../sim/teams';
import { describe, inARow, shortDay } from './dailyWords';
import { h } from './dom';
import { drawPlay } from './ruleArt';
import { big, placed, small } from './screens';
import { put } from './seasonWords';
import { text } from './words';

const words = text.daily;
/** What today's is, or how it went. */
export function dailyScreen(o: { daily: Daily; book: DailyBook | null; /** The streak before today, for someone who has yet to start. */ before: number; /** How a practice go has just gone. */ practised?: boolean; onGo(): void; onPractise(): void; onShare(say: (what: string) => void): void; onBack(): void }) {
  const { daily: d, book } = o;
  const { situation: s } = d;
  const result = book?.result;
  const said = h('p', { class: 'said', role: 'status' });
  const on = s.on.flatMap((x, i) => (x ? [i + 1] : []));
  const marks = result && h('p', { class: 'marks' }, ...result.went.map((ok) => h('i', { class: ok ? 'did' : 'not', role: 'img', 'aria-label': ok ? words.marks.good : words.marks.bad })));
  const streak = book ? book.streak : o.before;
  return placed('office',
    'board daily',
    h('div', { class: 'top' }, h('h1', {}, result ? words[result.did ? 'did' : 'didNot'].title : words.title), h('p', {}, shortDay(d.day))),
    h('div', { class: 'ways' },
      h('div', { class: 'where' }, drawPlay({ on }, describe(s)), h('p', {}, put(words.where, { opponent: teamBy(d.opponent)!.name, park: PARKS.find((p) => p.id === d.venue)!.name }))),
      h('div', { class: 'col' },
        h('p', { class: 'task' }, describe(s)),
        marks,
        h('p', {}, o.practised !== undefined ? words.practised[o.practised ? 'did' : 'didNot'] : result ? words[result.did ? 'did' : 'didNot'].more : book ? words.halfway : words.once),
        streak > 0 && h('p', { class: 'streak' }, book ? inARow(book.streak) : put(words.streak.keep, { days: inARow(streak) })),
        result && h('p', { class: 'next' }, words.next),
        said,
      ),
    ),
    h('div', { class: result ? 'pair three' : 'pair' },
      small(result ? 'Home' : 'Back', o.onBack),
      ...(result ? [small(words.practise, o.onPractise), big(words.share, () => o.onShare((what) => (said.textContent = what)))] : [big(book ? 'Carry on' : words.go, o.onGo)]),
    ),
  );
}
