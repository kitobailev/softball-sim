import calendar from '../../data/calendar.json';
import data from '../../data/events.json';
import type { Skills } from './config';
import { createRng, type Rng } from './rng';
import { substitute, type TeamSheet } from './team';
import type { VibesChange } from './vibes';

/** A change to someone's skills for some innings. 'depth' is how far the outfielders move, in feet. */
export interface Boost {
  /** Which side it helps or hinders, or null for both. */
  side: 0 | 1 | null;
  /** One person only, if this is set. */
  who?: string;
  skill: keyof Skills | 'all' | 'depth';
  by: number;
  from: number;
  to: number;
}
type When = 'all' | 'first' | 'early' | 'last' | 'late' | 'now' | 'rest';
export interface BoostPlan {
  who: 'us' | 'them' | 'both';
  skill: Boost['skill'];
  by: number;
  when: When;
}
/** Everything a choice can do to a match. */
export interface Effects {
  vibes?: number | VibesChange;
  /** Vibes once the match is over. */
  after?: number;
  fairPlay?: number;
  boosts?: BoostPlan[];
  /** This many of us miss this many innings. */
  late?: { players: number; innings: number };
  /** Innings fewer than usual. */
  fewer?: number;
  /** The ground is as hard as it gets there. */
  driest?: boolean;
  wet?: boolean;
  /** Where the batter's count starts. */
  count?: { balls: number; strikes: number };
  /** No match at all. */
  walkover?: boolean;
}
export interface Outcome {
  chance?: number;
  say: string;
  effects: Effects;
}
export interface Choice {
  id: string;
  label: string;
  usual?: boolean;
  leagueOnly?: boolean;
  outcomes: Outcome[];
}
export interface GameEvent {
  id: string;
  name: string;
  phase: string;
  weight: number;
  text: string;
  choices: Choice[];
  /** What has to be going on in the match. */
  when?: 'weBat' | 'theyBat' | 'runnerOn' | 'newInnings' | 'ourHomeRun';
  months?: number[];
  competitions?: string[];
  wetOnly?: boolean;
}
/** Something that happened and what was done about it. Kept with the match, so reports can mention it. */
export interface Happening {
  event: string;
  choice: string;
  /** Which of the choice's outcomes it was. */
  outcome: number;
  /** 0 is before the match. */
  inning: number;
  /** At bats played by then. */
  at: number;
}

export const EVENTS = data.events as GameEvent[];
export const eventTuning = data;
/** Events that have been renamed since someone may have saved a match with them in. */
const RENAMED: Record<string, string> = { 'england-match': 'big-match' };
export const eventBy = (id: string) => EVENTS.find((e) => e.id === (RENAMED[id] ?? id))!;
export const usualChoice = (e: GameEvent) => e.choices.find((c) => c.usual)!;
export const outcomeOf = (h: Pick<Happening, 'event' | 'choice' | 'outcome'>) => eventBy(h.event).choices.find((c) => c.id === h.choice)!.outcomes[h.outcome];
/** Choices that make sense for this match. */
export const choicesFor = (e: GameEvent, competition?: string) => e.choices.filter((c) => !c.leagueOnly || competition === 'league');

function weighted(list: GameEvent[], weight: (e: GameEvent) => number, rng: Rng): GameEvent | null {
  let left = rng.next() * list.reduce((sum, e) => sum + weight(e), 0);
  return list.find((e) => (left -= weight(e)) < 0) ?? null;
}
/** What happens before a match, if anything. Nothing happens twice in a season. */
export function beforeMatch(seed: number, o: { stage: string; competition: string; seen: string[] }): GameEvent | null {
  const rng = createRng(seed);
  if (rng.next() >= data.chancePerMatch.preMatch) return null;
  const month = Number(calendar.weeks.find((w) => w.stage === o.stage)!.day.slice(0, 2));
  const possible = EVENTS.filter((e) => e.phase === 'preMatch' && !o.seen.some((id) => eventBy(id) === e) && (!e.months || e.months.includes(month)) && (!e.competitions || e.competitions.includes(o.competition)));
  return weighted(possible, (e) => e.weight, rng);
}
/** What will happen during a match, if anything, and the at bat it waits for. Nothing that has been seen lately, unless there is nothing else. */
export function duringMatch(seed: number, wet: boolean, seen: string[] = []): { id: string; from: number; seed: number } | null {
  const rng = createRng(seed ^ 0x0e7e);
  if (rng.next() >= data.chancePerMatch.inMatch) return null;
  const possible = EVENTS.filter((e) => e.phase === 'inMatch' && (!e.wetOnly || wet));
  const fresh = possible.filter((e) => !seen.some((id) => eventBy(id) === e));
  const event = weighted(fresh.length ? fresh : possible, (e) => e.weight, rng);
  return event && { id: event.id, from: 6 + Math.floor(rng.next() * 30), seed };
}
/** Chance decides between a choice's outcomes, always the same way for the same match. */
export function decide(event: GameEvent, choice: string, seed: number, inning = 0, at = 0): Happening {
  const { outcomes } = event.choices.find((c) => c.id === choice)!;
  let left = createRng(seed ^ 0x0dd5).next();
  const found = outcomes.findIndex((o) => (left -= o.chance ?? 1) < 0);
  return { event: event.id, choice, outcome: Math.max(0, found), inning, at };
}
/** Turns "the last innings" and so on into innings numbers. */
export function boost({ who, skill, by, when }: BoostPlan, us: 0 | 1, inning: number, innings: number): Boost {
  const spans: Record<When, [number, number]> = { all: [1, 99], first: [1, 1], early: [1, Math.ceil(innings / 2)], last: [innings, 99], late: [Math.ceil(innings / 2) + 1, 99], now: [inning, inning], rest: [inning, 99] };
  const [from, to] = spans[when];
  return { side: who === 'both' ? null : who === 'us' ? us : us === 0 ? 1 : 0, skill, by, from, to };
}
/** Some starters are not here yet. Others take their places until they are. The pitcher always makes it. */
export function arriveLate(team: TeamSheet, { players, innings }: { players: number; innings: number }, seed: number, total: number) {
  const rng = createRng(seed ^ 0x1a7e);
  // Never someone who is due to make way later, or whoever was coming on for them would miss out.
  const starters = team.batting.filter((id) => team.fielding.P !== id && !team.planned.some((p) => p.off === id));
  const reserves = [...team.bench];
  for (let i = 0; i < players && reserves.length; i++) {
    const [off] = starters.splice(Math.floor(rng.next() * starters.length), 1);
    const on = reserves.shift()!;
    substitute(team, on, off);
    team.planned = team.planned.filter((p) => p.on !== on && p.on !== off && p.off !== off);
    if (innings < total) team.planned.push({ afterInnings: innings, on: off, off: on });
    else team.bench = team.bench.filter((id) => id !== off);
  }
}
