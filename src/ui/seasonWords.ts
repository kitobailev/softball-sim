import calendar from '../../data/calendar.json';
import { rules } from '../sim/config';
import { COMPETITIONS, LEAGUES, table, weekOf, type Fixture, type SeasonState } from '../sim/season';
import { text } from './words';

/** What a match is for, and what its result means. */
const words = text.season;
const ROUNDS = rules.knockouts.rounds;
export const put = (line: string, values: Record<string, string>) => line.replace(/\{(\w+)\}/g, (_, k: string) => values[k]);
/** Such as 'Mid-May'. No season says which year it is, so it never goes out of date. */
export const partOf = (day: string) => {
  const [month, date] = day.split('-').map(Number);
  return put(words.parts[date <= 10 ? 0 : date <= 20 ? 1 : 2], { month: words.months[month - 1] });
};
/** When in the summer a stage of the season is played. */
export const dayOf = (stage: string) => {
  const week = calendar.weeks.find((w) => w.stage === stage);
  return week && partOf(week.day);
};
const theRound = (stage: string) => words.outIn[stage as keyof typeof words.outIn];
const nextRound = (stage: string) => theRound(ROUNDS[ROUNDS.indexOf(stage) + 1]).replace(/^the /, '');
export const goesTo = (place: number) => words.competitions[COMPETITIONS.find((c) => c !== 'bluestepCup' && rules.knockouts[c].includes(place))!];
/** Where we are in our league. */
export function standing(s: SeasonState) {
  const league = s.leagues.findIndex((l) => l.includes(s.us));
  const rows = table(s, league);
  const at = rows.findIndex((r) => r.team === s.us);
  return { league: `${league + 1}`, place: words.places[at], goes: goesTo(at + 1), row: rows[at] };
}
/** One thing about a team we have been drawn with, from what has happened in the game and nothing else. */
export function aboutOpponent(s: SeasonState, team: string): string {
  const say = words.drawShow;
  const pot = s.pots!.findIndex((p) => p.includes(team));
  const before = s.last?.finishes[team];
  if (!before) return pot ? put(say.seeds[1], { from: `${pot * LEAGUES + 1}`, to: `${(pot + 1) * LEAGUES}` }) : say.seeds[0];
  const cup = (id: Fixture['competition']) => (id === 'league' ? 'league' : words.competitions[id]);
  // The biggest match we had with them says more than anything they did without us.
  const met = s.last!.met.filter((m) => m.team === team && m.competition !== 'friendly').at(-1);
  if (met) {
    const [us, them] = met.score;
    return put(us > them ? say.beat : us < them ? say.lostTo : say.drewWith, { score: `${Math.max(us, them)} to ${Math.min(us, them)}`, cup: cup(met.competition) });
  }
  if (before.won) return put(say.won, { cup: cup(before.competition) });
  if (before.stage === 'final') return put(say.final, { cup: cup(before.competition) });
  if (before.stage === 'semiFinal') return put(say.semi, { cup: cup(before.competition) });
  return put(say.place, { place: words.places[before.place - 1] });
}
/** What this match is for. */
export function stakes(s: SeasonState, f: Fixture): string {
  const say = words.stakes;
  if (f.competition === 'friendly') return say.friendly;
  if (f.competition === 'league') {
    const { row, ...now } = standing(s);
    return row.played ? put(say.league, now) : say.firstRound;
  }
  return f.stage === 'final' ? put(say.final, { cup: words.competitions[f.competition] }) : put(say.knockout, { next: nextRound(f.stage) });
}
/** What the week's result means for us. */
export function verdict(s: SeasonState): string {
  const say = words.verdict;
  const r = s.results.find((x) => x.stage === weekOf(s)!.stage && x.teams.includes(s.us));
  if (!r) return say.watching;
  const us = r.teams.indexOf(s.us);
  const gap = r.score[us] - r.score[1 - us];
  if (r.competition === 'friendly') return gap > 0 ? say.friendlyWon : gap < 0 ? say.friendlyLost : say.friendlyDrawn;
  if (r.competition === 'league') {
    const { row, ...now } = standing(s);
    return put(row.played === rules.season.teamsPerLeague - 1 ? say.leagueDone : say.league, now);
  }
  if (r.stage === 'final') return gap > 0 ? put(say.champions, { cup: words.competitions[r.competition] }) : say.runnersUp;
  if (gap > 0) return put(say.through, { next: nextRound(r.stage) });
  return r.competition === 'cup' && ROUNDS[ROUNDS.indexOf(r.stage) + 1] === rules.knockouts.bluestepCup.startsAt ? say.secondChance : put(say.out, { round: theRound(r.stage) });
}
