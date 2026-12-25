import venues from '../../data/venues.json';
import type { Shirt } from '../sim/kits';
import { kitOf, kitsFor, mayAppear, pubFor } from '../sim/edition';
import { ourSide } from '../sim/facts';
import type { MatchState } from '../sim/match';
import { costumeKit } from '../sim/prep';
import { shuffled } from '../sim/rng';
import { opposition, visitorOf } from '../sim/team';
import { teamBy } from '../sim/teams';
import { squad, us } from '../state/team';

/** One side at the pub: what they have on, and who they are. */
interface Side { kit: Shirt; ids: string[] }
/** Who has come along after a match. Whoever is singing is first among ours, and anyone who played can be. */
export interface Night { ours: Side; theirs: Side }

let from: string | null = null;
let night: Night | null = null;
/** Nobody real is drawn unless they have said that they are happy to appear. */
const happy = (id: string) => mayAppear(visitorOf(id) ?? id);
function after(s: MatchState): Night {
  const side = ourSide(s);
  const [ours, theirs] = [s.teams[side], s.teams[1 - side]];
  const kits = kitsFor(costumeKit(s.costume) ?? kitOf(ours.id), theirs.id);
  const played = (n: 0 | 1) => [...new Set([...s.teams[n].batting, ...s.log.filter((e) => e.half === n).map((e) => e.batter)])].filter(happy);
  const seed = s.rng ^ (s.log.length * 7919);
  return { ours: { kit: kits[0], ids: shuffled(played(side), seed) }, theirs: { kit: kits[1], ids: shuffled(played(side ? 0 : 1), seed + 1) } };
}
/** Everyone, for a night when the match itself is no longer to hand. */
function usual(them: string | null): Night {
  const [ours, theirs] = kitsFor(kitOf(us()), them);
  const other = them && teamBy(them) ? opposition(them).batting : Array.from({ length: 5 }, (_, i) => `visitor-${i}`);
  return { ours: { kit: ours, ids: squad().batting.filter(happy) }, theirs: { kit: theirs, ids: other.filter(happy) } };
}
/** Where the last match was, as that decides the pub, and the match itself or who it was against. null is for a night with no match before it. */
export function comeFrom(venue: string | null, match?: MatchState | string) {
  if (typeof match === 'object') night = after(match);
  else if (venue !== from || !night) night = venue && match ? usual(match) : null;
  from = venue;
}
export const pubTonight = () => pubFor(us(), from);
export const whoIsOut = (): Night => (night ??= usual(null));
/** What is playing there. */
export const pubTune = () => (venues.venues.find((v) => v.id === pubTonight()) as { tune?: string }).tune ?? 'pub';
