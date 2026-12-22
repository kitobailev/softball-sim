import tuning from '../../data/at-bat.json';
import rules from '../../data/rules.json';
import venues from '../../data/venues.json';

export { tuning, rules };

export interface Skills {
  power: number;
  contact: number;
  discipline: number;
  speed: number;
  catching: number;
  throwing: number;
  pitching: number;
}

/** Reads a [value at skill 1, value at skill 10] pair. */
export function bySkill(pair: number[], skill: number): number {
  return pair[0] + ((pair[1] - pair[0]) * (skill - 1)) / 9;
}

const venue = venues.venues.find((v) => v.id === tuning.venue)!;
export const ground = venue.groundStages!.find((g) => g.id === tuning.groundStage)!;
