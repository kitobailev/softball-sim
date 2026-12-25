import calendar from '../../data/calendar.json';
import history from '../../data/history.json';
import { difficulty, matchTuning, PARKS, rules, type Player } from './config';
import { beforeMatch, decide, outcomeOf, usualChoice, type GameEvent, type Happening } from './events';
import { Match, type Stage } from './match';
import { askAgain, usualReady, whoIsHere, type Ready } from './prep';
import { karaokeVibes } from './karaoke';
import { chickenVibes, mentoring, newEvening, pub, questionsFor, type Evening, type Tip } from './pub';
import { createRng, shuffled } from './rng';
import { drifted, freshPast, makeDraw, worth, type Finish, type LastSeason, type Meeting, type Past } from './draw';
import { DEFAULT_TEAM } from './edition';
import { opposition, ourSquad, type TeamSheet } from './team';
import { changeVibes, vibesAtEnd, vibesData, vibesNextWeek } from './vibes';

/** A whole season as plain data: who is in which league, how far we have got, and every score. Tables and brackets are worked out from these. */
export interface SeasonState {
  /** The person's team. */
  us: string;
  number: number;
  seed: number;
  /** Team ids, one list for each league, in the order that settles who plays whom and when. */
  leagues: string[][];
  /** The pots the leagues were drawn from, strongest first. None for a season that was drawn before there were any. */
  pots: string[][] | null;
  /** Who we warm up against. */
  friendly: string;
  /** How strong everyone is this season. */
  strengths: Record<string, number>;
  /** The season before this one, if it was finished. */
  last: LastSeason | null;
  /** Position in the calendar. Past the end once the season is over. */
  week: number;
  results: Result[];
  /** How the team is feeling before its next match. */
  vibes: number;
  /** What has been settled before this week's match. */
  before: { stage: string; events: Happening[]; ready?: Ready } | null;
  /** Events there have already been, so none comes round twice. */
  seen: string[];
  /** Fair play scores from the other sides, one for each match. */
  fairPlay: number[];
  /** Something someone was told at the pub, until they next play. */
  tip: Tip | null;
  /** The pub after our last match. */
  evening: Evening | null;
}
export const COMPETITIONS = ['cup', 'plate', 'shield', 'bluestepCup'] as const;
export type Knockout = (typeof COMPETITIONS)[number];
export type Competition = 'friendly' | 'league' | Knockout;
export interface Fixture {
  stage: string;
  competition: Competition;
  /** League number, or which tie in the round. Counted from 0. */
  slot: number;
  /** Which match within a league's round. 0 for a knockout tie. */
  game: number;
  teams: [string, string];
}
export interface Result extends Fixture {
  score: [number, number];
}
export interface Row {
  team: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  runsFor: number;
  runsAgainst: number;
  points: number;
}

export const LEAGUES = rules.season.leagues;
const SIZE = rules.season.teamsPerLeague;
const ROUNDS = rules.knockouts.rounds;
/** Winning in this one means playing in a final. */
export const ROUND_BEFORE_FINAL = ROUNDS[ROUNDS.length - 2];
/** A seed of its own for each thing in a season, so the order they are worked out in never matters. */
const seedFor = (season: SeasonState, ...what: (string | number)[]) => [...what.join('/')].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), season.seed ^ 2166136261) >>> 0;

/** A season with a new draw, seeded on what has gone before. */
export function newSeason(seed: number, number = 1, us = DEFAULT_TEAM, past: Past = freshPast()): SeasonState {
  const { pots, leagues } = makeDraw(past, us, LEAGUES, seed);
  const ours = leagues.find((l) => l.includes(us))!;
  const before = new Set(past.last?.met.map((m) => m.team));
  const others = shuffled(pots.flat().filter((id) => !ours.includes(id)), seed ^ 0xf41e);
  return { us, number, seed, leagues, pots, friendly: others.find((id) => !before.has(id)) ?? others[0], ...past, week: 0, results: [], vibes: vibesData.start, before: null, seen: [], fairPlay: [], tip: null, evening: null };
}

export const weekOf = (s: SeasonState) => calendar.weeks[s.week] as (typeof calendar.weeks)[number] | undefined;
export const isOver = (s: SeasonState) => s.week >= calendar.weeks.length;

// League

