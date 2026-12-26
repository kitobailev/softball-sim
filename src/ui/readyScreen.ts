import { chosen, optionsFor, prep, varietyFor, type Part, type Ready } from '../sim/prep';
import type { TuneName } from './Sound';
import { sound } from './Sound';
import { h } from './dom';
import { big, placed, small } from './screens';
import { put } from './seasonWords';
import { text } from './words';

const words = text.ready;
type Field = { id: string; name: string; about: string };
/** Everything there is to settle before a match. Each has an answer already, so one tap on the big button is enough. */
export function readyScreen(o: { /** Whether they have won the prize for knowing the rules. */ knowsRules?: boolean; ready: Ready; names: Record<string, string>; fields: Field[]; field: string; /** Something someone was told at the pub. */ tip: string | null; onAsk(): string | null; onField(id: string): void; onChange(): void; onTrain(): void; onBack(): void; onDone(): void }) {
  const { ready, names } = o;
  const cell = (label: string, name: string, about: string, tap: (() => void) | null) =>
    h('button', { class: 'choice cell', disabled: !tap, onclick: tap ?? undefined }, h('small', {}, label), h('b', {}, name), h('span', {}, about));
  const cells = h('div', { class: 'cells' });
  let news = '';
  const next = <T extends { id: string }>(list: T[], id: string) => list[(list.findIndex((x) => x.id === id) + 1) % list.length];
  const option = (part: Part) => {
    const now = chosen(part, ready[part]);
    const shop = part === 'snacks' && ready.shop !== undefined ? varietyFor(now.id, ready.shop) : null;
    return cell(words.parts[part], shop?.name ?? now.name, shop?.about ?? now.about, () => {
      ready[part] = next(optionsFor(part).filter((x) => !x.prize || o.knowsRules), now.id).id;
      if (part === 'tunes') sound.tune(ready.tunes as TuneName);
      o.onChange();
      draw();
    });
  };
  const draw = () => {
    const { drill, away } = ready;
    const who = away.map((id) => names[id]);
    const missing = who.length ? put(words.away, { names: who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who.at(-1)}` : who[0] }) : words.allHere;
    const field = o.fields.find((f) => f.id === o.field)!;
    cells.replaceChildren(
      cell(words.parts.away, missing, news || (away.length && !ready.asked ? words.ask : words.settled), away.length && !ready.asked ? () => {
        const back = o.onAsk();
        news = back ? put(words.back, { name: names[back] }) : words.noLuck;
        draw();
      } : null),
      cell(words.parts.drill, drill ? prep.drills.list.find((d) => d.id === drill.id)!.name : words.noDrill, drill ? words.levels[drill.level] : words.train, drill ? null : o.onTrain),
      option('snacks'),
      option('tunes'),
      option('costume'),
      cell(words.parts.field, field.name, field.about, () => {
        o.field = next(o.fields, o.field).id;
        o.onField(o.field);
        draw();
      }),
    );
  };
  draw();
  return placed(ready.tunes as TuneName, 'ready scenic', h('div', { class: 'top' }, h('div', {}, h('h1', {}, words.title), o.tip && h('p', { class: 'tip' }, o.tip)), small('Back', o.onBack), big('Line-up', o.onDone)), cells);
}

export function trainScreen(o: { onDrill(id: string): void; onBack(): void }) {
  return h(
    'section',
    { class: 'screen ready train scenic' },
    h('div', { class: 'top' }, h('h1', {}, words.trainTitle), small('Back', o.onBack)),
    h('div', { class: 'cells two' }, ...prep.drills.list.map((d) => h('button', { class: 'choice cell', onclick: () => o.onDrill(d.id) }, h('b', {}, d.name), h('span', {}, d.about)))),
  );
}
export function trainedScreen(o: { level: 0 | 1 | 2; skill: string; onDone(): void }) {
  return h('section', { class: 'screen paused ask event scenic' }, h('div', { class: 'card' }, h('h1', {}, words.done[o.level]), h('p', {}, put(words.earned[o.level], { skill: o.skill.toLowerCase() }))), h('div', { class: 'answers' }, big('Carry on', o.onDone)));
}
