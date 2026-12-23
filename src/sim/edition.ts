import squad from '../../data/basemakers.json';
import basemakersReports from '../../data/basemakers-reports.json';
import history from '../../data/history.json';
import general from '../../data/general.json';

/**
 * An edition is everything that belongs to one real team: its squad, kit, mascot, places, legends, history and
 * report wording. The league, parks, rules, events and seasons belong to everyone and never mention a team.
 * A team with no edition gets the general version of everything, from data/general.json.
 */
export interface Edition {
  squad: typeof squad;
  /** Real results, for its first season. */
  results: { stage: string; opponent: string }[];
  reports: { words: Record<string, string>; lines: Record<string, string[]>; scenes: Record<string, string> };
}
const EDITIONS = new Map<string, Edition>([[squad.teamId, { squad, results: history.results2026, reports: basemakersReports }]]);
/** The team a new player starts with, and the one every older save belongs to. */
export const DEFAULT_TEAM = squad.teamId;
export const editionOf = (team: string) => EDITIONS.get(team) ?? null;

/** Real people from every edition who are happy to appear. */
export const realPeople = [...EDITIONS.values()].flatMap((e) => [...e.squad.players, ...e.squad.legends]).filter((p) => p.agreedToAppear === true);

/** What a team wears, who sits on the cool box, and where it goes before and after a match. */
export const kitOf = (team: string) => editionOf(team)?.squad.kit.home ?? general.kit;
export const mascotOf = (team: string) => editionOf(team)?.squad.mascot.id ?? null;
export const placesOf = (team: string) => editionOf(team)?.squad.places ?? general.places;
/** What a team calls its MVP, and how they are lifted for the photo. */
export const mvpLiftOf = (team: string) => editionOf(team)?.squad.mvpLift ?? general.mvpLift;
export const editionName = (team: string) => editionOf(team)?.squad.edition ?? null;