/** Everyone meets everyone once: one team stays put and the rest move round a place each time. */
export function leagueRound(s: SeasonState, league: number, round: number): [string, string][] {
  const [first, ...rest] = s.leagues[league];
  const turned = [...rest.slice(round), ...rest.slice(0, round)];
  const list = [first, ...turned];
  return Array.from({ length: SIZE / 2 }, (_, i): [string, string] => [list[i], list[SIZE - 1 - i]]);
}

export function table(s: SeasonState, league: number): Row[] {
  const rows = new Map(s.leagues[league].map((team): [string, Row] => [team, { team, played: 0, won: 0, drawn: 0, lost: 0, runsFor: 0, runsAgainst: 0, points: 0 }]));
  const games = s.results.filter((r) => r.competition === 'league' && r.slot === league);
  for (const g of games) add(rows, g);
  return rank([...rows.values()], games, (id) => seedFor(s, 'lots', id));
}
function add(rows: Map<string, Row>, { teams, score }: Result) {
  const { win, draw, loss } = rules.season.points;
  teams.forEach((id, i) => {
    const row = rows.get(id)!;
    const [us, them] = [score[i], score[1 - i]];
    row.played++;
    row.runsFor += us;
    row.runsAgainst += them;
    if (us > them) row.won++;
    else if (us < them) row.lost++;
    else row.drawn++;
    row.points += us > them ? win : us < them ? loss : draw;
  });
}
/** Sorts by points, then by each of the tie-breakers in data/rules.json in turn. */
export function rank(rows: Row[], games: Result[], lots: (id: string) => number, breakers = ['points', ...rules.season.tieBreakers]): Row[] {
  if (rows.length < 2 || !breakers.length) return rows;
  const [by, ...rest] = breakers;
  const value = VALUES[by](rows, games, lots);
  const groups = new Map<number, Row[]>();
  for (const r of rows) groups.set(value(r), [...(groups.get(value(r)) ?? []), r]);
  return [...groups].sort((a, b) => b[0] - a[0]).flatMap(([, tied]) => rank(tied, games, lots, rest));
}
const VALUES: Record<string, (rows: Row[], games: Result[], lots: (id: string) => number) => (r: Row) => number> = {
  points: () => (r) => r.points,
  /** Points from only the matches between the teams who are level. */
  headToHead: (rows, games) => {
    const own = new Map(rows.map((r): [string, Row] => [r.team, { ...r, points: 0 }]));
    for (const g of games) if (g.teams.every((t) => own.has(t))) add(own, g);
    return (r) => own.get(r.team)!.points;
  },
  runDifference: () => (r) => r.runsFor - r.runsAgainst,
  runsFor: () => (r) => r.runsFor,
  lots: (_, __, lots) => (r) => lots(r.team),
};
export const knowsTieBreaker = (id: string) => id in VALUES;

// Knockouts

const resultOf = (s: SeasonState, stage: string, competition: Competition, slot: number) => s.results.find((r) => r.stage === stage && r.competition === competition && r.slot === slot);
const side = (r: Result, won: boolean) => r.teams[r.score[0] > r.score[1] === won ? 0 : 1];

/** The ties in one round of a competition, or none if it has not been reached. */
export function ties(s: SeasonState, competition: Knockout, stage: string): Fixture[] {
  const round = ROUNDS.indexOf(stage);
  const make = (pairs: (string | undefined)[][]) =>
    pairs.every((p) => p.every(Boolean)) ? pairs.map((p, slot): Fixture => ({ stage, competition, slot, game: 0, teams: p as [string, string] })) : [];
  const pairUp = (from: Knockout, before: string, winners: boolean) => {
    const all = Array.from({ length: 16 >> ROUNDS.indexOf(before) >> 1 }, (_, i) => resultOf(s, before, from, i)).map((r) => r && side(r, winners));
    return make(Array.from({ length: all.length / 2 }, (_, i) => [all[i * 2], all[i * 2 + 1]]));
  };
  if (competition === 'bluestepCup') {
    const start = ROUNDS.indexOf(rules.knockouts.bluestepCup.startsAt);
    if (round < start) return [];
    return round === start ? pairUp('cup', ROUNDS[start - 1], false) : pairUp(competition, ROUNDS[round - 1], true);
  }
  if (round > 0) return pairUp(competition, ROUNDS[round - 1], true);
  if (s.results.filter((r) => r.competition === 'league').length < LEAGUES * (SIZE / 2) * (SIZE - 1)) return [];
  const tables = Array.from({ length: LEAGUES }, (_, l) => table(s, l));
  // The Cup's pattern of first and second places works the same way for the lower pairs.
  const step = rules.knockouts[competition][0] - 1;
  return make(rules.knockouts.cupLast16.map((tie) => tie.map((seat) => { const [league, place] = seat.split('-').map(Number); return tables[league - 1][place - 1 + step].team; })));
}
export function winnerOf(s: SeasonState, competition: Knockout): string | null {
  const final = resultOf(s, ROUNDS[ROUNDS.length - 1], competition, 0);
  return final ? side(final, true) : null;
}

