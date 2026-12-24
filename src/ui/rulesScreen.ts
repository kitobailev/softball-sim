import { pageOf, ruleBy, rulebook, search, SECTIONS, type Rule } from '../sim/rulebook';
import { h } from './dom';
import { picture } from './ruleArt';
import { big, screen } from './screens';
import { put } from './seasonWords';
import { text } from './words';

const words = text.rules;
/** One rule in full: its number, what it says, and where the game is different. */
export function ruleCard(rule: Rule, withPicture = true) {
  return h('article', { class: 'rule', 'data-rule': rule.n, tabindex: '-1' },
    h('b', { class: 'number' }, rule.n),
    h('div', {},
      h('p', {}, rule.text),
      rule.points && h('ul', {}, ...rule.points.map((p) => h('li', {}, p))),
      rule.also && h('p', {}, rule.also),
      rule.game && h('p', { class: 'in-game' }, h('b', {}, words.game), ` ${rule.game}`),
      withPicture && rule.picture && picture(rule.picture)),
  );
}

/** The whole rule book. at opens it on one rule. */
export function rulesScreen(o: { at?: string; onBack(): void }) {
  let section = (o.at && ruleBy(o.at)?.section) || SECTIONS[0];
  const page = h('div', { class: 'rules-page' });
  const tabs = h('div', { class: 'rules-tabs', role: 'tablist', 'aria-label': words.sections });
  const box = h('input', { type: 'search', placeholder: words.search, 'aria-label': words.search, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search' });
  const source = () => {
    const pages = [...new Set(section.rules.map(pageOf))];
    return h('p', { class: 'source' }, `${put(words.source, { read: rulebook.read })} `, ...pages.flatMap((p, i) => [i ? ', ' : '', h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer' }, p.name)]), '.');
  };
  const draw = () => {
    const found = box.value.trim() ? search(box.value) : null;
    tabs.replaceChildren(...SECTIONS.map((s) => h('button', { class: 'choice', role: 'tab', 'aria-selected': String(!found && s === section), onclick: () => {
      section = s;
      box.value = '';
      draw();
    } }, s.name)));
    if (!found) page.replaceChildren(h('h2', {}, section.name), ...section.rules.map((r) => ruleCard(r)), source());
    else page.replaceChildren(h('h2', { role: 'status' }, found.length === 1 ? words.foundOne : put(found.length ? words.found : words.none, { n: `${found.length}` })), ...found.map((x) => ruleCard(x.rule)));
    page.scrollTop = 0;
  };
  box.addEventListener('input', draw);
  box.addEventListener('keydown', (e) => e.key === 'Enter' && box.blur());
  draw();
  const el = screen('board rulebook', h('div', { class: 'top' }, h('h1', {}, words.title), box, big('Done', o.onBack)), h('div', { class: 'rules-body' }, tabs, page));
  if (o.at) {
    // Once it is on the page, so there is something to scroll
    requestAnimationFrame(() => {
      const rule = [...page.querySelectorAll<HTMLElement>('.rule')].find((r) => r.dataset.rule === o.at);
      if (rule) page.scrollTop = rule.offsetTop - page.offsetTop;
      rule?.classList.add('here');
      tabs.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
    });
  }
  return el;
}
