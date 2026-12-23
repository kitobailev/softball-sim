import calendar from '../../data/calendar.json';
import teamData from '../../data/teams.json';
import { PARKS, rules } from '../sim/config';
import { COMPETITIONS, fixtures, isDone, ourFinish, groundFor, LEAGUES, table, ties, venueFor, weekOf, winnerOf, type Fixture, type Knockout, type SeasonState } from '../sim/season';
import { backdrop } from './art/places';
import { h } from './dom';
import { big, col, placed, radios, screen, small } from './screens';
import { goesTo, put, stakes, standing, verdict } from './seasonWords';
import { text } from './words';

const words = text.season;
const ROUNDS = rules.knockouts.rounds;
export const teamName = (id: string) => teamData.teams.find((t) => t.id === id)!.name;
/** Such as '13 May', for the day a stage of the season is played. */
export const dayOf = (stage: string) => {
  const week = calendar.weeks.find((w) => w.stage === stage);
  return week && new Date(week.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
};
const day = (date: string) => new Date(date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });
const roundName = (stage: string) => words.rounds[stage as keyof typeof words.rounds];
const against = (s: SeasonState, f: Fixture) => teamName(f.teams.find((t) => t !== s.us)!);

/** A match on the side, with a word about it. */
export type Extra = { note: string; label: string; run(): void };
type Hub = { onAlbum(): void; onTables(): void; onKnockouts(): void; onHome(): void };
/** The week ahead: at the park when there is a match, or at the office. */
export function hubScreen(s: SeasonState, o: Hub & { fixture: Fixture | null; extra: Extra | null; /** The person being played, in a career. */ you?: { label: string; run(): void } | null; album: boolean; /** Ends the season early. A career has this next to starting again. */ onQuit: (() => void) | null; saved: string | null; onPlay(): void; onSimulate(): void; onNext(): void }) {
  const week = weekOf(s)!;
  const { fixture: f } = o;
  const about: HTMLElement[] = [];
  let buttons: HTMLElement;
  if (f) {
    const ground = groundFor(s, f.stage) as keyof typeof words.ground;
    const park = PARKS.find((p) => p.id === venueFor(f.stage))!.name;
    const league = f.competition === 'league' || f.competition === 'friendly';
    const before = calendar.weeks.slice(0, s.week).filter((w) => w.stage !== 'draw' && w.stage !== 'rest' && w.stage !== 'preseason').at(-1);
    // News of the ground says what it is like, so there is no need to say it twice. A match already begun needs neither that nor what it is for.
    const arrives = !o.saved && before && groundFor(s, before.stage) !== ground && words.groundArrives[ground as keyof typeof words.groundArrives];
    const where = league ? park : `${words.competitions[f.competition]} at ${park}`;
    about.push(h('p', {}, h('b', {}, `v ${against(s, f)}`)), h('p', {}, arrives ? `${where}.` : `${where}. ${words.ground[ground]}.`));
    if (!o.saved) about.push(h('p', {}, o.extra?.note ?? stakes(s, f)));
    if (arrives) about.push(h('p', { class: 'news' }, arrives));
    if (o.saved) about.push(h('p', {}, `In progress: ${o.saved}`));
    buttons = o.saved ? big('Carry on', o.onPlay) : h('div', { class: 'pair' }, small('Simulate', o.onSimulate), big('Play', o.onPlay));
  } else {
    const waiting = fixtures(s).length > 0;
    if (week.stage === 'draw') {
      const others = s.leagues[Number(standing(s).league) - 1].filter((t) => t !== s.us).map(teamName);
      about.push(h('p', { class: 'fine' }, put(words.draw, { league: standing(s).league, teams: `${others.slice(0, -1).join(', ')} and ${others.at(-1)}` })), h('p', { class: 'fine' }, words.drawNote));
    } else about.push(h('p', {}, waiting ? words.out : `${week.notes ? `${week.notes}. ` : ''}${words.rest}`));
    buttons = big(waiting ? 'See the results' : week.stage === 'draw' ? 'Start the season' : 'Next week', o.onNext);
  }
  return placed(
    'office',
    'home split hub',
    !f && backdrop('home'),
    h('div', { class: 'card' }, h('h1', { class: week.label.length > 20 ? 'long' : undefined }, week.label), h('p', { class: 'when' }, `Season ${s.number}. ${day(week.date)}`), row(o.album && small('Album', o.onAlbum), o.you && small(o.you.label, o.you.run), o.onQuit && small(words.quit.end, o.onQuit))),
    col(h('div', { class: 'card' }, ...about), buttons, o.extra && small(o.extra.label, o.extra.run), h('div', { class: 'pair three' }, small('Tables', o.onTables), small('Knockouts', o.onKnockouts), homeButton(o.onHome))),
  );
}
/** The way back to the title. Everything is kept as it goes, and this says so. */
const homeButton = (onHome: () => void) => h('button', { class: 'choice', onclick: onHome }, 'Home', h('small', {}, words.saved));
const row = (...buttons: (HTMLElement | null | undefined | false)[]) => h('div', { class: buttons.filter(Boolean).length > 1 ? 'pair' : 'pair one' }, ...buttons);

