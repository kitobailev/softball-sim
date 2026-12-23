import data from '../../data/teams.json';
import text from '../../data/text.json';
import { DEFAULT_TEAM } from './edition';

export type Team = (typeof data.teams)[number];
export const TEAMS = data.teams;
export const teamBy = (id: string | null) => TEAMS.find((t) => t.id === id) ?? null;

/** Nobody looks for The Crabs under T. */
const sortName = (t: Team) => t.name.replace(/^The /i, '').toUpperCase();
const others = TEAMS.filter((t) => t.id !== DEFAULT_TEAM).sort((a, b) => sortName(a).localeCompare(sortName(b), 'en'));
export interface Group {
  id: string;
  name: string;
  teams: Team[];
}
/** The most teams in a group, so that a whole group fits on the screen. */
const FITS = 8;
/** Everyone else, in runs of letters short enough to see at once. */
export const byLetter = (): Group[] => {
  const runs: Team[][] = [];
  for (const letter of new Set(others.map((t) => sortName(t)[0]))) {
    const with_ = others.filter((t) => sortName(t)[0] === letter);
    const last = runs.at(-1);
    if (last && last.length + with_.length <= FITS) last.push(...with_);
    else runs.push(with_);
  }
  return runs.map((teams) => {
    const [from, to] = [sortName(teams[0])[0], sortName(teams.at(-1)!)[0]];
    return { id: from, name: from === to ? from : `${from}-${to}`, teams };
  });
};
/** Everyone else, by the league they were in last time. */
export const byLeague = (): Group[] => [...new Set(TEAMS.map((t) => t.league))].sort((a, b) => a - b).map((n) => ({ id: `${n}`, name: `${n}`, teams: others.filter((t) => t.league === n) }));

/** How good a team is, in words. */
export const strengthOf = (t: Team) => text.team.strengths.filter((s) => t.strength >= s.from).at(-1)!.name;