// Week by week

/** Every match this week. */
export function fixtures(s: SeasonState): Fixture[] {
  const stage = weekOf(s)?.stage ?? '';
  if (stage === 'preseason') return [{ stage, competition: 'friendly', slot: 0, game: 0, teams: [s.us, s.friendly] }];
  const round = /^round(\d)$/.exec(stage);
  if (round) return s.leagues.flatMap((_, slot) => leagueRound(s, slot, Number(round[1]) - 1).map((teams, game): Fixture => ({ stage, competition: 'league', slot, game, teams })));
  return ROUNDS.includes(stage) ? COMPETITIONS.flatMap((c) => ties(s, c, stage)) : [];
}
export const isDone = (s: SeasonState, f: Fixture) => s.results.some((r) => same(r, f));
const same = (a: Fixture, b: Fixture) => a.stage === b.stage && a.competition === b.competition && a.slot === b.slot && a.game === b.game;
export const ourFixture = (s: SeasonState) => fixtures(s).find((f) => f.teams.includes(s.us)) ?? null;
export const toPlay = (s: SeasonState) => fixtures(s).filter((f) => !isDone(s, f));

export function record(s: SeasonState, f: Fixture, score: [number, number]) {
  if (isDone(s, f)) throw new Error(`Already played: ${f.stage} ${f.teams.join(' v ')}`);
  if (COMPETITIONS.includes(f.competition as Knockout) && score[0] === score[1]) throw new Error('A knockout match needs a winner');
  s.results.push({ stage: f.stage, competition: f.competition, slot: f.slot, game: f.game, teams: [...f.teams], score: [...score] });
}
/** Moves to the next week. Every match has to have been played. */
export function nextWeek(s: SeasonState) {
  if (toPlay(s).length) throw new Error('There are matches left to play this week');
  s.week++;
}

/** Friendlies are at Regent's Park, the final is at Finsbury Park and everything else is at Hyde Park. */
export function venueFor(stage: string) {
  const use = stage === 'preseason' ? 'friendly' : stage.startsWith('round') ? 'league' : stage;
  return PARKS.find((p) => p.use.includes(use))!.id;
}
/** Hot spells bring the baked ground on early, wet ones hold it back. Different each season. */
export function groundFor(s: SeasonState, stage: string): string {
  const park = PARKS.find((p) => p.id === venueFor(stage))!;
  const { day: usual } = calendar.weeks.find((w) => w.stage === stage)!;
  const { min, max } = calendar.groundShiftDays;
  const shift = createRng(seedFor(s, 'weather')).range(min, max);
  const day = new Date(Date.parse(`2001-${usual}`) + shift * 86_400_000).toISOString().slice(5, 10);
  const stages = park.groundStages as { id: string; from?: string }[];
  return ([...stages].reverse().find((g) => !g.from || g.from <= day) ?? stages[0]).id;
}
export function matchStage({ competition, stage }: Fixture): Stage {
  if (competition === 'friendly' || competition === 'league') return 'league';
  return stage === 'final' ? `${competition}Final` : 'knockout';
}