/** Are they sure? Says what goes and what stays. */
export function endSeasonScreen(o: { started: boolean; half: boolean; who: string | null; onYes(): void; onNo(): void }) {
  const list = (title: string, lines: string[]) => h('div', { class: 'card' }, h('h2', {}, title), h('ul', {}, ...lines.map((x) => h('li', {}, x))));
  const q = words.quit;
  return screen(
    'quit',
    h('h1', {}, q.title),
    h('div', { class: 'pair' }, list(q.goes, [...(o.half ? [q.match] : []), ...(o.started ? [q.results] : [q.draw]), q.medals]), list(q.stays, [...(o.who ? [put(q.person, { name: o.who })] : []), q.album, q.honours])),
    h('div', { class: 'pair' }, small(q.end, o.onYes), big(q.keep, o.onNo)),
  );
}

export function tablesScreen(s: SeasonState, onBack: () => void) {
  const leagues = Array.from({ length: LEAGUES }, (_, i) => ({ id: `${i}`, name: `${i + 1}` }));
  const ours = s.leagues.findIndex((l) => l.includes(s.us));
  const body = h('div', { class: 'body' });
  const title = h('h1', {});
  const show = (league: number) => {
    title.textContent = `League ${league + 1}`;
    body.replaceChildren(leagueTable(s, league));
  };
  show(ours);
  return screen('board', h('div', { class: 'top' }, title, small('Back', onBack)), radios('League', 'eight', leagues, leagues[ours], (l) => show(Number(l.id))), body);
}
export function leagueTable(s: SeasonState, league: number) {
  const head = ['', 'P', 'W', 'D', 'L', '+/-', 'Pts', ''];
  const names = ['Team', 'Played', 'Won', 'Drawn', 'Lost', 'Run difference', 'Points', 'Goes to'];
  return h(
    'table',
    { class: 'line league' },
    h('tr', {}, ...head.map((t, i) => h('th', { scope: 'col', 'aria-label': names[i] }, t))),
    ...table(s, league).map((r, i) => {
      const gap = r.runsFor - r.runsAgainst;
      return h('tr', { class: r.team === s.us ? 'us' : undefined }, h('th', { scope: 'row' }, teamName(r.team)), ...[r.played, r.won, r.drawn, r.lost, gap > 0 ? `+${gap}` : gap, r.points].map((v, n) => h('td', { class: n === 5 ? 'total' : undefined }, `${v}`)), h('td', { class: 'goes' }, goesTo(i + 1)));
    }),
  );
}

