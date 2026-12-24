import data from '../../data/appeals.json';
import { mix } from './pub';
import { createRng } from './rng';

/** out is the batter, caught. outAndOn leaves whoever was on first with second as well. */
export type Ruling = 'ball' | 'strike' | 'nothing' | 'out' | 'outAndOn';
export interface UmpireCall {
  id: string;
  when: 'weBat' | 'theyBat' | 'leadOff';
  /** Who has to be on base for it to make sense. */
  needs?: 'runnerOnFirst';
  /** Whether the umpire has got it wrong. */
  mistake: boolean;
  rule: string;
  fact: string;
  is: string | number | boolean;
  pitch?: { feet: number; at: string; did: string };
  happened?: 'caught' | 'caught foul';
  right?: Ruling;
  /** What it becomes if nobody spots the mistake. */
  wrong?: Ruling;
  text: string;
  call: string;
  /** If there has been a mistake, the first is the reason why. If not, none of them is. */
  reasons: string[];
  why: string;
}
/** A call still to come, and the at bat it waits for. */
export interface UmpireDue {
  from: number;
  mistake: boolean;
  seed: number;
}
export type Appeal = 'right' | 'wrongReason' | 'noMistake';
export const appeals = data;
export const CALLS = data.calls as UmpireCall[];
export const callBy = (id: string) => CALLS.find((c) => c.id === id)!;

/** Whether this match will have a call to think about. It has chances of its own, so nothing else about the match changes. */
export function umpireFor(seed: number): UmpireDue | null {
  const rng = createRng(seed ^ 0x0c41);
  if (rng.next() >= data.chance) return null;
  return { mistake: rng.next() < data.chanceOfMistake, from: data.from + Math.floor(rng.next() * data.within), seed };
}
/** One that fits what is going on. A new innings is too good a chance to miss. */
export function pickCall(due: UmpireDue, now: Record<UmpireCall['when'] | 'runnerOnFirst', boolean>): UmpireCall | null {
  const possible = mix(CALLS.filter((c) => c.mistake === due.mistake && now[c.when] && (!c.needs || now[c.needs])), due.seed);
  return possible.find((c) => c.when === 'leadOff') ?? possible[0] ?? null;
}
export const countAfter = (r: Ruling = 'nothing') => ({ balls: +(r === 'ball'), strikes: +(r === 'strike') });
/** The reasons in any order, always the same for a match. */
export const reasonsFor = (c: UmpireCall, seed: number) => mix(c.reasons, seed);
