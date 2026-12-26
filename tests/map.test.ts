import { describe, expect, it } from 'vitest';
import map from '../data/map.json';
import teams from '../data/teams.json';
import calendar from '../data/calendar.json';
import venues from '../data/venues.json';
import { DEFAULT_TEAM } from '../src/sim/edition';
import { legFor, placesFor, summerOn, tonightFor, trail } from '../src/sim/outings';
import { london } from '../src/ui/art/london';
import { Brush } from '../src/ui/art/paint';

const PARKS = venues.venues.filter((v) => v.type === 'match').map((v) => v.id);
const ids = (all: { id: string }[]) => all.map((p) => p.id);
const spot = (id: string) => placesFor(DEFAULT_TEAM).find((p) => p.id === id)!.map;

describe('where we go', () => {
  it('starts at the office, goes to the park, and ends at the right pub for it', () => {
    expect(ids(tonightFor(DEFAULT_TEAM, 'regents-park'))).toEqual(['office', 'regents-park', 'pub']);
    expect(ids(tonightFor(DEFAULT_TEAM, 'hyde-park'))).toEqual(['office', 'hyde-park', 'tattersalls']);
    expect(ids(tonightFor(DEFAULT_TEAM, 'finsbury-park'))).toEqual(['office', 'finsbury-park', 'pub']);
    expect(tonightFor(DEFAULT_TEAM, null)).toEqual([]);
    for (const park of PARKS) for (const to of ['park', 'pub'] as const) expect(legFor(DEFAULT_TEAM, park, to), `${to} for ${park}`).not.toBeNull();
  });
  it('has the parks for every other team, and never guesses where they come from or go to', () => {
    for (const { id } of teams.teams.filter((t) => t.id !== DEFAULT_TEAM)) {
      expect(ids(placesFor(id)), id).toEqual(PARKS);
      for (const park of PARKS) {
        expect(ids(tonightFor(id, park)), id).toEqual([park]);
        expect(legFor(id, park, 'park') ?? legFor(id, park, 'pub'), id).toBeNull();
      }
    }
  });
  it('puts places the right way round from one another', () => {
    const [office, pub, regents, hyde, finsbury, tatts] = ['office', 'pub', 'regents-park', 'hyde-park', 'finsbury-park', 'tattersalls'].map(spot);
    // West to east, and then north to south
    for (const [a, b] of [[regents, office], [pub, office], [hyde, office], [office, finsbury], [hyde, tatts]]) expect(a.x).toBeLessThan(b.x);
    for (const [a, b] of [[finsbury, office], [office, hyde], [regents, hyde], [hyde, tatts]]) expect(a.y).toBeLessThan(b.y);
    // The pub round the corner is nearer than any park
    expect(Math.hypot(pub.x - office.x, pub.y - office.y)).toBeLessThan(Math.min(...[regents, hyde, finsbury].map((p) => Math.hypot(p.x - office.x, p.y - office.y))));
  });
  it('dries out as the summer goes on, and never greens up again', () => {
    const dry = calendar.weeks.map((w) => summerOn(w.day));
    expect(dry[0]).toBe(0);
    expect(dry.at(-1)).toBe(1);
    expect([...dry].sort((a, b) => a - b)).toEqual(dry);
  });
  it('gets there, a little at a time, without leaving the map', () => {
    for (const park of PARKS) for (const to of ['park', 'pub'] as const) {
      const [a, b] = legFor(DEFAULT_TEAM, park, to)!;
      const dots = trail([a.map.x, a.map.y], [b.map.x, b.map.y]);
      expect(dots[0]).toEqual([a.map.x, a.map.y]);
      expect(dots.at(-1)![0]).toBeCloseTo(b.map.x);
      expect(dots.at(-1)![1]).toBeCloseTo(b.map.y);
      dots.slice(1).forEach(([x, y], i) => expect(Math.hypot(x - dots[i][0], y - dots[i][1])).toBeLessThan(14));
      // Clear of the strip along the top
      for (const [x, y] of dots) expect(x > 20 && x < 300 && y > 34 && y < 172, `${park} ${to} ${x},${y}`).toBe(true);
    }
  });
});
describe.each([[320, 180], [466, 215], [256, 192]])('the map at %i x %i', (width, height) => {
  const paint = (summer: number) => {
    const b = new Brush(width, height, 1);
    london(b, { width, height }, map, placesFor(DEFAULT_TEAM).map((p) => p.map), summer);
    return b;
  };
  it('fills the phone, and shows the summer in the parks', () => {
    const [green, dry] = [paint(0), paint(1)];
    for (const b of [green, dry]) for (let i = 3; i < b.data.length; i += 4) if (b.data[i] !== 255) throw new Error('A hole in the map');
    // Somewhere in the grass at Hyde Park, clear of the bases
    const at = (Math.round((spot('hyde-park').y / 180) * height) * width + Math.round(((spot('hyde-park').x - 22) / 320) * width)) * 4;
    expect(green.data[at + 1] - green.data[at]).toBeGreaterThan(20);
    expect(dry.data[at] - green.data[at]).toBeGreaterThan(25);
  });
});