export function knockoutsScreen(s: SeasonState, onBack: () => void) {
  const name = (id: string) => words.competitions[id as Knockout];
  const list = COMPETITIONS.map((id) => ({ id, name: name(id) }));
  const rounds = ROUNDS.map((id) => ({ id, name: roundName(id) }));
  const latest = (c: Knockout) => [...rounds].reverse().find((r) => ties(s, c, r.id).length) ?? rounds[0];
  let competition: Knockout = [...COMPETITIONS].reverse().find((c) => ties(s, c, latest(c).id).some((t) => t.teams.includes(s.us))) ?? 'cup';
  const picker = h('div', {});
  const body = h('div', { class: 'body' });
  const show = (round: string) => {
    const drawn = ties(s, competition, round);
    body.replaceChildren(...(competition === 'bluestepCup' ? [h('p', { class: 'blurb' }, words.secondChance)] : []), drawn.length ? scores(s, drawn) : h('p', {}, words.notDrawn));
  };
  const pick = (c: Knockout) => {
    competition = c;
    const now = latest(c);
    picker.replaceChildren(radios('Round', 'four', rounds.filter((r) => c !== 'bluestepCup' || ROUNDS.indexOf(r.id) >= ROUNDS.indexOf(rules.knockouts.bluestepCup.startsAt)), now, (r) => show(r.id)));
    show(now.id);
  };
  pick(competition);
  return screen('board', h('div', { class: 'top' }, h('h1', {}, 'Knockouts'), small('Back', onBack)), radios('Competition', 'four', list, list.find((c) => c.id === competition)!, (c) => pick(c.id)), picker, body);
}
/** A list of matches, with scores for those already played. */
function scores(s: SeasonState, list: Fixture[], named = false) {
  return h(
    'ul',
    { class: 'ties' },
    ...list.map((f) => {
      const done = isDone(s, f) && s.results.find((r) => r.stage === f.stage && r.competition === f.competition && r.slot === f.slot && r.game === f.game);
      return h('li', { class: f.teams.includes(s.us) ? 'us' : undefined }, named && h('small', {}, words.competitions[f.competition]), ...f.teams.map((t, i) => {
        const won = done && done.score[i] > done.score[1 - i];
        return h('p', { class: won ? 'won' : undefined }, h('span', {}, teamName(t)), h('b', {}, done ? `${done.score[i]}` : '-'));
      }));
    }),
  );
}

export function aroundScreen() {
  const bar = h('i', {});
  const el = screen('walk around', h('h1', {}, words.around), h('div', { class: 'bar' }, bar));
  return { el, progress: (part: number) => (bar.style.width = `${Math.round(part * 100)}%`) };
}

/** What happened this week in the competition we are in, or in the Cup. */
export function resultsScreen(s: SeasonState, o: { onTables(): void; onKnockouts(): void; onHome(): void; onNext(): void }) {
  const all = fixtures(s);
  const mine = all.find((f) => f.teams.includes(s.us));
  const show = mine?.competition ?? 'cup';
  const finals = weekOf(s)!.stage === 'final';
  const list = finals ? all : all.filter((f) => f.competition === show && (show !== 'league' || f.slot === mine!.slot));
  const league = show === 'league';
  return screen(
    'board results',
    h('div', { class: 'top' }, h('div', { class: 'said' }, h('h1', {}, `${weekOf(s)!.label}${league || finals || show === 'friendly' ? '' : `, ${words.competitions[show]}`}`), h('p', {}, verdict(s))), league ? small('Tables', o.onTables) : show !== 'friendly' && small('Knockouts', o.onKnockouts), homeButton(o.onHome), big('Next', o.onNext)),
    h('div', { class: 'body' }, scores(s, list, finals), league && leagueTable(s, mine!.slot)),
  );
}

export type Honour = { number: number; competition: Knockout; stage: string; won: boolean };
export const honourText = (x: Honour) => {
  const name = words.competitions[x.competition];
  return x.won ? `${name} winners` : `${name}: out in ${words.outIn[x.stage as keyof typeof words.outIn]}`;
};
export function seasonEndScreen(s: SeasonState, honours: Honour[], o: Hub & { rival: Extra | null; onAgain(): void }) {
  const last = honours.at(-1);
  const { league, place, row } = standing(s);
  const finish = ourFinish(s);
  return placed(
    'pub',
    'split summary ending',
    backdrop('pub'),
    h('div', { class: 'card' }, h('h1', {}, last?.won ? `${words.competitions[last.competition]} winners!` : `Season ${s.number} is over`), h('p', {}, `League ${league}: ${place}. Won ${row.won}, drew ${row.drawn}, lost ${row.lost}.`), finish && !finish.won && h('p', {}, honourText({ number: s.number, ...finish })),
      h('ul', { class: 'facts' }, ...COMPETITIONS.map((c) => h('li', {}, h('span', {}, words.competitions[c]), h('b', {}, teamName(winnerOf(s, c)!)))))),
    col(o.rival && h('p', { class: 'card note' }, o.rival.note), !o.rival && honours.length > 1 && h('ul', { class: 'facts card' }, ...honours.slice(-3, -1).reverse().map((x) => h('li', {}, h('span', {}, `Season ${x.number}`), h('b', {}, honourText(x))))),
      h('div', { class: 'pair' }, small('Tables', o.onTables), small('Knockouts', o.onKnockouts), small('Album', o.onAlbum), homeButton(o.onHome)), o.rival ? h('div', { class: 'pair' }, small('New season', o.onAgain), big(o.rival.label, o.rival.run)) : big('New season', o.onAgain)),
  );
}
