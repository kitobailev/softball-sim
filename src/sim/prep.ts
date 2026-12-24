import data from '../../data/prep.json';
import type { Skills } from './config';
import type { Effects } from './events';
import { createRng } from './rng';
import { substitute, type TeamSheet } from './team';

/** Everything settled before a season match, apart from the line-up. */
export interface Ready {
  snacks: string;
  tunes: string;
  costume: string;
  /** How well training went, or null if there was none. */
  drill: { id: string; level: 0 | 1 | 2 } | null;
  /** Who cannot make it. */
  away: string[];
  /** Whether they have been asked once more. */
  asked: boolean;
}
export interface Option {
  id: string;
  name: string;
  about: string;
  usual?: boolean;
  effects: Effects;
  /** Has to be won first, and changes nothing about a match. */
  prize?: 'rules';
  kit?: { body: string; pinstripe: string; sleeves: string; shoulders: string };
}
export type Part = keyof typeof data.options;
export const PARTS = Object.keys(data.options) as Part[];
export const prep = data;
export const optionsFor = (part: Part) => data.options[part] as Option[];
export const chosen = (part: Part, id: string) => optionsFor(part).find((o) => o.id === id)!;
export const costumeKit = (id: string | null) => (id && chosen('costume', id)?.kit) || null;
const usual = (part: Part) => optionsFor(part).find((o) => o.usual)!.id;

/** What happens if nobody chooses anything. */
export function usualReady(team: TeamSheet, seed: number): Ready {
  return { snacks: usual('snacks'), tunes: usual('tunes'), costume: usual('costume'), drill: null, away: whoIsAway(team, seed), asked: false };
}
/** A few different people each week. */
function whoIsAway(team: TeamSheet, seed: number): string[] {
  const rng = createRng(seed);
  const [least, most] = data.availability.away;
  const all = Object.keys(team.players).sort();
  const count = Math.max(0, Math.min(least + Math.floor(rng.next() * (most - least + 1)), all.length - data.availability.spare));
  return Array.from({ length: count }, () => all.splice(Math.floor(rng.next() * all.length), 1)[0]);
}
/** Asks once more. Returns who can come after all. */
export function askAgain(ready: Ready, seed: number): string | null {
  if (ready.asked) return null;
  ready.asked = true;
  return createRng(seed ^ 0x0a5c).next() < data.availability.askAgain ? (ready.away.shift() ?? null) : null;
}
/** The line-up with only the people who are here. Their places go to the first on the bench. */
export function whoIsHere(team: TeamSheet, away: string[]): TeamSheet {
  const here = structuredClone(team);
  here.bench = here.bench.filter((id) => !away.includes(id));
  for (const id of away) {
    const spares = here.bench.filter((x) => !away.includes(x));
    // Not just anyone can pitch.
    if (here.fielding.P === id) spares.sort((a, b) => here.players[b].skills.pitching - here.players[a].skills.pitching);
    const spare = spares[0];
    if (spare && here.batting.includes(id)) substitute(here, spare, id);
  }
  here.bench = here.bench.filter((id) => !away.includes(id));
  here.planned = here.planned.filter((p) => !away.includes(p.on) && !away.includes(p.off));
  return here;
}
export const drillBy = (id: string) => data.drills.list.find((d) => d.id === id)!;
export function drillLevel(score: number): 0 | 1 | 2 {
  return score >= data.drills.great ? 2 : score >= data.drills.good ? 1 : 0;
}
/** Everything that was chosen, as changes to the match. */
export function effectsOf(ready: Ready): Effects[] {
  const list = PARTS.map((part) => chosen(part, ready[part]).effects);
  const { drill } = ready;
  if (drill?.level) list.push({ boosts: [{ who: 'us', skill: drillBy(drill.id).skill as keyof Skills, by: 1, when: drill.level === 2 ? 'all' : 'early' }] });
  return list;
}
