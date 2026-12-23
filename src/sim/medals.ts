import data from '../../data/medals.json';
import { mvpOf, ourSide } from './facts';
import type { MatchState } from './match';

export interface Medal {
  id: string;
  /** Everyone who shares it. */
  names: string[];
  n: number;
}
/** A season's medals, kept for good. */
export interface MedalList {
  number: number;
  medals: Medal[];
}
export const awardIds = () => data.awards.map((a) => a.id);
export const awardBy = (id: string) => data.awards.find((a) => a.id === id)!;

/** Who on our side did most of each thing over a season. */
export function seasonMedals(matches: MatchState[]): Medal[] {
  const names = new Map<string, string>();
  const counts = new Map<string, Map<string, number>>();
  const add = (of: string, id: string | undefined, n = 1) => {
    if (!id || !names.has(id) || !n) return;
    const tally = counts.get(of) ?? new Map<string, number>();
    counts.set(of, tally.set(id, (tally.get(id) ?? 0) + n));
  };
  for (const m of matches) {
    const us = ourSide(m);
    for (const p of Object.values(m.teams[us].players)) names.set(p.id, p.name);
    add('mvp', mvpOf(m, us));
    for (const e of m.log) {
      if (e.half === us) {
        add('batted', e.batter, e.runs.length);
        if (e.result === 'homeRun') add('beamers', e.batter);
        for (const id of e.runs) add('scored', id);
      } else {
        if (e.result === 'caught') add('catches', e.fielder);
        if (e.result === 'strikeout') add('strikeouts', e.pitcher);
      }
    }
  }
  return data.awards.flatMap(({ id, of, atLeast }): Medal[] => {
    const all = [...(counts.get(of) ?? [])];
    const n = Math.max(0, ...all.map((x) => x[1]));
    return n < atLeast ? [] : [{ id, n, names: all.filter((x) => x[1] === n).map((x) => names.get(x[0])!) }];
  });
}
