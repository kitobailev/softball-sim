import general from '../../data/traits.json';
import { matchTuning } from './config';
import { realPeople } from './edition';

export interface Trait {
  name: string;
  description: string;
  trigger: string;
  effect: string;
  value: number | string;
  /** Even better when this person is playing too. */
  alongside?: { who: string; by: number };
}
const TRAITS = new Map(realPeople.map((p): [string, Trait] => [p.id, p.trait]));

/** Made-up players on the person's own team have ids like this. */
export const ownId = (team: string, n: number) => `${team}:${n}`;
const GENERAL: Trait[] = general.traits;

/** Everyone on the person's own team has a trait, real or made up. A made-up opponent never does. */
export function traitOf(id: string): Trait | undefined {
  const [team, n] = id.split(':');
  if (n === undefined) return TRAITS.get(id);
  const first = [...team].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return GENERAL[(first + Number(n)) % GENERAL.length];
}
/** How strong someone's trait is, if it is this kind. 0 if it is not. */
export const has = (id: string, effect: string): number => {
  const t = traitOf(id);
  return t?.effect === effect ? Number(t.value) || 1 : 0;
};
/** Stands in for a player's id when it is the whole team's Vibes doing something. */
export const VIBES = 'vibes';
export const traitTuning = matchTuning.traits;

/** A note of whose trait has done something, each once, in the order it happened. */
export class Fired {
  readonly list: string[];
  constructor(already: string[] = []) {
    this.list = [...already];
  }
  add(id: string) {
    if (!this.list.includes(id)) this.list.push(id);
  }
}
