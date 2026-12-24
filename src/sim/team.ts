import general from '../../data/general.json';
import history from '../../data/history.json';
import names from '../../data/names.json';
import skillData from '../../data/skills.json';
import teams from '../../data/teams.json';
import { matchTuning, POSITIONS, type Player, type Position, type Skills } from './config';
import { editionOf, type Edition } from './edition';
import { createRng, shuffled, type Rng } from './rng';
import { ownId } from './traits';

export interface Substitution {
  afterInnings: number;
  on: string;
  off: string;
}
export interface TeamSheet {
  id: string;
  name: string;
  players: Record<string, Player>;
  batting: string[];
  fielding: Record<Position, string>;
  bench: string[];
  planned: Substitution[];
}

const FIELDING_SKILLS: (keyof Skills)[] = ['catching', 'throwing', 'pitching'];
const teamName = (id: string) => teams.teams.find((t) => t.id === id)!.name;

/** The same team, with whatever anyone has been called since. */
export function renamed(team: TeamSheet, names: Record<string, string>): TeamSheet {
  return { ...team, players: Object.fromEntries(Object.entries(team.players).map(([id, p]) => [id, names[id] ? { ...p, name: names[id] } : p])) };
}
/** The person's own team: the real squad if it has an edition, or a made-up one as good as its record, within reason. */
export function ourSquad(id: string): TeamSheet {
  const edition = editionOf(id);
  return edition ? realSquad(edition) : madeUpSquad(id);
}
function realSquad({ squad }: Edition): TeamSheet {
  const available = squad.players.filter((p) => p.agreedToAppear === true);
  const { batting, fielding, plannedSubstitutions } = squad.defaultLineup;
  return {
    id: squad.teamId,
    name: teamName(squad.teamId),
    players: Object.fromEntries(available.map((p) => [p.id, { id: p.id, name: p.name, skills: { ...p.skills } }])),
    batting: [...batting],
    fielding: { ...fielding },
    bench: available.map((p) => p.id).filter((id) => !batting.includes(id)),
    planned: plannedSubstitutions.map(({ afterInnings, on, off }) => ({ afterInnings, on, off })),
  };
}

/** Real people met as opponents have ids of their own, so nothing that belongs to them on their own side comes with them. */
const VISITOR = 'vs-';
/** Who a real opponent is, or null for anybody else. */
export const visitorOf = (id: string) => (id.startsWith(VISITOR) ? id.slice(VISITOR.length) : null);
const OUTFIELD: Position[] = ['LF', 'LC', 'RC', 'RF'];
/** Who plays where, with whoever is earliest in the list getting a game first. Outfielders can play anywhere in the outfield, and everyone else only where they really play. */
function fielded(edition: Edition, order: string[]): Partial<Record<Position, string>> {
  const can = new Map(edition.squad.players.map((p) => {
    const own = p.positions as Position[];
    return [p.id, POSITIONS.filter((pos) => own.includes(pos) || (OUTFIELD.includes(pos) && own.some((x) => OUTFIELD.includes(x))))];
  }));
  const at: Partial<Record<Position, string>> = {};
  // Finds somebody a place, moving others to another of theirs if that makes room.
  const place = (who: string, tried: Set<Position>): boolean => can.get(who)!.some((pos) => {
    if (tried.has(pos)) return false;
    tried.add(pos);
    if (at[pos] && !place(at[pos], tried)) return false;
    at[pos] = who;
    return true;
  });
  for (const who of order) place(who, new Set());
  return at;
}
/** The ten who come along on a given turn. The usual ten come first, and after that whoever has played least, so everyone gets a game. */
function whoseTurn(edition: Edition, turn: number): { batting: string[]; fielding: Record<Position, string> } {
  const { players, batting, fielding } = realSquad(edition);
  const games = new Map(Object.keys(players).map((id) => [id, 0]));
  let now = fielding;
  for (let n = 0; n <= turn; n++) {
    if (n) {
      const order = shuffled([...games.keys()], n).sort((a, b) => games.get(a)! - games.get(b)!);
      const next = fielded(edition, order);
      // With too few people for every position, the usual ten play.
      now = POSITIONS.every((pos) => next[pos]) ? (next as Record<Position, string>) : fielding;
    }
    for (const id of Object.values(now)) games.set(id, games.get(id)! + 1);
  }
  // Everyone bats where whoever usually plays their position does.
  return { fielding: now, batting: batting.map((id) => now[POSITIONS.find((pos) => fielding[pos] === id)!]) };
}
/** A real team met as opponents: ten of them, each as good at one thing next to another as they really are. */
function visitors(edition: Edition, total: number, boost: { batting: number; fielding: number }, turn: number): TeamSheet {
  const { id, name, players } = realSquad(edition);
  const { batting, fielding } = whoseTurn(edition, turn);
  const as = (who: string) => `${VISITOR}${who}`;
  // Every other batter gets the point that keeps a different ten as hard to beat as the usual one.
  const points = (slot: number) => total + (turn && slot % 2 === 0 && slot / 2 < matchTuning.opponentSkillTotal.standIns ? 1 : 0);
  return {
    id,
    name,
    players: Object.fromEntries(batting.map((who, slot) => [as(who), { id: as(who), name: players[who].name, skills: boosted(scaled(players[who].skills, points(slot)), boost) }])),
    batting: batting.map(as),
    fielding: Object.fromEntries(POSITIONS.map((pos) => [pos, as(fielding[pos])])) as Record<Position, string>,
    bench: [],
    planned: [],
  };
}
/** The same shape of player with a different number of points. */
function scaled(skills: Skills, total: number): Skills {
  const keys = Object.keys(skills) as (keyof Skills)[];
  const share = total / keys.reduce((sum, k) => sum + skills[k], 0);
  const out = lowest();
  const short = (k: keyof Skills) => (out[k] < skillData.startingMax ? skills[k] * share - out[k] : -Infinity);
  for (let left = total - keys.reduce((sum, k) => sum + out[k], 0); left > 0; left--) {
    const k = keys.reduce((a, b) => (short(b) > short(a) ? b : a));
    if (short(k) === -Infinity) break;
    out[k]++;
  }
  return out;
}