/** Gets a fixture ready to play. batFirst is which of its two teams bats first. */
const beforeThis = (s: SeasonState, f: Fixture) => (s.before?.stage === f.stage ? s.before : null);
/** How we are getting ready for our match. Change it, then save the season. */
export function readyFor(s: SeasonState, f: Fixture): Ready {
  if (!beforeThis(s, f)) s.before = { stage: f.stage, events: [] };
  return (s.before!.ready ??= usualReady(ourSquad(s.us), seedFor(s, 'away', f.stage)));
}
export const askOnceMore = (s: SeasonState, f: Fixture) => askAgain(readyFor(s, f), seedFor(s, 'ask', f.stage));
/** What happens before our match, if anything, and it has not been settled yet. */
export function eventBefore(s: SeasonState, f: Fixture): GameEvent | null {
  if (!f.teams.includes(s.us) || beforeThis(s, f)?.events.length) return null;
  return beforeMatch(seedFor(s, 'event', f.stage), { stage: f.stage, competition: f.competition, seen: s.seen });
}
/** Settles it. Returns what came of that. */
export function chooseBefore(s: SeasonState, f: Fixture, event: GameEvent, choice: string) {
  const h = decide(event, choice, seedFor(s, 'outcome', f.stage));
  s.before = { ...beforeThis(s, f), stage: f.stage, events: [h] };
  s.seen.push(event.id);
  return outcomeOf(h);
}
/** Takes the win without playing. */
export function claimWin(s: SeasonState, f: Fixture) {
  const [win, loss] = rules.season.walkoverScore;
  const { effects } = outcomeOf(s.before!.events[0]);
  record(s, f, f.teams[0] === s.us ? [win, loss] : [loss, win]);
  s.vibes = vibesNextWeek(changeVibes(s.vibes, effects.vibes ?? 0));
  s.fairPlay.push(rules.afterMatch.fairPlayScore.min);
}
export function createMatch(s: SeasonState, f: Fixture, o: { batFirst?: 0 | 1; us?: TeamSheet; difficulty?: string; watched?: boolean; /** Only one of our players is being played, so the rest need opponents they can handle. */ solo?: boolean; field?: string } = {}) {
  const seed = seedFor(s, 'match', f.stage, f.competition, f.slot, f.game);
  const batFirst = o.batFirst ?? (createRng(seed).next() < 0.5 ? 0 : 1);
  const level = difficulty(o.difficulty ?? null);
  const user = f.teams.indexOf(s.us);
  const tougher: Record<string, number> = matchTuning.opponentSkillTotal.laterRounds;
  // Real opponents take turns: different people each time we meet, starting further on each season.
  const turn = s.number - 1 + s.results.filter((r) => f.teams.every((t) => r.teams.includes(t))).length;
  const sheet = (id: string) => (id === s.us ? whoIsHere(o.us ?? ourSquad(id), ready!.away) : user < 0 ? opposition(id, undefined, matchTuning.opponentSkillTotal.withoutUs, s.strengths[id]) : o.watched && !o.solo ? opposition(id, level.opponentBoost, tougher[f.stage], s.strengths[id], turn) : opposition(id, level.simulatedBoost, 0, s.strengths[id], turn));
  const event = eventBefore(s, f);
  if (event) chooseBefore(s, f, event, usualChoice(event).id);
  const ready = user < 0 ? undefined : readyFor(s, f);
  const order = [f.teams[batFirst], f.teams[1 - batFirst]];
  const sheets = [sheet(order[0]), sheet(order[1])] as const;
  // A tip waits if whoever it was for cannot make it this week.
  const tip = user >= 0 && s.tip && sheets[order.indexOf(s.us)].players[s.tip.who] && !ready!.away.includes(s.tip.who) ? s.tip : null;
  return Match.create(...sheets, seed, {
    tip,
    user: user < 0 ? undefined : (order.indexOf(s.us) as 0 | 1),
    stage: matchStage(f),
    difficulty: o.watched ? level.id : undefined,
    venue: venueFor(f.stage),
    ground: groundFor(s, f.stage),
    vibes: s.vibes,
    before: user < 0 ? undefined : s.before!.events,
    ready,
    field: o.field,
    seen: s.seen,
  });
}
/** The secret final boss, for anyone who has won the Cup. Not part of the season's results. */
export const RIVAL = history.rival.id;
export function createRivalMatch(seed: number, o: { us: TeamSheet; difficulty: string; batFirst: boolean; field?: string }) {
  const them = opposition(RIVAL, difficulty(o.difficulty).opponentBoost, matchTuning.opponentSkillTotal.rival);
  const venue = venueFor('final');
  return Match.create(o.batFirst ? o.us : them, o.batFirst ? them : o.us, seed, { user: o.batFirst ? 0 : 1, stage: 'cupFinal', difficulty: o.difficulty, venue, field: o.field });
}
/** Takes how we feel after a match into the next one. */
export function keepVibes(s: SeasonState, m: Match) {
  if (m.ours === null) return;
  // Everyone goes to the pub, whatever happened.
  s.vibes = vibesNextWeek(changeVibes(vibesAtEnd(m), 'pubTrip'));
  if (s.tip && m.state.boosts.some((b) => b.who === s.tip!.who)) s.tip = null;
  s.fairPlay.push(m.fairPlay);
  s.seen.push(...m.state.events.filter((h) => h.inning).map((h) => h.event));
}
/** Tonight at the pub: what has been done so far, and what there is to do. */
export function eveningOf(s: SeasonState, f: Fixture) {
  if (s.evening?.stage !== f.stage) s.evening = newEvening(f.stage);
  return s.evening!;
}
export const tipsTonight = (s: SeasonState, f: Fixture, team: TeamSheet, legends: Player[] = []) => mentoring(team, readyFor(s, f).away, seedFor(s, 'mentor', f.stage), legends);
export const quizTonight = (s: SeasonState) => questionsFor(seedFor(s, 'quiz'), s.fairPlay.length - 1);
export function passOn(s: SeasonState, f: Fixture, tip: Tip) {
  eveningOf(s, f).tip = true;
  s.tip = tip;
}
export function finishQuiz(s: SeasonState, f: Fixture, right: number) {
  eveningOf(s, f).quiz = right;
  s.vibes = changeVibes(s.vibes, right * pub.quiz.vibes);
}
export function finishChicken(s: SeasonState, f: Fixture, place: number) {
  eveningOf(s, f).chicken = place;
  s.vibes = changeVibes(s.vibes, chickenVibes(place));
}
export function finishKaraoke(s: SeasonState, f: Fixture, place: number) {
  eveningOf(s, f).karaoke = place;
  s.vibes = changeVibes(s.vibes, karaokeVibes(place));
}
/** A match's score in the order the fixture lists the teams. */
export const scoreFor = (f: Fixture, m: Match): [number, number] => (m.state.teams[0].id === f.teams[0] ? m.score : [m.score[1], m.score[0]]);
export function simulateFixture(s: SeasonState, f: Fixture, o: { us?: TeamSheet; difficulty?: string } = {}) {
  const match = createMatch(s, f, o).simulate();
  record(s, f, scoreFor(f, match));
  keepVibes(s, match);
  return match;
}

