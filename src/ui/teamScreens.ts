import { DEFAULT_TEAM, editionName, kitOf } from '../sim/edition';
import { byLeague, byLetter, strengthOf, teamBy, type Team } from '../sim/teams';
import { portrait } from './careerScreens';
import { h } from './dom';
import { big, col, radios, screen, small } from './screens';
import { put } from './seasonWords';
import { text } from './words';

const words = text.team;
const WAYS = [{ id: 'letter', name: words.byLetter, groups: byLetter() }, { id: 'league', name: words.byLeague, groups: byLeague() }];
export type TeamChoice = { /** The team they have now. */ now: string; hasPlayed(id: string): boolean; onPick(id: string): void; onBack(): void };

/** Every team there is, a group at a time. The team with an edition of its own comes first, whatever the group. */
export function teamScreen(o: TeamChoice) {
  let way = WAYS.find((w) => w.id === 'letter')!;
  let group = way.groups[0];
  let picked = teamBy(o.now)!;
  const first = teamBy(DEFAULT_TEAM)!;
  const ways = h('div');
  const groups = h('div');
  const list = h('div', { class: 'teams-list' });
  const about = h('div', { class: 'team-about' });
  const go = big('', () => (picked.id === o.now ? o.onBack() : o.onPick(picked.id)));
  const button = (t: Team, note?: string) => {
    const el = h('button', { class: 'choice', 'aria-pressed': `${t.id === picked.id}`, onclick: () => ((picked = t), draw()) }, h('i', { 'aria-hidden': 'true' }), h('span', {}, t.name, note && h('small', {}, note)));
    const kit = kitOf(t.id);
    const chip = el.firstElementChild as HTMLElement;
    [chip.style.background, chip.style.borderColor] = [kit.body, kit.sleeves];
    return el;
  };
  const draw = () => {
    ways.replaceChildren(radios(words.sort, 'team-ways', WAYS, way, (w) => ((way = WAYS.find((x) => x.id === w.id)!), (group = way.groups[0]), draw())));
    groups.replaceChildren(radios(way.name, 'team-groups', way.groups, group, (g) => ((group = way.groups.find((x) => x.id === g.id)!), draw())));
    list.replaceChildren(...group.teams.map((t) => button(t)));
    lead.replaceChildren(button(first, words.full));
    about.replaceChildren(portrait(picked.id, 'anyone'), h('h2', {}, picked.name), h('p', {}, editionName(picked.id) ?? strengthOf(picked)));
    go.textContent = picked.id === o.now ? words.stay : o.hasPlayed(picked.id) ? words.carryOn : words.play;
  };
  const lead = h('div', { class: 'team-first' });
  draw();
  return screen(
    'board change-team',
    h('div', { class: 'top' }, h('h1', {}, words.title), h('p', { class: 'blurb' }, put(words.kept, { team: teamBy(o.now)!.name })), small('Back', o.onBack)),
    h('div', { class: 'team-pick' }, col(lead, h('div', { class: 'team-find' }, ways, groups), list), col(about, go)),
  );
}

/** Someone has opened a link for a team. Nobody is moved without saying yes. */
export function linkScreen(o: { team: string; now: string; /** Nothing has been saved here yet. */ fresh: boolean; onYes(): void; onNo(): void }) {
  const { name } = teamBy(o.team)!;
  const now = teamBy(o.now)!.name;
  return screen(
    'paused ask link',
    h('div', { class: 'card' }, portrait(o.team, 'anyone'), h('h1', {}, put(words.link, { team: name })), h('p', {}, o.fresh ? words.linkNew : put(words.kept, { team: now }))),
    h('div', { class: 'pair' }, small(o.fresh ? (editionName(o.now) ?? now) : put(words.no, { team: now }), o.onNo), big(words.yes, o.onYes)),
  );
}
