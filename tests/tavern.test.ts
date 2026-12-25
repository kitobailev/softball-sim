import { describe, expect, it } from 'vitest';
import teams from '../data/teams.json';
import venues from '../data/venues.json';
import { placesOf, pubFor } from '../src/sim/edition';
import { Brush, rgb } from '../src/ui/art/paint';
import { tattersalls, type TavernArt } from '../src/ui/art/tattersalls';

const pub = venues.venues.find((v) => v.id === 'tattersalls')!;
const art = pub.art as unknown as TavernArt;

describe('which pub', () => {
  it('is the Tattersalls Tavern after Hyde Park and the Sheephaven Bay after anywhere else', () => {
    const name = (venue: string | null) => venues.venues.find((v) => v.id === pubFor('basemakers', venue))!.name;
    expect(name('hyde-park')).toBe('The Tattersalls Tavern');
    for (const venue of ['regents-park', 'finsbury-park', null]) expect(name(venue)).toBe('The Sheephaven Bay');
  });
  it('is the same as ever for every other team', () => {
    for (const { id } of teams.teams.filter((t) => t.id !== 'basemakers')) expect(pubFor(id, 'hyde-park'), id).toBe(placesOf(id).pub);
  });
});
describe.each([[320, 180], [422, 195], [466, 215], [256, 192], [400, 180]])('the Tattersalls Tavern at %i x %i', (width, height) => {
  const b = new Brush(width, height, 2);
  const words: { text: string; x: number; y: number }[] = [];
  tattersalls(b, { width, height }, art, (text, x, y) => void words.push({ text, x, y }), true);
  it('fills the whole picture', () => {
    let gaps = 0;
    for (let i = 3; i < b.data.length; i += 4) if (b.data[i] !== 255) gaps++;
    expect(gaps).toBe(0);
  });
  it('is mostly teal, with its name over the door and nothing written off the edge', () => {
    const c = rgb(art.front);
    let teal = 0;
    for (let i = 0; i < b.data.length; i += 4) if (c.every((v, n) => Math.abs(b.data[i + n] - v) < 40)) teal++;
    expect(teal / (b.w * b.h)).toBeGreaterThan(0.15);
    expect(words.map((w) => w.text)).toContain('TATTERSALLS TAVERN');
    for (const w of words) expect([w.x > 0, w.x < width, w.y > 0, w.y < height]).toEqual([true, true, true, true]);
  });
});
it('has no brewery or real people on its signs', () => expect(Object.values(art.signs).flat().join(' ')).toBe('TATTERSALLS TAVERN WELCOME TATTERSALLS TAVERN'));
