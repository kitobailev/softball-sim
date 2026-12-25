import { describe, expect, it } from 'vitest';
import teams from '../data/teams.json';
import venues from '../data/venues.json';
import { placesOf, pubFor } from '../src/sim/edition';
import { karaoke, speakerSpots } from '../src/ui/art/karaoke';
import { Brush, rgb } from '../src/ui/art/paint';
import { lookOf } from '../src/ui/art/people';
import { hasKaraoke, kitOf } from '../src/sim/edition';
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
  tattersalls(b, { width, height }, art, (text, x, y) => void words.push({ text, x, y }));
  it('fills the whole picture', () => {
    let gaps = 0;
    for (let i = 3; i < b.data.length; i += 4) if (b.data[i] !== 255) gaps++;
    expect(gaps).toBe(0);
  });
  it('has its bikes on the ground, however tall the phone is', () => {
    const [red, blue] = art.bikes.map(rgb);
    for (const c of [red, blue]) {
      const rows: number[] = [];
      for (let i = 0; i < b.data.length; i += 4) if (c.every((v, n) => Math.abs(b.data[i + n] - v) < 2)) rows.push(Math.floor(i / 4 / b.w) / b.d - (height - 180));
      expect(Math.min(...rows)).toBeGreaterThan(125);
      expect(Math.max(...rows)).toBeLessThan(152);
    }
  });
  it('is mostly teal, with its name over the door and nothing written off the edge', () => {
    const c = rgb(art.front);
    let teal = 0;
    for (let i = 0; i < b.data.length; i += 4) if (c.every((v, n) => Math.abs(b.data[i + n] - v) < 40)) teal++;
    expect(teal / (b.w * b.h)).toBeGreaterThan(0.1);
    expect(words.map((w) => w.text)).toContain('TATTERSALLS TAVERN');
    for (const w of words) expect([w.x > 0, w.x < width, w.y > 0, w.y < height]).toEqual([true, true, true, true]);
  });
});
it('has no brewery or real people on its signs', () => expect(Object.values(art.signs).flat().join(' ')).toBe('TATTERSALLS TAVERN WELCOME TATTERSALLS TAVERN'));

describe('karaoke', () => {
  it('is only ever outside the Tattersalls', () => {
    expect(hasKaraoke('basemakers', 'hyde-park')).toBe(true);
    for (const venue of ['regents-park', 'finsbury-park', null]) expect(hasKaraoke('basemakers', venue)).toBe(false);
    for (const { id } of teams.teams.filter((t) => t.id !== 'basemakers')) expect(hasKaraoke(id, 'hyde-park'), id).toBe(false);
  });
  const size = { width: 320, height: 180 };
  const looks = (n: number) => Array.from({ length: n }, (_, i) => lookOf(`someone-${i}`));
  const show = (ours: number, theirs: number) => {
    const b = new Brush(320, 180, 2);
    return karaoke(b, size, { ours: { kit: kitOf('basemakers'), looks: looks(ours) }, theirs: { kit: kitOf('the-crabs'), looks: looks(theirs) }, mascot: true });
  };
  it('has lime green shutter shades on whoever sings, and on nobody else', () => {
    const lime = (data: Uint8ClampedArray) => { let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i + 3] && data[i + 1] > data[i] + 45 && data[i + 1] > data[i + 2] + 90) n++; return n; };
    const [singer, ...others] = show(7, 4).movers;
    for (const f of singer.frames) expect(lime(f.data)).toBeGreaterThan(8);
    for (const m of others) for (const f of m.frames) expect(lime(f.data)).toBe(0);
  });
  it('still works when hardly anyone comes', () => expect(show(1, 0).movers).toHaveLength(1));
  it('keeps the speakers on the left, clear of a column of buttons', () => {
    for (const [width, height] of [[320, 180], [320, 240], [422, 195], [466, 215]]) for (const s of speakerSpots({ width, height }).speakers) {
      expect(s.left).toBeGreaterThan(5);
      expect(s.left + s.width).toBeLessThan(width - 150);
      expect(s.top + s.height).toBeLessThan(height);
    }
  });
});
