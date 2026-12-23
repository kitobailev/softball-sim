import looks from '../../data/looks.json';
import { looksText, setLook, chosenLooks } from '../state/looks';
import { kitOf } from '../sim/edition';
import { asDescribed, capColours, lookOf, type Described } from './art/people';
import { h } from './dom';
import { big, col, radios, screen, small } from './screens';
import { turntable } from './turntable';
import { text } from './words';

const words = text.looks;
type Extra = keyof typeof words.extras;
const PAGES = [{ id: 'face', name: words.pages.face }, { id: 'kit', name: words.pages.kit }];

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

/** Set how each of the squad looks, or just one person. Whoever has not been set keeps the look in the data. */
export function looksScreen(team: string, players: { id: string; name: string }[], o: { calm: boolean; onDone(): void }) {
  const alone = players.length === 1;
  const kit = kitOf(team);
  let at = 0;
  let page = PAGES[0];
  const who = h('h2', {});
  const table = turntable({ calm: o.calm, label: words.drag });
  const body = h('div', { class: 'design' });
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
    who.textContent = name;
    table.dress(kit, look);
    const row = (label: string, el: HTMLElement) => h('div', { class: 'line' }, h('span', {}, label), el);
    const styles = looks.styles.map((s) => ({ id: s, name: words.styles[s as keyof typeof words.styles] }));
    const wears = (...list: Extra[]) => h('div', { class: 'extras' }, ...list.map((x) => {
      const has = now.accessories.includes(x);
      return h('button', { class: 'choice', 'aria-pressed': `${has}`, onclick: () => set({ accessories: has ? now.accessories.filter((a) => a !== x) : [...now.accessories, x] }) }, words.extras[x]);
    }));
    const tall = looks.heights.steps.reduce((best, x) => (Math.abs(x - look.height) < Math.abs(best - look.height) ? x : best));
    const colours = capColours(kit);
    body.replaceChildren(...(page.id === 'face'
      ? [
          row(words.skin, swatches(words.skin, looks.skin, words.skins, look.skin, (skin) => set({ skin }))),
          row(words.hair, swatches(words.hair, looks.hair, words.hairs, look.hair, (hair) => set({ hair }))),
          row(words.style, radios(words.style, 'styles', styles, styles.find((s) => s.id === look.style)!, (s) => set({ style: s.id }))),
          row(words.wears, wears('beard', 'glasses')),
        ]
      : [
          row(words.height, h('div', { class: 'heights', role: 'radiogroup', 'aria-label': words.height }, ...looks.heights.steps.map((x, i) => {
            const mark = h('i');
            mark.style.height = `${30 + i * 15}%`;
            return h('button', { class: 'choice', role: 'radio', 'aria-checked': `${x === tall}`, 'aria-label': words.heights[i], onclick: () => set({ height: x }) }, mark);
          }))),
          row(words.kit, wears('cap', 'trousers')),
          look.cap ? row(words.capColour, swatches(words.capColour, colours, words.caps, look.capColour && look.capColour in colours ? look.capColour : 'team', (cap) => set({ cap }))) : null,
        ]).filter((x) => x !== null));
    say.textContent = '';
    const mine = chosenLooks();
    reset.disabled = !mine[id];
    copies.disabled = !looksText(players);
  };
  const button = (label: string, sign: string, run: () => void) => {
    const b = small(sign, run);
    b.setAttribute('aria-label', label);
    return b;
  };
  const move = (by: number, label: string, sign: string) => button(label, sign, () => ((at = (at + by + players.length) % players.length), draw()));
  draw();
  table.spin();
  return screen(
    'starter looks',
    h('div', { class: 'top' }, h('h1', {}, alone ? words.one : words.title), big(words.done, o.onDone)),
    h('div', { class: 'who' },
      h('div', { class: 'round' }, button(words.left, '\u21BA', () => table.turn(-1)), table.el, button(words.right, '\u21BB', () => table.turn(1))),
      alone ? who : h('div', { class: 'whose' }, move(-1, words.before, '<'), who, move(1, words.after, '>'))),
    col(radios(words.title, 'tabs', PAGES, page, (p) => ((page = p), draw())), body, say, h('div', { class: 'row' }, reset, alone ? null : copies)),
  );
}