const seedOf = (id: string) => [...id].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0), 7);
/** Shares points between the skills until they come to the total. */
function shareOut(skills: Skills, total: number, rng: Rng) {
  const keys = Object.keys(skills) as (keyof Skills)[];
  for (let left = total - keys.reduce((sum, k) => sum + skills[k], 0); left > 0; ) {
    const k = keys[Math.floor(rng.next() * keys.length)];
    if (skills[k] < skillData.startingMax) {
      skills[k]++;
      left--;
    }
  }
}
const lowest = () => Object.fromEntries(skillData.skills.map((s) => [s.id, skillData.startingMin])) as unknown as Skills;

function madeUpSquad(id: string): TeamSheet {
  const { size, skillTotal } = general.squad;
  // A better team in real life starts better, though not by as much, so everyone has a chance
  const total = Math.round(skillTotal.base + skillTotal.perStrength * teams.teams.find((t) => t.id === id)!.strength);
  const rng = createRng(seedOf(id) ^ 0x5a11);
  // Drawn apart from their skills, so nobody's name changes if the balance does
  const who = createRng(seedOf(id) ^ 0x3a3e);
  const pool = [...names.first];
  const list = Array.from({ length: size }, (_, i): Player => {
    const skills = lowest();
    if (i === 0) skills.pitching = 6;
    shareOut(skills, total, rng);
    return { id: ownId(id, i + 1), name: pool.splice(Math.floor(who.next() * pool.length), 1)[0], skills };
  });
  const starters = list.slice(0, POSITIONS.length).map((p) => p.id);
  return {
    id,
    name: teamName(id),
    players: Object.fromEntries(list.map((p) => [p.id, p])),
    batting: starters,
    fielding: Object.fromEntries(POSITIONS.map((pos, i) => [pos, starters[i]])) as Record<Position, string>,
    bench: list.slice(POSITIONS.length).map((p) => p.id),
    planned: [],
  };
}

/** The same skills, all a little better or worse to suit the level. */
export const boosted = (skills: Skills, boost: { batting: number; fielding: number }) =>
  Object.fromEntries((Object.keys(skills) as (keyof Skills)[]).map((k) => [k, Math.min(skillData.max, Math.max(1, skills[k] + boost[FIELDING_SKILLS.includes(k) ? 'fielding' : 'batting']))])) as unknown as Skills;

/** A team as good as its record. Everybody in it is made up unless it has an edition. The same team always gets the same players. boost raises or lowers every skill, and extra is points to share between them. Their strength moves from season to season, and who they are does not. A real team has more people than places, so turn says which of them come. */
export function opposition(id: string, boost = { batting: 0, fielding: 0 }, extra = 0, strength?: number, turn = 0): TeamSheet {
  const team = [...teams.teams, history.rival].find((t) => t.id === id)!;
  // Whoever has this team as their own meets the same people.
  const who = teams.teams.some((t) => t.id === id) ? Object.values(madeUpSquad(id).players) : [];
  const pool = [...names.first];
  const other = createRng(seedOf(id) ^ 0x3a3e);
  const total = Math.round(matchTuning.opponentSkillTotal.base + matchTuning.opponentSkillTotal.perStrength * (strength ?? team.strength)) + extra;
  const edition = editionOf(id);
  if (edition) return visitors(edition, total, boost, turn);
  const rng = createRng(seedOf(id));
  const list = POSITIONS.map((pos, i): Player => {
    const name = who[i]?.name ?? pool.splice(Math.floor(other.next() * pool.length), 1)[0];
    const skills = lowest();
    if (pos === 'P') skills.pitching = 6;
    shareOut(skills, total, rng);
    return { id: `${id}-${i + 1}`, name, skills: boosted(skills, boost) };
  });
  return {
    id,
    name: team.name,
    players: Object.fromEntries(list.map((p) => [p.id, p])),
    batting: shuffled(list.map((p) => p.id), seedOf(id) ^ 0x0bad),
    fielding: Object.fromEntries(POSITIONS.map((pos, i) => [pos, list[i].id])) as Record<Position, string>,
    bench: [],
    planned: [],
  };
}

/** Brings someone on. They take the same batting slot and fielding position. */
export function substitute(team: TeamSheet, on: string, off: string) {
  const slot = team.batting.indexOf(off);
  const seat = team.bench.indexOf(on);
  if (slot < 0 || seat < 0) throw new Error(`Cannot bring ${on} on for ${off}`);
  team.batting[slot] = on;
  team.bench[seat] = off;
  for (const pos of POSITIONS) if (team.fielding[pos] === off) team.fielding[pos] = on;
}
export function swapBatting(team: TeamSheet, a: string, b: string) {
  team.batting = team.batting.map((id) => (id === a ? b : id === b ? a : id));
}
export function swapFielding(team: TeamSheet, a: string, b: string) {
  for (const pos of POSITIONS) {
    const id = team.fielding[pos];
    team.fielding[pos] = id === a ? b : id === b ? a : id;
  }
}
export const positionOf = (team: TeamSheet, id: string) => POSITIONS.find((pos) => team.fielding[pos] === id);
