import reports from '../../data/reports.json';
import type { MatchState } from '../sim/match';
import { FORMATS, illustrated, type Block, type Report } from '../sim/report';
import { comicPanel } from './art/comic';
import { momentPicture } from './art/momentPicture';
import { us } from '../state/team';
import { h } from './dom';
import { faceOf, shareReport, styleOf } from './reportImage';
import { big, radios, screen, small } from './screens';
import { text } from './words';

const words = reports.adventureWords;
const formatName = (id: string) => FORMATS.find((f) => f.id === id)!.name;

/** A finished report, to read and share, with pictures drawn from the match it is about. onOther offers the other formats that are open. */
export function reportScreen(written: Report, match: MatchState, o: { onOther?(): void; onBack(): void }) {
  const report = illustrated(written, match);
  const { paper, ink, accent } = styleOf(report.format);
  const share = small('Share', () => {
    share.disabled = true;
    share.textContent = 'Wait';
    shareReport(report, match)
      .then((how) => (share.textContent = how === 'saved' ? 'Saved' : 'Share'))
      .catch(() => (share.textContent = 'Failed'))
      .finally(() => (share.disabled = false));
  });
  return screen(
    'report',
    h('div', { class: 'top' }, h('p', {}, formatName(report.format)), o.onOther && small('Style', o.onOther), share, big('Done', o.onBack)),
    h(
      'article',
      { class: `paper ${report.format}`, tabindex: '0', style: `--paper: ${paper}; --ink: ${ink}; --accent: ${accent}; font-family: ${faceOf(report.format)}` },
      h('h1', {}, report.title),
      ...report.blocks.map((b) => show(b, match)),
    ),
  );
}
/** Runs in each innings, ours on top. An innings nobody needed is left as a dash. */
function lineScore({ teams, line }: Extract<Block, { kind: 'score' }>) {
  return h('table', { class: 'innings-line' },
    h('thead', {}, h('tr', {}, h('th', {}), ...line[0].map((_, i) => h('th', { scope: 'col' }, `${i + 1}`)), h('th', { scope: 'col' }, 'Runs'))),
    h('tbody', {}, ...teams.map((name, t) => h('tr', {}, h('th', { scope: 'row' }, name), ...line[t].map((r) => h('td', {}, r === null ? '-' : `${r}`)), h('td', { class: 'sum' }, `${line[t].reduce<number>((a, r) => a + (r ?? 0), 0)}`)))));
}
function show(b: Block, match: MatchState): HTMLElement {
  switch (b.kind) {
    case 'heading': return h('h2', {}, b.text);
    case 'text': case 'strap': case 'small': case 'verse': return h('p', { class: b.kind }, b.text);
    case 'list': return h('ul', {}, ...b.items.map((i) => h('li', {}, i)));
    case 'rows': return h('dl', {}, ...b.rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
    case 'talk': return h('div', { class: 'talk' }, ...b.lines.map((l) => h('p', { class: l.who }, l.text)));
    case 'panel': {
      const art = comicPanel(b.moment, us(), b.who);
      art.setAttribute('role', 'img');
      art.setAttribute('aria-label', b.caption);
      return h('figure', {}, art, b.shout && h('b', {}, b.shout), h('figcaption', {}, b.caption));
    }
    case 'picture': {
      const { canvas, ready } = momentPicture(match, b.shot);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', b.caption);
      const figure = h('figure', { class: 'print-in' }, canvas, h('figcaption', {}, b.caption));
      void ready.then(() => canvas.dataset.failed && canvas.remove());
      return figure;
    }
    case 'score': return lineScore(b);
    case 'adventure': return adventure(b);
  }
}

/** Only one choice for each person is what really happened. The others say so. */
function adventure(b: Extract<Block, { kind: 'adventure' }>) {
  const el = h('div', { class: 'pages', 'aria-live': 'polite' });
  const choice = (label: string, run: () => void) => h('button', { class: 'option', type: 'button', onclick: run }, label);
  const go = (...page: HTMLElement[]) => {
    el.replaceChildren(...page);
    const paper = el.closest('.paper');
    if (paper) paper.scrollTop = 0;
  };
  const start = () => go(h('p', {}, b.intro), ...b.people.map((p) => choice(words.be.replace('{who}', p.who), () => scene(p))));
  const scene = (p: (typeof b.people)[number]) => go(h('h2', {}, p.who), h('p', {}, p.scene), h('p', { class: 'strap' }, words.question), ...options(p, p.choices));
  const options = (p: (typeof b.people)[number], left: typeof p.choices): HTMLElement[] =>
    left.map((c) =>
      choice(c.label, () => {
        const rest = left.filter((x) => x !== c);
        if (c.ending === 'true') go(h('h2', {}, words.end), h('p', {}, c.text), h('p', {}, b.end), choice(words.another, start));
        else go(h('p', {}, c.text), h('p', { class: 'strap' }, c.ending === 'bad' ? words.bad : words.back), ...options(p, rest));
      }),
    );
  start();
  return el;
}

/** Every way of telling it, with those not open yet shown as something to look forward to. */
export function stylesScreen(o: { open: string[]; onPick(format: string): void; onBack(): void }) {
  return screen(
    'board',
    h('div', { class: 'top' }, h('h1', {}, 'How to tell it'), small('Back', o.onBack)),
    h('div', { class: 'styles' }, ...FORMATS.map((f) => {
      const b = small(o.open.includes(f.id) ? f.name : `${f.name}: ${reports.unlocks[f.unlock as keyof typeof reports.unlocks]}`, () => o.onPick(f.id));
      b.disabled = !o.open.includes(f.id);
      return b;
    })),
  );
}

export function albumScreen(o: { /** One for each season kept. */ albums: { id: string; name: string }[]; at: number; onAlbum(i: number): void; matches: { name: string; score: string; title: string; run(): void }[]; onMedals: (() => void) | null; onOldFaces: (() => void) | null; onBack(): void }) {
  return screen(
    'board albums',
    h('div', { class: 'top' }, h('h1', {}, text.season.album.title), o.onMedals && small(text.medals.list, o.onMedals), o.onOldFaces && small(text.legends.list, o.onOldFaces), small('Back', o.onBack)),
    o.albums.length > 1 && radios(text.season.album.title, 'four', o.albums, o.albums[o.at], (a) => o.onAlbum(Number(a.id))),
    o.matches.length ? h('div', { class: 'album' }, ...o.matches.map((m) => h('button', { class: 'choice', type: 'button', onclick: m.run }, h('span', {}, m.name), h('b', {}, m.score), h('span', { class: 'when' }, m.title)))) : h('p', {}, 'Nothing here yet. Play a match and the report goes in the album.'),
  );
}
