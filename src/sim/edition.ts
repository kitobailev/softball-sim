import squad from '../../data/basemakers.json';
import basemakersReports from '../../data/basemakers-reports.json';
import general from '../../data/general.json';
import { changeFor, madeOf, wornBy, type Shirt } from './kits';

/**
 * An edition is everything that belongs to one real team: its squad, kit, mascot, places, legends, history and
 * report wording. The league, parks, rules, events and seasons belong to everyone and never mention a team.
 * A team with no edition gets the general version of everything, from data/general.json.
 */
export interface Edition {
  squad: typeof squad;
  reports: { words: Record<string, string>; lines: Record<string, string[]>; scenes: Record<string, string> };
}
const EDITIONS = new Map<string, Edition>([[squad.teamId, { squad, reports: basemakersReports }]]);
/** The team a new player starts with, and the one every older save belongs to. */
export const DEFAULT_TEAM = squad.teamId;
export const editionOf = (team: string) => EDITIONS.get(team) ?? null;

/** Real people from every edition who are happy to appear. */
export const realPeople = [...EDITIONS.values()].flatMap((e) => [...e.squad.players, ...e.squad.legends]).filter((p) => p.agreedToAppear === true);

/** What a team wears, who sits on the cool box, and where it goes before and after a match. */
export const kitOf = (team: string): Shirt => editionOf(team)?.squad.kit.home ?? madeOf(wornBy(team));
/** What both sides wear when they meet, ours first. If the two are too close the opposition change, unless theirs is a real kit, and then we do. */
export function kitsFor(ours: Shirt, them: string | null): [Shirt, Shirt] {
  const theirs = kitOf(them ?? '');
  return editionOf(them ?? '') ? [changeFor(ours, theirs), theirs] : [ours, changeFor(theirs, ours)];
}
export const mascotOf = (team: string) => editionOf(team)?.squad.mascot.id ?? null;
export const placesOf = (team: string) => editionOf(team)?.squad.places ?? general.places;
/** The pub a team goes to after a match, which can depend on the park. */
export function pubFor(team: string, venue: string | null): string {
  const places: { pub: string; pubAfter?: Record<string, string> } = placesOf(team);
  return (venue && places.pubAfter?.[venue]) || places.pub;
}
/** What a team calls its MVP, and how they are lifted for the photo. */
export const mvpLiftOf = (team: string) => editionOf(team)?.squad.mvpLift ?? general.mvpLift;
export const editionName = (team: string) => editionOf(team)?.squad.edition ?? null;
