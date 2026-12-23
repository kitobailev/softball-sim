import history from '../../data/history.json';
import { difficulty, POSITIONS, type Player, type Position } from './config';
import { editionOf } from './edition';
import { Match, type MatchState } from './match';
import { createRng } from './rng';
import { ROUND_BEFORE_FINAL, type SeasonState } from './season';
import { boosted, substitute, type TeamSheet } from './team';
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

/** The Old Faces match: everyone who has come back and our veterans, against the rest of the squad. */
export interface OldFaces {
  name: string;
  venue: string;
  stage: string;
  /** Everyone on their side, with where they can play. Empty means anywhere. */
  side: { player: Player; positions: Position[] }[];
}
/** Null until enough legends are back, and for a team that has none. */
export function oldFaces(us: TeamSheet, book: LegendBook): OldFaces | null {
  const about = rulesOf(book.team)?.oldFacesMatch;
  const back = metBy(book);
  if (!about || back.length < about.needsLegends) return null;
  const veterans = editionOf(book.team)!.squad.players.filter((p) => p.veteran && us.players[p.id]);
  const side = [...back.map((l) => ({ player: l as Player, positions: l.positions })), ...veterans.map((p) => ({ player: us.players[p.id], positions: p.positions as Position[] }))].slice(0, POSITIONS.length);
  // Until everyone is back, some of our bench play for them.
  const spare = us.bench.filter((id) => !side.some((x) => x.player.id === id));
  const lent = side.length < POSITIONS.length ? spare.slice(side.length - POSITIONS.length) : [];
  side.push(...lent.map((id) => ({ player: us.players[id], positions: [] })));
  return { name: about.name, venue: about.venue, stage: about.stage, side };
}
export const OLD_FACES = 'old-faces';
export function oldFacesSheet({ name, side }: OldFaces, boost: { batting: number; fielding: number }, seed: number): TeamSheet {
  const free = [...POSITIONS];
  const fielding = {} as Record<Position, string>;
  // Whoever has the least choice goes first.
  const choices = (x: OldFaces['side'][number]) => x.positions.length || POSITIONS.length;
  for (const x of [...side].sort((a, b) => choices(a) - choices(b))) {
    const pos = x.positions.find((p) => free.includes(p)) ?? free[0];
    fielding[pos] = x.player.id;
    free.splice(free.indexOf(pos), 1);
  }
  const rng = createRng(seed);
  const order = side.map((x) => ({ id: x.player.id, at: rng.next() })).sort((a, b) => a.at - b.at);
  return {
    id: OLD_FACES,
    name,
    players: Object.fromEntries(side.map(({ player: { id, name: called, skills } }) => [id, { id, name: called, skills: boosted(skills, boost) }])),
    batting: order.map((x) => x.id),
    fielding,
    bench: [],
    planned: [],
  };
}
export function createOldFacesMatch(faces: OldFaces, seed: number, o: { us: TeamSheet; difficulty: string; batFirst: boolean; ground?: string; field?: string }) {
  // A team this good needs no help to be a match for us.
  const them = oldFacesSheet(faces, difficulty(o.difficulty).simulatedBoost, seed);
  return Match.create(o.batFirst ? o.us : them, o.batFirst ? them : o.us, seed, { user: o.batFirst ? 0 : 1, difficulty: o.difficulty, venue: faces.venue, ground: o.ground, field: o.field });
}

/** Listens for a team's secret code, one base at a time, or null if they have none. */
export function secretCode(team: string) {
  const code = rulesOf(team)?.secretCode;
  if (!code) return null;
  const { input, legend } = code;
  let sofar: string[] = [];
  return {
    /** What in the picture stands for each base. */
    bases: code.bases as Record<string, string>,
    /** Whether that was the next one, or a fresh start, and who it brings once they are all in. */
    tap(base: string): { right: boolean; who: string | null } {
      sofar.push(base);
      while (sofar.some((b, i) => b !== input[i])) sofar.shift();
      const right = sofar.length > 0;
      if (sofar.length < input.length) return { right, who: null };
      sofar = [];
      return { right, who: legend };
    },
  };
}
