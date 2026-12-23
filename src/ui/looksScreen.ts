import looks from '../../data/looks.json';
import { looksText, setLook, chosenLooks } from '../state/looks';
import { asDescribed, lookOf, type Described } from './art/people';
import { portrait } from './careerScreens';
import { h } from './dom';
import { big, col, radios, screen, small } from './screens';
import { text } from './words';

const words = text.looks;
type Extra = (typeof EXTRAS)[number];
const EXTRAS = ['cap', 'beard', 'glasses', 'trousers'] as const;

async function copy(what: string) {
  try {
    await navigator.clipboard.writeText(what);
  } catch {
    // Older phones, and pages opened from a message
    const box = h('textarea', { class: 'spoken', readonly: true });
    box.value = what;
    document.body.append(box);
    box.select();
    const done = document.execCommand('copy');
    box.remove();
    if (!done) throw new Error('Could not copy');
  }
}

/** Set how each of the squad looks. Whoever has not been set keeps the look in the data. */
export function looksScreen(team: string, players: { id: string; name: string }[], o: { onDone(): void }) {
  let at = 0;
  const who = h('h2', {});
  const figure = h('div', { class: 'figure' });
  const body = col();
  const say = h('p', { class: 'problem', role: 'status' });
  const set = (change: Partial<Described>) => {
    const { id } = players[at];
    setLook(id, { ...asDescribed(lookOf(id)), ...change });
    draw();
  };
  const swatches = (label: string, colours: Record<string, string>, names: Record<string, string>, now: string, pick: (id: string) => void) =>
    h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': label }, ...Object.entries(colours).map(([id, colour]) => {
      const el = h('button', { class: 'choice', role: 'radio', 'aria-checked': `${id === now}`, 'aria-label': names[id], onclick: () => pick(id) });
      el.style.background = colour;
      return el;
    }));
  const reset = small(words.reset, () => (setLook(players[at].id, null), draw()));
  const copies = small(words.copy, () =>
    void copy(looksText(players)).then(() => (say.textContent = words.copied), () => (say.textContent = words.failed)));
  const draw = () => {
    const { id, name } = players[at];
    const look = lookOf(id);
    const now = asDescribed(look);
    const mine = chosenLooks();
    who.textContent = name;
    figure.replaceChildren(portrait(team, id));
    const row = (label: string, el: HTMLElement) => h('div', { class: 'line' }, h('span', {}, label), el);
    const styles = looks.styles.map((s) => ({ id: s, name: words.styles[s as keyof typeof words.styles] }));
    const has = (x: Extra) => now.accessories.includes(x);
    body.replaceChildren(
      row(words.skin, swatches(words.skin, looks.skin, words.skins, look.skin, (skin) => set({ skin }))),
      row(words.hair, swatches(words.hair, looks.hair, words.hairs, look.hair, (hair) => set({ hair }))),
      row(words.style, radios(words.style, 'styles', styles, styles.find((s) => s.id === look.style)!, (s) => set({ style: s.id }))),
      row(words.wears, h('div', { class: 'extras' }, ...EXTRAS.map((x) =>
        h('button', { class: 'choice', 'aria-pressed': `${has(x)}`, onclick: () => set({ accessories: has(x) ? now.accessories.filter((a) => a !== x) : [...now.accessories, x] }) }, words.extras[x])))),
      say,
    );
    say.textContent = '';
    reset.disabled = !mine[id];
    copies.disabled = !players.some((p) => mine[p.id]);
  };
  const turn = (by: number, label: string, sign: string) => {
    const b = small(sign, () => ((at = (at + by + players.length) % players.length), draw()));
    b.setAttribute('aria-label', label);
    return b;
  };
  draw();
  return screen(
    'starter looks',
    h('div', { class: 'top' }, h('h1', {}, words.title), big(words.done, o.onDone)),
    h('div', { class: 'who' }, figure, h('div', { class: 'whose' }, turn(-1, words.before, '<'), who, turn(1, words.after, '>'))),
    h('div', { class: 'col' }, body, h('div', { class: 'row' }, reset, copies)),
  );
}
