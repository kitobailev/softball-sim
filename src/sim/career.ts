import data from '../../data/career.json';
import names from '../../data/names.json';
import skillData from '../../data/skills.json';
import type { Player, Skills } from './config';
import { editionOf } from './edition';
import { mvpOf, ourSide } from './facts';
import type { MatchState } from './match';
import { PLAYS, playsFor, type Asked } from './ruleQuestions';
import { substitute, type TeamSheet } from './team';
import { ownId } from './traits';

type Skill = keyof Skills;
/** Someone new, and how they are getting on. */
export interface Career {
  team: string;
  player: Player;
  /** How far each skill has got towards its next level. */
  progress: Partial<Record<Skill, number>>;
  standing: number;
  played: number;
  /** How many times they have been MVP, and so lifted up in the photo. */
  mvps: number;
  /** Which plays the captain has asked them about lately, and how much standing the answers have been worth. */
  calls: { seen: string[]; standing: number };
}
export interface Rung {
  id: string;
  name: string;
  needs: number;
  after: number;
  bats?: number;
}
/** What a match did for them. */
export interface CareerNews {
  /** Skills that went up a level. */
  up: Skill[];
  rung: Rung | null;
  mvp: boolean;
}
export const careerData = data;
export const RUNGS: Rung[] = data.rungs;
/** Well clear of any made-up squad's numbers. Each has a look and a trait of its own. */
const FIRST_LOOK = 100;
export const LOOKS = 40;

