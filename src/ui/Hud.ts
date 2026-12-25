import { rules, type Player } from '../sim/config';
import type { Count } from '../sim/count';
import type { Match } from '../sim/match';
import { traitOf, VIBES } from '../sim/traits';
import { isFull, vibesData } from '../sim/vibes';
import { us } from '../state/team';
import { teamFace } from './art/places';
import { h, setText } from './dom';
import { text } from './words';

/** How long something is still worth pointing out, in milliseconds. */
const NEWS = 9000;
/** How long a note has to have been up to count as seen. */
const SEEN = 1200;
/** Home, first, second and third on the small map, in game pixels. */
const CORNERS = [[0, 12], [12, 0], [0, -12], [-12, 0]];
const pips = (n: number) => Array.from({ length: n }, () => h('i', { class: 'pip' }));

/** The strip along the top: score, innings, bases, count and outs. */
export class Hud {
  private names = [h('span'), h('span')];
  private scores = [h('b'), h('b')];
  private rows = this.names.map((name, i) => h('div', { class: 'team' }, name, this.scores[i]));
  private inning = h('span', { class: 'inning' });
  private bases = [2, 3, 1].map((n) => h('i', { class: `base b${n}` }));
  private balls = pips(rules.atBat.ballsForWalk - 1);
  private strikes = pips(rules.atBat.strikesForOut - 1);
  private outs = pips(rules.match.outsPerHalfInning - 1);
  private spoken = h('p', { class: 'spoken' });
  private now = h('div', { class: 'now' });
  private middle = h('div', { class: 'middle' }, this.inning, h('div', { class: 'diamond' }, ...this.bases));
  private outRow = h('div', { class: 'row outs' }, 'O', ...this.outs);
  private end = h('button', { class: 'end-innings', hidden: true, onclick: () => this.onEndInnings() });
  private field = h('button', { class: 'field-every', hidden: true, onclick: () => this.onFielding() });
  private back = h('button', { class: 'rewind', hidden: true, onclick: () => this.onRewind() }, text.legends.rewind);
  /** Names of everyone who might have a trait. */
  private known: Record<string, string> = {};
  private level = h('i');
  private vibes = h('div', { class: 'vibes', role: 'img', 'aria-label': text.vibes.name }, teamFace(us()), h('div', { class: 'meter' }, this.level));
  /** The bases from above while a ball is in play, for whoever has run out of the picture. */
  private dots = Array.from({ length: 4 }, () => h('i', { class: 'dot', hidden: true }));
  private map = h('div', { class: 'map', hidden: true, 'aria-hidden': true }, h('div', {}, ...[0, 1, 2, 3].map((n) => h('i', { class: `bag b${n}` })), ...this.dots));
  /** Notes waiting their turn, and when they stop being news. */
  private queue: { note: HTMLElement; until: number }[] = [];
  private watching: string | null = null;
  private shownAt = 0;
  private notes = h('div', { class: 'notes', role: 'status' });
  /** What the small button for ending an innings early does. */
  onEndInnings = () => {};
  onRewind = () => {};
  /** What the small button for fielding more or less by hand does. */
  onFielding = () => {};
  readonly el: HTMLElement;

  constructor(onPause: () => void) {
    this.el = h(
      'div', { class: 'hud', hidden: true },
      h('div', { class: 'teams' }, ...this.rows),
      this.middle,
      h('div', { class: 'count', 'aria-hidden': true }, h('div', { class: 'row balls' }, 'B', ...this.balls), h('div', { class: 'row strikes' }, 'S', ...this.strikes), this.outRow),
      this.vibes,
      h('button', { class: 'pause', 'aria-label': 'Pause', onclick: onPause }, h('i'), h('i')),
      this.end,
      this.field,
      this.back,
      this.map,
      this.now,
      this.notes,
      this.spoken,
    );
  }

