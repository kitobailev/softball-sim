import { beforeEach, describe, expect, it, vi } from 'vitest';

const drawn = vi.hoisted(() => ({ arty: 0, people: [] as { x: number; pint: boolean; kit: unknown }[] }));
vi.mock('../src/ui/art/people', async (original) => {
  const real = await original<typeof import('../src/ui/art/people')>();
  return { ...real, drawArty: () => void drawn.arty++, drawPerson: (_: unknown, x: number, __: number, ___: number, pose: { holds?: unknown[] }, kit: unknown) => void drawn.people.push({ x, pint: !!pose.holds?.includes('pint'), kit }) };
});
import rooms from '../data/rooms.json';
import teams from '../data/teams.json';
import venues from '../data/venues.json';
import { DEFAULT_TEAM, kitOf, placesOf, pubFor } from '../src/sim/edition';
import { Brush } from '../src/ui/art/paint';
import { lookOf } from '../src/ui/art/people';
import { places, room } from '../src/ui/art/room';

const [bright, snug] = rooms.rooms;
const ours = { kit: kitOf(DEFAULT_TEAM), looks: Array.from({ length: 8 }, (_, i) => lookOf(`visitor-${i}`)) };
const theirs = { kit: kitOf('the-crabs'), looks: ours.looks.slice(0, 2) };
const roomOf = (pub: string) => (venues.venues.find((v) => v.id === pub) as { room?: string }).room;
function paint(art: typeof bright, width = 320, height = 180, mascot = true, looks = ours.looks) {
  const b = new Brush(width, height, 2);
  room(b, { width, height }, art, { ours: { ...ours, looks }, theirs, mascot });
  return b;
}
const average = (b: Brush) => [0, 1, 2].map((n) => { let sum = 0; for (let i = n; i < b.data.length; i += 4) sum += b.data[i]; return sum / (b.data.length / 4); });
beforeEach(() => void Object.assign(drawn, { arty: 0, people: [] }));

describe('the insides of the pubs', () => {
  it('are one room for each pub, and every team has one to go into', () => {
    expect(roomOf(pubFor(DEFAULT_TEAM, 'regents-park'))).toBe('bright');
    expect(roomOf(pubFor(DEFAULT_TEAM, 'hyde-park'))).toBe('snug');
    for (const { id } of teams.teams) expect(rooms.rooms.map((r) => r.id), id).toContain(roomOf(placesOf(id).pub));
  });
  it('could not be mistaken for each other', () => {
    const [a, b] = [average(paint(bright)), average(paint(snug))];
    expect(a[0] + a[1] + a[2]).toBeGreaterThan((b[0] + b[1] + b[2]) * 1.35);
  });
  it.each([[320, 180], [422, 195], [466, 215], [256, 192], [480, 180], [320, 240]])('fill a phone of %i x %i, with everybody on it', (width, height) => {
    for (const art of rooms.rooms) {
      drawn.people = [];
      const b = paint(art, width, height);
      for (let i = 3; i < b.data.length; i += 4) if (b.data[i] !== 255) throw new Error(`A hole in the ${art.id} room`);
      const mine = drawn.people.filter((p) => p.kit === ours.kit);
      expect(mine).toHaveLength(places(width));
      for (const p of drawn.people) expect(p.x > 10 && p.x < width - 10, `${p.x}`).toBe(true);
      mine.slice(1).forEach((p, i) => expect(p.x - mine[i].x).toBeGreaterThan(20));
    }
  });
  it('only ever put a drink in the hand of someone made up', () => {
    for (const art of rooms.rooms) paint(art);
    expect(drawn.people.filter((p) => p.pint).length).toBe(2);
    for (const p of drawn.people.filter((p) => p.pint)) expect(p.kit).toBe(theirs.kit);
  });
  it('have the mascot in only for a team that has one, and manage with hardly anybody there', () => {
    paint(bright, 320, 180, false, ours.looks.slice(0, 1));
    expect(drawn.arty).toBe(0);
    expect(drawn.people.filter((p) => p.kit === ours.kit)).toHaveLength(1);
    paint(bright);
    expect(drawn.arty).toBe(1);
  });
});
