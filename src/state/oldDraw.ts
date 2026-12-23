import { freshPast } from '../sim/draw';
import { shuffled } from '../sim/rng';

/** How seasons were drawn up to save version 8, kept only so that one already begun carries on as it was. Do not change it. */
export interface OldSeason {
  us: string;
  number: number;
  seed: number;
  leagues: string[][];
}
/** The first season gave the Basemakers their opponents in this order. */
const OPPONENTS = ['girlguiding', 'dt-underdogs', 'the-relief-pitchers', 'the-globetrotters', 'quit-your-pitching'];
const FRIENDLIES = ['ssafa-the-tins', 'geckos-and-only-st-john'];

export function asDrawnBefore({ us, number, seed, leagues }: OldSeason) {
  const seedFor = (league: number) => [...`order/${league}`].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), seed ^ 2166136261) >>> 0;
  const ours = leagues.find((l) => l.includes(us))!;
  const real = us === 'basemakers';
  const known = real && number === 1 && OPPONENTS.every((id) => ours.includes(id));
  return {
    leagues: leagues.map((l, i) => (known && l === ours ? [us, ...OPPONENTS.slice(1), OPPONENTS[0]] : shuffled(l, seedFor(i)))),
    pots: null,
    friendly: [...(real ? FRIENDLIES : []), ...leagues.flat()].find((id) => !ours.includes(id))!,
    ...freshPast(),
  };
}