  showMatch(match: Match) {
    const s = match.state;
    for (const t of s.teams) for (const p of Object.values(t.players)) this.known[p.id] = p.name;
    this.el.hidden = false;
    this.el.classList.remove('practice');
    s.teams.forEach((team, i) => {
      setText(this.names[i], team.name);
      setText(this.scores[i], String(match.score[i]));
      this.rows[i].classList.toggle('batting', s.half === i);
    });
    setText(this.inning, `${s.half === 0 ? 'Top' : 'Bot'} ${s.inning}`);
    [2, 3, 1].forEach((n, i) => this.bases[i].classList.toggle('on', s.bases[n - 1] !== null));
    this.showCount(s.count);
    this.outs.forEach((p, i) => p.classList.toggle('on', i < s.outs));
    this.vibes.hidden = match.ours === null;
    const share = (s.vibes - vibesData.min) / (vibesData.max - vibesData.min);
    this.level.style.width = `${Math.round(share * 100)}%`;
    this.vibes.classList.toggle('full', isFull(s.vibes));
    this.vibes.setAttribute('aria-label', `${text.vibes.name} ${Math.round(share * 100)}%`);
    const on = s.bases.map((id, i) => (id ? ['first', 'second', 'third'][i] : '')).filter(Boolean);
    setText(
      this.spoken,
      `${s.teams[0].name} ${match.score[0]}, ${s.teams[1].name} ${match.score[1]}. ${s.half === 0 ? 'Top' : 'Bottom'} of innings ${s.inning}. ${s.outs} out. ${on.length ? `Runners on ${on.join(', ')}.` : 'Bases empty.'}`,
    );
  }
  showPractice({ id, name: batter }: Player, pitcher: string) {
    this.known[id] = batter;
    this.el.hidden = false;
    this.el.classList.add('practice');
    this.showEndInnings(null);
    setText(this.names[0], batter);
    setText(this.names[1], `v ${pitcher}`);
    this.scores.forEach((el) => setText(el, ''));
    this.rows.forEach((r) => r.classList.remove('batting'));
    this.showCount({ balls: 0, strikes: 0 });
    this.showNow('');
  }
  showCount(count: Count) {
    this.balls.forEach((p, i) => p.classList.toggle('on', i < count.balls));
    this.strikes.forEach((p, i) => p.classList.toggle('on', i < count.strikes));
  }
  /** Who is at the plate. */
  showNow(line: string) {
    setText(this.now, line);
    this.now.hidden = !line;
  }
  /** Says whose trait has just done something. */
  showTrait(id: string) {
    const trait = traitOf(id);
    if (id === VIBES) this.showNotice(text.vibes.spent);
    else if (trait) this.showNotice([this.known[id] ?? '', trait.name]);
  }
  /** Clears the way while there is a pitch or a ball in play to watch. Notes wait, and pick up where they left off. */
  live(what: 'pitch' | 'play' | null) {
    if (what === this.watching) return;
    this.watching = what;
    this.el.dataset.live = what ?? '';
    // Anyone who wanted it has had time to see it. One that has only just gone up comes back afterwards.
    if (what && performance.now() - this.shownAt > SEEN) this.notes.replaceChildren();
    this.nextNote();
  }
  /** Dots on the way round the bases, from 0 at home to 4 at home again. */
  showRunners(at: number[] | null) {
    this.map.hidden = !at;
    if (at) this.dots.forEach((dot, i) => {
      dot.hidden = i >= at.length;
      if (dot.hidden) return;
      const leg = Math.min(3, Math.floor(at[i]));
      const [from, to] = [CORNERS[leg], CORNERS[(leg + 1) % 4]];
      const share = at[i] - leg;
      dot.style.transform = `translate(calc(${(from[0] + (to[0] - from[0]) * share).toFixed(2)} * var(--u)), calc(${(from[1] + (to[1] - from[1]) * share).toFixed(2)} * var(--u)))`;
    });
  }
  private wait(note: HTMLElement) {
    note.addEventListener('animationend', () => {
      note.remove();
      this.nextNote();
    });
    this.queue = [...this.queue, { note, until: performance.now() + NEWS }].slice(-3);
    this.nextNote();
  }
  private nextNote() {
    if (this.watching || this.notes.childElementCount) return;
    this.queue = this.queue.filter(({ until }) => until > performance.now());
    const next = this.queue.shift();
    if (!next) return;
    this.shownAt = performance.now();
    this.notes.append(next.note);
  }
  /** A small note that goes away by itself. They are shown one at a time. */
  showNotice([who, what]: string[]) {
    if ([...this.notes.children, ...this.queue.map((q) => q.note)].some((n) => n.textContent === `${who}${what}`)) return;
    const note = h('p', {}, h('b', {}, who), h('span', {}, what));
    this.wait(note);
  }
  /** Offers the rule that decided a play. It goes away by itself, and nothing waits for it. */
  showRule(what: string, onRead: () => void) {
    this.queue = this.queue.filter(({ note }) => !note.matches('button'));
    const link = h('button', { class: 'why', onclick: () => {
      link.remove();
      this.nextNote();
      onRead();
    } }, h('b', {}, what), h('span', {}, text.rules.read));
    this.wait(link);
  }
  /** Offers to end the innings early, or says that it has been asked for. */
  showEndInnings(state: 'offer' | 'asked' | null) {
    this.end.hidden = !state;
    if (state) setText(this.end, text.endInnings[state]);
  }
  /** Offers whichever way of fielding is not in use. */
  showFielding(now: 'every' | 'key' | null) {
    this.field.hidden = !now;
    if (now) setText(this.field, now === 'every' ? text.fielding.toKey : text.fielding.toEvery);
  }
  /** Whether a button here is in the way of something. */
  covers(area: DOMRect) {
    return [this.field, this.end, this.back].some((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.left < area.right && r.right > area.left && r.top < area.bottom && r.bottom > area.top;
    });
  }
  showRewind(on: boolean) {
    this.back.hidden = !on;
  }
  hide() {
    this.showRewind(false);
    this.showFielding(null);
    this.notes.replaceChildren();
    this.queue = [];
    this.showRunners(null);
    this.showEndInnings(null);
    this.el.hidden = true;
  }
}
