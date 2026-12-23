import tuning from '../../data/draw.json';
import teamData from '../../data/teams.json';
import type { Competition, Knockout } from './season';
import { createRng, shuffled } from './rng';

/** How a team did over a whole season. */
export interface Finish {
  /** Where they came in their league, from 1. */
  place: number;
  competition: Knockout;
  /** The last round they played in that competition. */
  stage: string;
  won: boolean;
}
/** A match we had last season, told from our side. */
export interface Meeting {
  team: string;
  competition: Competition;
  score: [number, number];
}
/** What the next draw needs to know of the last season to be finished. */
export interface LastSeason {
  finishes: Record<string, Finish>;
  /** Everyone, best season first. */
  order: string[];
  met: Meeting[];
}
/** Every team's strength as it stands, and the last finished season if there has been one. */
export interface Past {
  strengths: Record<string, number>;
  last: LastSeason | null;
}
export const freshPast = (): Past => ({ strengths: Object.fromEntries(teamData.teams.map((t) => [t.id, t.strength])), last: null });

const { drift } = tuning;
/** A place in the order as a strength, so that the best season is worth the most. */
const asStrength = (at: number, of: number) => drift.max - ((drift.max - drift.min) * at) / (of - 1);
/** Teams get a little better or worse with their results, and nobody runs away with it for ever. */
export function drifted(strengths: Past['strengths'], order: string[]): Past['strengths'] {
  return Object.fromEntries(order.map((id, at) => {
    const now = strengths[id];
    const next = now + (asStrength(at, order.length) - now) * drift.towardsResults + (drift.middle - now) * drift.towardsMiddle;
    return [id, Math.round(Math.min(drift.max, Math.max(drift.min, next)) * 100) / 100];
  }));
}
/** Everyone, best first. Mostly on last season, or on strength alone if there has not been one. Lots settle any ties. */
export function ranked({ strengths, last }: Past, seed: number): string[] {
  const share = last ? tuning.lastSeasonShare : 0;
  const at = new Map(last?.order.map((id, i) => [id, asStrength(i, last.order.length)]));
  const value = (id: string) => share * (at.get(id) ?? 0) + (1 - share) * strengths[id];
  return shuffled(Object.keys(strengths).sort(), seed).sort((a, b) => value(b) - value(a));
}
/**
 * One team from each pot for every league, in a random order that also settles who plays whom and when.
 * We are drawn with new opponents, apart from one now and then.
 */
export function makeDraw(past: Past, us: string, leagues: number, seed: number) {
  const rng = createRng(seed);
  const order = ranked(past, rng.next() * 2 ** 32);
  const pots = Array.from({ length: order.length / leagues }, (_, p) => order.slice(p * leagues, (p + 1) * leagues));
  const balls = pots.map((pot) => shuffled(pot, rng.next() * 2 ** 32));
  const ours = balls.find((pot) => pot.includes(us))!.indexOf(us);
  const before = new Set(past.last?.met.filter((m) => m.competition === 'league').map((m) => m.team));
  let again = 0;
  for (const p of shuffled(balls.map((_, i) => i), rng.next() * 2 ** 32)) {
    const pot = balls[p];
    if (!before.has(pot[ours]) || ++again <= tuning.repeats) continue;
    const other = pot.findIndex((id) => id !== us && !before.has(id));
    if (other < 0) continue;
    again--;
    [pot[ours], pot[other]] = [pot[other], pot[ours]];
  }
  return { pots, leagues: Array.from({ length: leagues }, (_, l) => shuffled(balls.map((pot) => pot[l]), rng.next() * 2 ** 32)) };
}
/** What a season was worth, for putting everyone in order. */
export const worth = (f: Finish, wins: number) => tuning.worth.place[f.place - 1] + wins * tuning.worth.win[f.competition];
