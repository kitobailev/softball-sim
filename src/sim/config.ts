import tuning from '../../data/at-bat.json';
import matchTuning from '../../data/match.json';
import rules from '../../data/rules.json';
import venues from '../../data/venues.json';

export { tuning, matchTuning, rules };

export interface Skills {
  power: number;
  contact: number;
  discipline: number;
  speed: number;
  catching: number;
  throwing: number;
  pitching: number;
}
export interface Player {
  id: string;
  name: string;
  skills: Skills;
}
export type Position = keyof typeof rules.positions;
export const POSITIONS = Object.keys(rules.positions) as Position[];
export type Alignment = Record<Position, number[]>;

/** Where fielders stand. Tactical fields are added as more entries in data/match.json. */
export function alignment(id = 'standard'): Alignment {
  const found = matchTuning.alignments.find((a) => a.id === id);
  if (!found) throw new Error(`Unknown alignment: ${id}`);
  return found.positions;
}

export type Difficulty = (typeof matchTuning.difficulties)[number];
export function difficulty(id: string | null): Difficulty {
  return matchTuning.difficulties.find((d) => d.id === id) ?? matchTuning.difficulties.find((d) => d.id === matchTuning.defaultDifficulty)!;
}

/** Reads a [value at skill 1, value at skill 10] pair. */
export function bySkill(pair: number[], skill: number): number {
  return pair[0] + ((pair[1] - pair[0]) * (skill - 1)) / 9;
}

export type Ground = { id: string; groundBallSpeed: number; color: string; bare: number };
export const PARKS = venues.venues.filter((v) => v.type === 'match');
/** How the ground plays at a park. Hyde Park changes through the summer; the others stay the same. */
export function groundAt(venueId: string, stage: string = tuning.groundStage): Ground {
  const stages = PARKS.find((v) => v.id === venueId)?.groundStages;
  if (!stages) throw new Error(`No ground for venue: ${venueId}`);
  return stages.find((g) => g.id === stage) ?? stages[0];
}
