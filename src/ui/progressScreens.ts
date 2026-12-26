import type { Backup, Contents, Problem } from '../state/backup';
import { h } from './dom';
import { isApple } from './phone';
import { big, screen, small } from './screens';
import { put } from './seasonWords';
import { text } from './words';

const words = text.progress;
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
/** What someone has done, a line for each thing there is. */
function lines(c: Contents): [string, string][] {
  const { season: s } = c;
  const many = (n: number, [one, more]: string[]) => put(n === 1 ? one : more, { n: `${n}` });
  return ([
    [words.team, c.team],
    s && [words.season, s.week ? put(words.week, { n: `${s.number}`, week: `${s.week}` }) : put(words.over, { n: `${s.number}` })],
    c.career && [words.career, c.career],
    [words.played, many(c.matches, words.matches)],
    (c.album || c.medals) && [words.kept, [c.album && many(c.album, words.album), c.medals && many(c.medals, words.medals)].filter(Boolean).join(', ')],
    (c.legends || c.looks) && [words.squad, [c.legends && many(c.legends, words.legends), c.looks && many(c.looks, words.looks)].filter(Boolean).join(', ')],
    c.others.length && [words.others, c.others.slice(0, 2).join(', ') + (c.others.length > 2 ? put(words.more, { n: `${c.others.length - 2}` }) : '')],
  ] as ([string, string] | 0 | null | '')[]).filter((x): x is [string, string] => !!x);
}
const list = (title: string, c: Contents, note?: string) => h('div', { class: 'card holds' }, h('h2', {}, title, note && h('small', {}, note)), h('dl', {}, ...lines(c).flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])));

/** Says how something went, under the buttons. */
export type Say = (what: string) => void;
export function progressScreen(o: { now: Contents; news?: string; onSave(say: Say): void; onCopy(say: Say): void; onFile(file: File, say: Say): void; onPaste(say: Say): void; /** Left out if it is on the home screen already. */ onHomeScreen?(): void; /** If a backup has just been put back. */ onUndo?(): void; onBack(): void }) {
  const said = h('p', { class: 'said', role: 'status' }, o.news ?? words.note);
  const say: Say = (what) => (said.textContent = what);
  const pick = h('input', { type: 'file', accept: '.txt,text/plain', hidden: true, 'aria-label': words.open });
  pick.addEventListener('change', () => {
    const [file] = pick.files ?? [];
    pick.value = '';
    if (file) o.onFile(file, say);
  });
  return screen(
    'board progress',
    h('div', { class: 'top' }, h('h1', {}, words.title), o.onUndo && small(words.undo, o.onUndo), o.onHomeScreen && small(words.homeScreen, o.onHomeScreen), big('Done', o.onBack)),
    h('div', { class: 'ways' },
      list(words.here, o.now),
      h('div', { class: 'col' },
        h('h2', {}, words.keep),
        h('div', { class: 'pair' }, small(words.save, () => o.onSave(say)), small(words.copy, () => o.onCopy(say))),
        h('h2', {}, words.bring),
        h('div', { class: 'pair' }, small(words.open, () => pick.click()), small(words.paste, () => o.onPaste(say))),
        said,
        pick,
      ),
    ),
  );
}

/** What is in a backup beside what is here. Nothing is replaced without saying so. */
export function restoreScreen(o: { back: Backup; theirs: Contents; now: Contents; /** Nothing here to lose. */ empty: boolean; onYes(): void; onNo(): void }) {
  return screen(
    'board progress',
    h('div', { class: 'top' }, h('h1', {}, words.ask)),
    h('div', { class: 'ways even' }, list(words.inIt, o.theirs, put(words.made, { day: day(o.back.made) })), o.empty ? h('div', { class: 'card' }, h('p', {}, words.nothingHere)) : list(words.here, o.now)),
    h('p', { class: 'said' }, o.empty ? '' : words.replaces),
    h('div', { class: 'pair' }, small(words.no, o.onNo), big(words.yes, o.onYes)),
  );
}

/** For phones that will not hand over what was copied. */
export function pasteScreen(o: { onDone(what: string): void; onBack(): void }) {
  const box = h('textarea', { 'aria-label': words.pasteHere, placeholder: words.pasteHere, spellcheck: 'false', autocomplete: 'off' });
  return screen('board progress', h('div', { class: 'top' }, h('h1', {}, words.paste)), box, h('div', { class: 'pair' }, small('Back', o.onBack), big(words.use, () => o.onDone(box.value))));
}
export const problem = (what: Problem) => words.problems[what];

/** How to put the game on the home screen, for the phone it is on. */
export function homeScreenScreen(o: { /** Something is saved here that an iPhone would leave behind. */ carry: boolean; onCopy(say: Say): void; /** Where the browser can do it for them. */ onAdd?(): void; onDone(): void }) {
  const apple = isApple();
  const why = h('p', { role: 'status' }, apple ? words.whyApple : words.why);
  const steps = apple ? [...(o.carry ? [words.steps.copy] : []), ...words.steps.apple, ...(o.carry ? [words.steps.bring] : [])] : o.onAdd ? [] : words.steps.android;
  return screen(
    'board progress',
    h('div', { class: 'top' }, h('h1', {}, words.addTitle)),
    why,
    steps.length > 0 && h('ol', { class: 'steps card' }, ...steps.map((s) => h('li', {}, s))),
    h('div', { class: 'pair' },
      ...(o.onAdd ? [small(words.later, o.onDone), big(words.add, o.onAdd)]
        : apple && o.carry ? [small(words.close, o.onDone), big(words.copyMine, () => o.onCopy((x) => (why.textContent = x)))]
        : [big(words.close, o.onDone)]),
    ),
  );
}

/** The first time it opens from an iPhone's home screen, where it knows nothing of what was done in Safari. */
export function arrivedScreen(o: { onPaste(say: Say): void; onFresh(): void }) {
  const say = h('p', { class: 'said', role: 'status' }, words.arrivedHow);
  return screen('board progress', h('div', { class: 'top' }, h('h1', {}, words.arrived)), h('p', {}, words.arrivedWhy), say, h('div', { class: 'pair' }, small(words.fresh, o.onFresh), big(words.pasteMine, () => o.onPaste((x) => (say.textContent = x)))));
}
