import type { Skills } from '../sim/config';
import { careerData, checkName, comesOn, newCareer, newId, nextRung, rungOf, shareOf, suggestedName, type Career, type CareerNews } from '../sim/career';
import { kitOf, mvpLiftOf } from '../sim/edition';
import { ordinal } from '../sim/facts';
import type { TeamSheet } from '../sim/team';
import { traitOf } from '../sim/traits';
import skillData from '../../data/skills.json';
import { Brush } from './art/paint';
import { drawPerson, lookOf, POSES, type PersonPose } from './art/people';
import { h } from './dom';
import { big, col, radios, screen, small } from './screens';
import { put } from './seasonWords';
import { band, skillList, text } from './words';

const words = text.career;
const ALL = skillData.skills.map((s) => s.id as keyof Skills);
export function portrait(team: string, id: string, pose: PersonPose = 'stand') {
  const b = new Brush(74, 110, 2);
  drawPerson(b, 37, 107, 16.5, { ...POSES[pose], glove: false }, kitOf(team), lookOf(id));
  b.outline();
  const canvas = h('canvas', { class: 'portrait', 'aria-hidden': 'true' });
  [canvas.width, canvas.height] = [b.w, b.h];
  b.to(canvas.getContext('2d')!);
  return canvas;
}

/** Someone new to play as. Everything has an answer already, so one tap is enough. */
export function starterScreen(squad: TeamSheet, first: number, o: { onDone(c: Career): void; onBack(): void; /** Sets how they look, then comes back. */ onLook(id: string, name: string, done: () => void): void }) {
  let look = first;
  let style = careerData.styles[0];
  const field = h('input', { type: 'text', maxlength: careerData.nameLength, 'aria-label': words.nameLabel, autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'done' });
  field.value = suggestedName(first);
  field.addEventListener('keydown', (e) => e.key === 'Enter' && field.blur());
  const problem = h('p', { class: 'problem', role: 'status' });
  const figure = h('div', { class: 'figure' });
  const about = h('div', { class: 'card' });
  const draw = () => {
    const id = newId(squad.id, look);
    const trait = traitOf(id)!;
    figure.replaceChildren(portrait(squad.id, id));
    about.replaceChildren(h('p', {}, h('b', {}, trait.name), `. ${trait.description}`), skillList({ id, name: '', skills: style.skills }, ALL, false));
  };
  draw();
  return screen(
    'starter',
    h('div', { class: 'top' }, h('h1', {}, words.title), small('Back', o.onBack)),
    h('div', { class: 'who' }, figure, small(words.shuffle, () => (look++, draw())), small(words.look, () => o.onLook(newId(squad.id, look), field.value.trim() || words.title, draw))),
    col(
      h('label', {}, h('span', {}, words.nameLabel), field),
      radios(words.style, 'levels two', careerData.styles, style, (s) => ((style = s), draw())),
      about,
      problem,
      big(words.join, () => {
        const checked = checkName(field.value, squad);
        if ('problem' in checked) return void (problem.textContent = words.problems[checked.problem]);
        o.onDone(newCareer(squad.id, { name: checked.name, style: style.id, look }));
      }),
    ),
  );
}

/** How they are getting on, with any news on top. */
export function youScreen(c: Career, news: CareerNews | null, o: { label: string; onDone(): void; onRestart: (() => void) | null; onQuit: (() => void) | null }) {
  const next = nextRung(c);
  const rung = rungOf(c);
  const lift = mvpLiftOf(c.team);
  const lines = !news ? [] : [news.mvp && put(words.mvp, { lift: lift.name, said: lift.said }), news.rung && put(words.rung, { rung: news.rung.name }), ...news.up.map((id) => put(words.up, { skill: skillData.skills.find((s) => s.id === id)!.name }))].filter((x): x is string => !!x);
  const share = next ? (c.standing - rung.needs) / (next.needs - rung.needs) : 1;
  return screen(
    'you',
    h('div', { class: 'top' }, h('h1', {}, c.player.name), big(o.label, o.onDone)),
    h('div', { class: 'who' }, h('div', { class: 'figure' }, portrait(c.team, c.player.id, news?.mvp ? 'cheer' : 'stand'))),
    col(
      lines.length > 0 && h('div', { class: 'card news' }, h('p', {}, lines.slice(0, 3).join(' '))),
      h('div', { class: 'card' },
        h('p', {}, h('b', {}, rung.name)),
        h('div', { class: 'meter', role: 'img', 'aria-label': next ? put(words.standing, { rung: next.name }) : words.top }, h('i', { style: `width: ${Math.round(share * 100)}%` })),
        h('p', {}, next ? put(words.standing, { rung: next.name }) : words.top),
        h('p', {}, put(words.record, { lift: lift.name, played: `${c.played}`, mvps: `${c.mvps}` })),
      ),
      h('ul', { class: 'growing card' }, ...ALL.map((id) => {
        const { name, titles } = skillData.skills.find((s) => s.id === id)!;
        const level = band(c.player.skills[id]);
        return h('li', {}, h('span', {}, name), h('span', { class: 'blocks', role: 'img', 'aria-label': titles[level - 1] }, ...[1, 2, 3].map((n) => h('i', { class: n <= level ? 'on' : '' }))), h('div', { class: 'meter' }, h('i', { style: `width: ${Math.round(shareOf(c, id) * 100)}%` })));
      })),
      o.onRestart && h('div', { class: o.onQuit ? 'pair' : 'pair one' }, o.onQuit && small(text.season.quit.end, o.onQuit), small(words.again, o.onRestart)),
    ),
  );
}
export function restartScreen(c: Career, o: { onYes(): void; onNo(): void }) {
  return screen('how', h('p', {}, put(words.sure, { name: c.player.name })), h('div', { class: 'pair' }, small(words.yes, o.onYes), big(put(words.keep, { name: c.player.name }), o.onNo)));
}

/** The captain has picked the team. All there is to do is look for your own name. */
export function sheetScreen(c: Career, team: TeamSheet, onDone: () => void) {
  const { id, name } = c.player;
  const on = comesOn(c, team);
  const at = team.batting.indexOf(id);
  return screen(
    'split sheet',
    col(h('h1', {}, words.sheet), h('ol', { class: 'order' }, ...team.batting.map((x) => h('li', { class: x === id ? 'me' : on?.off === x ? 'off' : '' }, team.players[x].name)))),
    col(
      h('div', { class: 'card' }, h('p', {}, h('b', {}, rungOf(c).name)), h('p', {}, on ? put(words.bench, { name, off: team.players[on.off].name, after: ordinal(on.afterInnings) }) : put(words.start, { name, place: ordinal(at + 1) }))),
      big('To the toss', onDone),
    ),
  );
}
