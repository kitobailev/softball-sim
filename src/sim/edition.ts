import squad from '../../data/basemakers.json';
import basemakersReports from '../../data/basemakers-reports.json';
import general from '../../data/general.json';
import venues from '../../data/venues.json';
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
const everyone = [...EDITIONS.values()].flatMap((e) => [...e.squad.players, ...e.squad.legends]);
export const realPeople = everyone.filter((p) => p.agreedToAppear === true);
const shy = new Set(everyone.filter((p) => p.agreedToAppear !== true).map((p) => p.id));
/** Whether someone can be drawn: anyone made up, and anyone real who has said yes. */
export const mayAppear = (id: string) => !shy.has(id);

/** What a team wears, who sits on the cool box, and where it goes before and after a match. */
export const kitOf = (team: string): Shirt => editionOf(team)?.squad.kit.home ?? madeOf(wornBy(team));
/** What both sides wear when they meet, ours first. If the two are too close the opposition change, unless theirs is a real kit, and then we do. */
export function kitsFor(ours: Shirt, them: string | null): [Shirt, Shirt] {
  const theirs = kitOf(them ?? '');
  return editionOf(them ?? '') ? [changeFor(ours, theirs), theirs] : [ours, changeFor(theirs, ours)];
}
export const mascotOf = (team: string) => editionOf(team)?.squad.mascot.id ?? null;
export const mascotNameOf = (team: string) => editionOf(team)?.squad.mascot.name ?? null;
export const placesOf = (team: string) => editionOf(team)?.squad.places ?? general.places;
/** Who is outside the office with the bats, if anyone is, and how often they look at their watch. */
export function waitingOf(team: string) {
  const waiting = editionOf(team)?.squad.waiting;
  return waiting && mayAppear(waiting.who) ? waiting : null;
}
/** The pub a team goes to after a match, which can depend on the park. */
export function pubFor(team: string, venue: string | null): string {
  const places: { pub: string; pubAfter?: Record<string, string> } = placesOf(team);
  return (venue && places.pubAfter?.[venue]) || places.pub;
}
/** Whether there is singing outside the pub a team goes to after a match somewhere. */
export const hasKaraoke = (team: string, venue: string | null) => venues.venues.some((v) => v.id === pubFor(team, venue) && 'karaoke' in v);
/** What a team calls its MVP, and how they are lifted for the photo. */
export const mvpLiftOf = (team: string) => editionOf(team)?.squad.mvpLift ?? general.mvpLift;
export const editionName = (team: string) => editionOf(team)?.squad.edition ?? null;