const suggestions = names.first.filter((x) => x.length <= data.nameLength);
export const suggestedName = (n: number) => suggestions[n % suggestions.length];
/** Tidies a name, or says what is wrong with it. */
export function checkName(typed: string, squad: TeamSheet): { name: string } | { problem: 'none' | 'taken' } {
  const name = typed.replace(/[^\p{L}\p{N}' -]/gu, '').replace(/\s+/g, ' ').trim().slice(0, data.nameLength).trim();
  if (!/[\p{L}\p{N}]/u.test(name)) return { problem: 'none' };
  const legends = editionOf(squad.id)?.squad.legends ?? [];
  const taken = [...Object.values(squad.players), ...legends].some((p) => p.name.toLowerCase() === name.toLowerCase());
  return taken ? { problem: 'taken' } : { name };
}
export const newId = (team: string, look: number) => ownId(team, FIRST_LOOK + (((look % LOOKS) + LOOKS) % LOOKS));
/** Whether an id belongs to someone made up for a career, rather than one of the squad. */
export const isNewStarter = (id: string) => Number(id.split(':')[1]) >= FIRST_LOOK;
export function newCareer(team: string, o: { name: string; style: string; look: number }): Career {
  const style = data.styles.find((s) => s.id === o.style) ?? data.styles[0];
  return { team, player: { id: newId(team, o.look), name: o.name, skills: { ...style.skills } }, progress: {}, standing: 0, played: 0, mvps: 0, calls: { seen: [], standing: 0 } };
}

export const rungOf = (c: Career): Rung => [...RUNGS].reverse().find((r) => c.standing >= r.needs)!;
export const nextRung = (c: Career): Rung | null => RUNGS.find((r) => c.standing < r.needs) ?? null;

const toNext = (level: number) => (skillData.growth.progressToNextLevel as Record<string, number>)[level];
/** How far a skill is towards its next level, from 0 to 1. */
export const shareOf = (c: Career, skill: Skill) => (c.player.skills[skill] >= skillData.max ? 1 : (c.progress[skill] ?? 0) / toNext(c.player.skills[skill]));
/** Puts some work into a skill. Skills never fall. Returns whether it went up a level. */
export function grow(c: Career, skill: Skill, by: number): boolean {
  let up = false;
  let so = (c.progress[skill] ?? 0) + by;
  while (c.player.skills[skill] < skillData.max && so >= toNext(c.player.skills[skill])) {
    so -= toNext(c.player.skills[skill]);
    c.player.skills[skill]++;
    up = true;
  }
  c.progress[skill] = c.player.skills[skill] < skillData.max ? so : 0;
  return up;
}
const { goodDrill, greatDrill, matchUse, mentorTip } = skillData.growth.progressPerSource;
export const drillGrowth = (level: 0 | 1 | 2) => [0, goodDrill, greatDrill][level];
export const tipGrowth = mentorTip;

/** What they did in a match, as counted from its log. */
function deeds(m: MatchState, id: string) {
  const us = ourSide(m);
  const at = m.log.filter((e) => e.half === us && e.batter === id);
  const field = m.log.filter((e) => e.half !== us);
  const n = (list: unknown[]) => list.length;
  const HITS = ['single', 'double', 'triple', 'homeRun'];
  return {
    played: n(m.teams[us].batting.filter((x) => x === id)),
    hit: n(at.filter((e) => HITS.includes(e.result))),
    long: n(at.filter((e) => HITS.indexOf(e.result) > 0)),
    walk: n(at.filter((e) => e.result === 'walk')),
    scored: n(m.log.filter((e) => e.half === us && e.runs.includes(id))),
    catch: n(field.filter((e) => e.fielder === id && e.result === 'caught')),
    threw: n(field.filter((e) => e.fielder === id && e.result !== 'caught' && e.outs.length)),
    struckOut: n(field.filter((e) => e.pitcher === id && e.result === 'strikeout')),
    mvp: mvpOf(m, us) === id ? 1 : 0,
  };
}
const USES: Record<Skill, keyof ReturnType<typeof deeds>> = { power: 'long', contact: 'hit', discipline: 'walk', speed: 'scored', catching: 'catch', throwing: 'threw', pitching: 'struckOut' };

/** Counts a finished match towards their skills and their place in the team. */
export function afterMatch(c: Career, m: MatchState): CareerNews {
  const did = deeds(m, c.player.id);
  const before = rungOf(c);
  const up = (Object.keys(USES) as Skill[]).filter((skill) => did[USES[skill]] > 0 && grow(c, skill, matchUse));
  for (const [what, { each, most }] of Object.entries(data.points)) c.standing += Math.min(most, each * did[what as keyof typeof data.points]);
  c.played += did.played;
  c.mvps += did.mvp;
  const now = rungOf(c);
  return { up, rung: now.id === before.id ? null : now, mvp: did.mvp > 0 };
}

/** The next few plays the captain has for them, harder as they climb. Once they have had them all, they come round again. */
export function callsFor(c: Career, seed: number): Asked[] {
  const at = RUNGS.findIndex((r) => r.id === rungOf(c).id);
  const n = data.calls.ask[at];
  if (PLAYS.length - c.calls.seen.length < n) c.calls.seen = [];
  return playsFor(data.calls.level[at], n, c.calls.seen, seed);
}
/** What knowing the rules does for their place. A wrong answer never costs anything. Returns what it added, and any new spot. */
export function creditCalls(c: Career, right: number): { added: number; rung: Rung | null } {
  const { each, most, ever } = data.calls;
  const before = rungOf(c);
  const added = Math.max(0, Math.min(most, each * right, ever - c.calls.standing));
  c.calls.standing += added;
  c.standing += added;
  const now = rungOf(c);
  return { added, rung: now.id === before.id ? null : now };
}

/** The captain's team for one match: whoever is here, with a place for the new starter if they have earned one. */
export function careerSheet(c: Career, here: TeamSheet, turn: number): TeamSheet {
  const team = structuredClone(here);
  const { id } = c.player;
  const rung = rungOf(c);
  const always = editionOf(team.id)?.squad.players.filter((p) => p.mainstay).map((p) => p.id) ?? [];
  // Everyone else takes a turn at making way. The pitcher stays put.
  const others = [...team.batting].sort().filter((x) => x !== team.fielding.P && !always.includes(x));
  const off = others[turn % others.length];
  team.players[id] = structuredClone(c.player);
  team.bench.push(id);
  team.planned = team.planned.filter((p) => p.on !== off && p.off !== off);
  if (rung.after) team.planned.push({ afterInnings: rung.after, on: id, off });
  else {
    substitute(team, id, off);
    if (rung.bats !== undefined) {
      team.batting = team.batting.filter((x) => x !== id);
      team.batting.splice(rung.bats, 0, id);
    }
  }
  return team;
}
/** Who they come on for and when, or null if they start. */
export const comesOn = (c: Career, team: TeamSheet) => team.planned.find((p) => p.on === c.player.id) ?? null;
