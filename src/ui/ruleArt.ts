import type { Drawing } from '../sim/ruleQuestions';

/** Small drawings for the rule book, all in code. Everything is on a field 100 wide, with home at the bottom. */
type Spot = [number, number];
const NS = 'http://www.w3.org/2000/svg';
function s(tag: string, props: Record<string, string | number>, ...children: (Node | string)[]) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}
const BASES: Spot[] = [[50, 78], [74, 54], [50, 30], [26, 54], [50, 78]];
const SAFETY: Spot[] = [[45, 83], [79, 58], [54, 25], [22, 49], [45, 83]];
function spot(at: number): Spot {
  const leg = Math.min(3, Math.floor(at));
  const [[ax, ay], [bx, by]] = [BASES[leg], BASES[leg + 1]];
  return [ax + (bx - ax) * (at - leg), ay + (by - ay) * (at - leg)];
}
const place = (x: Spot | number) => (typeof x === 'number' ? spot(x) : x);
const square = ([x, y]: Spot, cls: string, r = 3) => s('path', { class: cls, d: `M${x} ${y - r}l${r} ${r}l${-r} ${r}l${-r} ${-r}z` });
const path = (spots: Spot[]) => spots.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join('');
const word = (x: number, y: number, what: string, cls = '') => s('text', { x, y, class: cls, 'text-anchor': 'middle' }, what);
const frame = (label: string, box: string, ...children: (Node | string)[]) => s('svg', { viewBox: box, class: 'rule-art', role: 'img', 'aria-label': label }, ...children);

/** A head and shoulders, so that nobody is mistaken for a ball. */
const person = ([x, y]: Spot, cls: string) => s('g', { class: cls }, s('circle', { cx: x, cy: y - 3.4, r: 1.9 }), s('path', { d: `M${x - 3} ${y + 2.6}q0 -4 3 -4t3 4z` }));
/** Sends something drawn at 0, 0 along a path, once. */
const along = (el: SVGElement, d: string, seconds: number, wait = 0) => {
  el.append(s('animateMotion', { path: d, dur: `${seconds}s`, begin: `${wait}s`, fill: 'freeze' }), s('set', { attributeName: 'visibility', to: 'hidden', begin: '0s', dur: `${wait || 0.01}s` }));
  return el;
};
export function drawPlay(d: Drawing, label: string) {
  const parts: Node[] = [];
  parts.push(s('path', { class: 'grass', d: 'M0 0H100V90H0z' }));
  if (d.fair) parts.push(s('path', { class: 'foul', d: 'M50 78L0 28V90H100V28z' }));
  parts.push(s('path', { class: 'chalk', d: 'M0 28L50 78L100 28' }), s('path', { class: 'path', d: path(BASES) }));
  parts.push(s('rect', { class: 'bag', x: 47.5, y: 53, width: 5, height: 1.8 }));
  for (const b of BASES.slice(0, 4)) parts.push(square(b, 'bag'));
  if (d.safety) for (const b of SAFETY.slice(0, 4)) parts.push(square(b, 'safety'));
  for (const f of d.field ?? []) parts.push(person(f, 'fielder'));
  const running = new Set((d.run ?? []).map(([from]) => from));
  for (const [from, to] of d.run ?? []) {
    const stops = [spot(from), ...[1, 2, 3].filter((b) => b > Math.min(from, to) && b < Math.max(from, to)).sort((a, b) => (to > from ? a - b : b - a)).map(spot), spot(to)];
    const [[ax, ay], [bx, by]] = [stops.at(-2)!, stops.at(-1)!];
    const long = Math.hypot(bx - ax, by - ay);
    const [ux, uy] = [(bx - ax) / long, (by - ay) / long];
    // Stops short of the base, so the base can still be seen
    stops[stops.length - 1] = [bx - ux * 4, by - uy * 4];
    const runner = d.moving && along(person([0, 0], 'runner'), path(stops), 1.8);
    parts.push(s('path', { class: 'run', d: path(stops) }), s('path', { class: 'tip', d: `M${bx - ux * 2} ${by - uy * 2}l${-ux * 4 - uy * 2.4} ${-uy * 4 + ux * 2.4}l${uy * 4.8} ${-ux * 4.8}z` }), ...(runner ? [runner] : []));
  }
  for (const b of new Set([...(d.on ?? []), ...running])) if (!d.moving || !running.has(b)) parts.push(person(spot(b), 'runner'));
  if (d.thrown) parts.push(s('path', { class: 'flight', d: path(d.thrown.map(place)) }));
  if (d.hit) parts.push(s('path', { class: 'flight', d: path([[50, 76], ...d.hit]) }));
  const flight: Spot[] | null = d.thrown ? d.thrown.map(place) : d.hit ? [[50, 76], ...d.hit] : null;
  const ball = flight?.at(-1);
  if (ball && d.moving) parts.push(along(s('circle', { class: 'ball', r: 2.2 }), path(flight!), d.thrown ? 0.9 : 1.2));
  else if (ball) parts.push(s('circle', { class: 'ball', cx: ball[0], cy: ball[1], r: 2.2 }));
  return frame(label, '0 0 100 90', ...parts);
}

