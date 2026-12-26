/** Where a team goes on a match night, for the map. Only places that are really somewhere are on it. */
import mapData from '../../data/map.json';
import venues from '../../data/venues.json';
import { placesOf, pubFor } from './edition';

export interface OnMap { kind: 'office' | 'park' | 'pub'; x: number; y: number; size?: number[]; colour?: string; label?: string }
export interface Place { id: string; name: string; about: string; map: OnMap }
const onMap = (id: string) => (venues.venues as unknown as Partial<Place>[]).find((v) => v.id === id && v.map) as Place | undefined;
export const PARKS = venues.venues.filter((v) => v.type === 'match').map((v) => v.id);

/** Everywhere on a team's map: the parks for everybody, and its own places if we know where they are. */
export function placesFor(team: string): Place[] {
  const pubs = [null, ...PARKS].map((park) => pubFor(team, park));
  return [...new Set([placesOf(team).home, ...PARKS, ...pubs])].flatMap((id) => onMap(id) ?? []);
}
/** Tonight's stops in order. Without a park there is no match, so nowhere to go. */
export const tonightFor = (team: string, park: string | null): Place[] => (park ? [placesOf(team).home, park, pubFor(team, park)].flatMap((id) => onMap(id) ?? []) : []);
/** From one place to the next, or nothing if either could be anywhere. */
export function legFor(team: string, park: string, to: 'park' | 'pub'): [Place, Place] | null {
  const [a, b] = to === 'park' ? [onMap(placesOf(team).home), onMap(park)] : [onMap(park), onMap(pubFor(team, park))];
  return a && b ? [a, b] : null;
}
/** How far through the summer a day is, such as '06-15': 0 while the grass is green, and 1 when it has had enough. */
export function summerOn(day: string): number {
  const days = (d: string) => Number(d.slice(0, 2)) * 30.4 + Number(d.slice(3));
  const { from, to } = mapData.summer;
  return Math.max(0, Math.min(1, (days(day) - days(from)) / (days(to) - days(from))));
}
/** The dots from one place to another, on a picture 320 by 180, bowing a little so that it looks like a way through streets. Up the map it bows upwards and down it downwards, which keeps clear of the names under places. */
export function trail([ax, ay]: number[], [bx, by]: number[], gap = 6.5): [number, number][] {
  const long = Math.hypot(bx - ax, by - ay);
  const n = Math.max(3, Math.round(long / gap));
  const bow = Math.min(12, long * 0.16) * (bx < ax === by < ay ? 1 : -1);
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const out = 4 * t * (1 - t) * bow + Math.sin(t * Math.PI * 3) * Math.min(2.2, long * 0.03);
    return [ax + (bx - ax) * t - ((by - ay) / long) * out, ay + (by - ay) * t + ((bx - ax) / long) * out];
  });
}
