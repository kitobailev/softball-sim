import history from '../../data/history.json';
import type { Player, Position } from './config';
import { editionOf } from './edition';
import type { MatchState } from './match';
import { ROUND_BEFORE_FINAL, type SeasonState } from './season';
import { substitute, type TeamSheet } from './team';
import type { Trait } from './traits';

/** Who has come back so far. Kept for good, whichever season it was in. */
export interface LegendBook {
  team: string;
  /** Has a reason to come back, but has not walked in yet. */
  earned: string[];
  /** Has walked in, and can be asked to play. */
  met: string[];
}
export interface Legend extends Player {
  trait: Trait;
  unlock: string;
  /** Empty if they can play anywhere. */
  positions: Position[];
  /** Seasons they were the whole league's MVP. */
  leagueMvp: number[];
}
export const newBook = (team: string): LegendBook => ({ team, earned: [], met: [] });

/** Former players of a team. A team with no edition has none. */
export function legendsOf(team: string): Legend[] {
  const list = editionOf(team)?.squad.legends ?? [];
  return list
    .filter((l) => l.agreedToAppear === true)
    .map((l) => ({
      id: l.id,
      name: l.name,
      skills: { ...l.skills },
      trait: l.trait,
      unlock: l.unlock,
      positions: l.positions as Position[],
      leagueMvp: history.leagueMvps.filter((m) => m.player === l.id).map((m) => m.season),
    }));
}
const rulesOf = (team: string) => editionOf(team)?.squad.legendRules ?? null;
export const reasonFor = (team: string, unlock: string) => (rulesOf(team)?.unlocks as Record<string, string>)[unlock];

/** Every reason for someone to come back, worked out from this season's matches so far. */
export const REASONS: Record<string, (matches: MatchState[], s: SeasonState) => boolean> = {
  winFirstMatch: (all) => all.some((m) => runs(m, true) > runs(m, false)),
  playThreeMatches: (all) => all.length >= 3,
  turnDoublePlay: (all) => all.some((m) => inTheField(m).some((e) => e.outs.length > 1)),
  fiveOutsAtFirst: (all) => all.flatMap(inTheField).flatMap((e) => e.outs).filter((o) => o.base === 1 && o.how !== 'caught').length >= 5,
  winWithoutErrors: (all) => all.some((m) => runs(m, true) > runs(m, false) && !inTheField(m).some((e) => e.result === 'error')),
  reachFinal: (_, s) => s.results.some((r) => r.stage === ROUND_BEFORE_FINAL && r.teams.includes(s.us) && r.score[r.teams.indexOf(s.us)] > r.score[1 - r.teams.indexOf(s.us)]),
};
const runs = (m: MatchState, ours: boolean) => m.line[ours ? m.user! : 1 - m.user!].reduce((a, b) => a + b, 0);
const inTheField = (m: MatchState) => m.log.filter((e) => e.half !== m.user);

/** Notes anyone who now has a reason to come back. */
export function earn(book: LegendBook, matches: MatchState[], s: SeasonState) {
  for (const l of legendsOf(book.team)) if (![...book.earned, ...book.met].includes(l.id) && REASONS[l.unlock](matches, s)) book.earned.push(l.id);
}
/** One at a time, so everyone gets a proper welcome. */
export function nextArrival(book: LegendBook): Legend | null {
  const id = book.earned.shift();
  return id ? welcome(book, id) : null;
}
export function welcome(book: LegendBook, id: string): Legend {
  book.earned = book.earned.filter((x) => x !== id);
  if (!book.met.includes(id)) book.met.push(id);
  return legendsOf(book.team).find((l) => l.id === id)!;
}
export const metBy = (book: LegendBook) => legendsOf(book.team).filter((l) => book.met.includes(l.id));

/** Whether a legend may join in this kind of match. Knockouts are for the current squad. */
export const guestsAllowed = (team: string, kind: string) => rulesOf(team)?.guestAllowedIn.includes(kind) ?? false;
/** Puts a guest on the bench, in place of any other. Null sends them home. */
export function invite(team: TeamSheet, guest: Legend | null) {
  for (const l of legendsOf(team.id)) if (team.players[l.id]) sendHome(team, l.id);
  if (!guest) return;
  team.players[guest.id] = { id: guest.id, name: guest.name, skills: { ...guest.skills } };
  team.bench.unshift(guest.id);
}
function sendHome(team: TeamSheet, id: string) {
  // Whoever made way for them is first on the bench.
  if (team.batting.includes(id)) substitute(team, team.bench[0], id);
  team.bench = team.bench.filter((x) => x !== id);
  team.planned = team.planned.filter((p) => p.on !== id && p.off !== id);
  delete team.players[id];
}

/** Listens for the secret code, one base at a time. Returns who it brings, once it is right. */
export function secretCode(team: string) {
  const code = rulesOf(team)?.secretCode;
  let sofar: string[] = [];
  return (base: string): string | null => {
    if (!code) return null;
    sofar = [...sofar, base].slice(-code.input.length);
    if (sofar.join() !== code.input.join()) return null;
    sofar = [];
    return code.legend;
  };
}
