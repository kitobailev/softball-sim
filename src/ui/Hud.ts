import { rules } from '../sim/config';
import type { Count } from '../sim/count';
import type { Match } from '../sim/match';
import { h, setText } from './dom';
import { text } from './words';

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
  /** What the small button for ending an innings early does. */
  onEndInnings = () => {};
  readonly el: HTMLElement;

  constructor(onPause: () => void) {
    this.el = h(
      'div', { class: 'hud', hidden: true },
      h('div', { class: 'teams' }, ...this.rows),
      this.middle,
      h('div', { class: 'count', 'aria-hidden': true }, h('div', { class: 'row balls' }, 'B', ...this.balls), h('div', { class: 'row strikes' }, 'S', ...this.strikes), this.outRow),
      h('button', { class: 'pause', 'aria-label': 'Pause', onclick: onPause }, h('i'), h('i')),
      this.end,
      this.now,
      this.spoken,
    );
  }

  showMatch(match: Match) {
    const s = match.state;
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
    const on = s.bases.map((id, i) => (id ? ['first', 'second', 'third'][i] : '')).filter(Boolean);
    setText(
      this.spoken,
      `${s.teams[0].name} ${match.score[0]}, ${s.teams[1].name} ${match.score[1]}. ${s.half === 0 ? 'Top' : 'Bottom'} of innings ${s.inning}. ${s.outs} out. ${on.length ? `Runners on ${on.join(', ')}.` : 'Bases empty.'}`,
    );
  }
  showPractice(batter: string, pitcher: string) {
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
  /** Offers to end the innings early, or says that it has been asked for. */
  showEndInnings(state: 'offer' | 'asked' | null) {
    this.end.hidden = !state;
    if (state) setText(this.end, text.endInnings[state]);
  }
  hide() {
    this.showEndInnings(null);
    this.el.hidden = true;
  }
}