/** The pictures in the rule book, by the name each rule asks for. */
const PICTURES: Record<string, () => SVGElement> = {
  field: () => {
    const el = drawPlay({ safety: true }, 'The diamond, with 20 paces between bases, 15 from the pitching plate to each base, and a safety base beside each one');
    el.append(s('path', { class: 'measure', d: 'M52.5 54H70' }), word(61, 51.5, '15'), word(69, 71, '20'));
    return el;
  },
  fair: () => {
    const el = drawPlay({ fair: true }, 'Fair territory is everything between the two foul lines. Foul is outside them');
    el.append(word(50, 14, 'FAIR'), word(12, 74, 'FOUL'), word(88, 74, 'FOUL'));
    return el;
  },
  safety: () => drawPlay({ safety: true, run: [[0, 0.9]], field: [[70, 50]] }, 'The runner goes to the safety base beside first, and the fielder uses the base itself'),
  force: () => drawPlay({ on: [1], run: [[0, 1], [1, 2]], field: [[50, 24]], thrown: [[30, 22], 2] }, 'With a runner on first, a hit forces that runner to go to second, because the batter needs first'),
  walk: () => drawPlay({ on: [1, 2, 3], run: [[0, 1], [1, 2], [2, 3], [3, 4]] }, 'Bases loaded: a walk moves everyone up one, and the runner from third scores'),
  foulBall: () => {
    const el = drawPlay({ fair: true, hit: [[82, 40], [94, 46]] }, 'A hit that lands in fair territory and then bounces into foul is fair');
    el.append(s('circle', { class: 'landed', cx: 82, cy: 40, r: 3 }));
    return el;
  },
  arc: () => frame('A pitch must rise to between 6 and 12 feet',
    '0 0 160 70',
    s('path', { class: 'grass', d: 'M0 0H160V70H0z' }), s('path', { class: 'zone', d: 'M14 10H146V36H14z' }),
    s('path', { class: 'measure', d: 'M14 10H146M14 36H146' }), word(80, 8, '12 feet'), word(80, 43, '6 feet'),
    s('path', { class: 'flight', d: 'M22 54Q80 -12 138 52' }), s('circle', { class: 'ball', cx: 80, cy: 20.5, r: 2.4 }),
    person([18, 61], 'fielder'), person([146, 61], 'runner'), s('path', { class: 'chalk', d: 'M0 64H160' })),
  zone: () => frame('The strike zone is the space over home plate, from the batter\'s knee to their shoulder', '0 0 100 90',
    s('path', { class: 'grass', d: 'M0 0H100V90H0z' }), s('path', { class: 'bag', d: 'M46 82H72V85L59 89L46 85z' }),
    s('g', { class: 'runner' }, s('circle', { cx: 26, cy: 16, r: 7 }), s('path', { d: 'M17 26H35L33 54L36 84H28L26 60L24 84H16L19 54z' })),
    s('path', { class: 'zone', d: 'M46 27H72V68H46z' }), s('path', { class: 'measure', d: 'M32 27H46M34 68H46' }),
    word(86, 29, 'shoulder', 'little'), word(82, 70, 'knee', 'little'), s('circle', { class: 'ball', cx: 59, cy: 46, r: 3 })),
};
export const pictureNames = Object.keys(PICTURES);
export const picture = (name: string) => PICTURES[name]();

/** An open book on a ribbon. */
export function medal() {
  return s('svg', { class: 'rule-medal', viewBox: '0 0 32 34', 'aria-hidden': 'true', 'shape-rendering': 'crispEdges' },
    s('path', { d: 'M8 0h6l4 12h-6z', fill: '#c52f2f' }), s('path', { d: 'M24 0h-6l-4 12h6z', fill: '#8f1f22' }),
    s('path', { d: 'M11 11h10v2h3v2h2v3h2v8h-2v3h-2v2h-3v2H11v-2H8v-2H6v-3H4v-8h2v-3h2v-2h3z', fill: '#e8b52c' }),
    s('path', { d: 'M8 18h7v1h2v-1h7v9h-7v1h-2v-1H8z', fill: '#f7f1e2' }), s('path', { d: 'M15.5 19h1v8h-1zM10 20h4v1h-4zM10 22h4v1h-4zM10 24h4v1h-4zM18 20h4v1h-4zM18 22h4v1h-4zM18 24h4v1h-4z', fill: '#2b3041' }));
}