/** How our season ended, or null while there is still something to play for. */
export const ourFinish = (s: SeasonState) => finishOf(s, s.us);
/** The same for anyone. */
function finishOf(s: SeasonState, team: string): { competition: Knockout; stage: string; won: boolean } | null {
  const last = [...s.results].reverse().find((r) => COMPETITIONS.includes(r.competition as Knockout) && r.teams.includes(team));
  if (!last) return null;
  const won = side(last, true) === team;
  if (won && last.stage !== ROUNDS[ROUNDS.length - 1]) return null;
  // Losing in the Cup's first round leads on to another competition.
  if (!won && last.competition === 'cup' && last.stage === ROUNDS[0]) return null;
  return { competition: last.competition as Knockout, stage: last.stage, won };
}
/** What the next draw needs to know. A season that was not finished does not count, so then it is what this one began with. */
export function pastOf(s: SeasonState): Past {
  if (!isOver(s) || !winnerOf(s, 'cup')) return { strengths: s.strengths, last: s.last };
  const finishes: Record<string, Finish> = {};
  const value = new Map<string, number>();
  s.leagues.forEach((_, league) => table(s, league).forEach((row, i) => {
    const finish = { place: i + 1, ...finishOf(s, row.team)! };
    const wins = s.results.filter((r) => r.competition === finish.competition && side(r, true) === row.team).length;
    finishes[row.team] = finish;
    // Points and runs only ever settle what the season's worth leaves level.
    value.set(row.team, worth(finish, wins) + row.points / 1e3 + (row.runsFor - row.runsAgainst) / 1e6);
  }));
  const order = [...value.keys()].sort((a, b) => value.get(b)! - value.get(a)!);
  const met = s.results.filter((r) => r.teams.includes(s.us)).map((r): Meeting => {
    const i = r.teams.indexOf(s.us);
    return { team: r.teams[1 - i], competition: r.competition, score: [r.score[i], r.score[1 - i]] };
  });
  return { strengths: drifted(s.strengths, order), last: { finishes, order, met } };
}
