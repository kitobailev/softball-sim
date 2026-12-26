import data from '../../data/vibes.json';
import { eventTuning } from './events';
import type { LogEntry, Match } from './match';
import { has, traitOf } from './traits';

export const vibesData = data;
export type VibesChange = keyof typeof data.changes;
const clamp = (v: number) => Math.min(data.max, Math.max(data.min, Math.round(v)));
export const isFull = (vibes: number) => vibes >= data.max;

/** A full meter stays full until it is spent, so a strikeout never wastes it. */
export function changeVibes(vibes: number, change: VibesChange | number, times = 1) {
  const by = (typeof change === 'number' ? change : data.changes[change]) * times;
  return isFull(vibes) && by < 0 ? vibes : clamp(vibes + by);
}
/** Some people's home runs, catches or match reports are worth more Vibes. */
export const vibesTimes = (id: string | undefined, trigger: string) => (id && traitOf(id)?.trigger === trigger && has(id, 'vibesMultiplier')) || 1;

/** What one finished at bat does to our Vibes. */
export function vibesFrom(vibes: number, e: LogEntry, weBat: boolean) {
  if (weBat) return e.result === 'homeRun' ? changeVibes(vibes, 'homeRun', vibesTimes(e.batter, 'homeRun')) : e.result === 'strikeout' ? changeVibes(vibes, 'strikeout') : vibes;
  let v = vibes;
  if (e.result === 'caught') v = changeVibes(v, 'catch', vibesTimes(e.fielder, 'routineCatch'));
  // One for the blooper reel
  if (e.result === 'error') v = changeVibes(v, 'blooper');
  if (e.outs.length > 1) v = changeVibes(v, 'doublePlay');
  return v;
}
/** Once the match is over: the result, then the match report. */
export function vibesAtEnd(match: Match) {
  const { state, ours, winner } = match;
  if (ours === null) return state.vibes;
  const { batting } = state.teams[ours];
  const reporter = Math.max(...batting.map((id) => vibesTimes(id, 'matchReport')));
  const result = winner === null ? state.vibes : changeVibes(state.vibes, winner === ours ? 'win' : 'loss');
  const manners = (match.fairPlay - eventTuning.fairPlay.usual) * eventTuning.fairPlay.vibesPerPoint;
  return changeVibes(changeVibes(changeVibes(result, manners), state.after ?? 0), 'matchReport', reporter);
}
/** A week later, some of it has worn off either way. */
export const vibesNextWeek = (vibes: number) => clamp(data.start + (vibes - data.start) * data.carry);
