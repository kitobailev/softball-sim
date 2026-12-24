import { describe, expect, it } from 'vitest';
import venues from '../data/venues.json';
import { Brush, rgb } from '../src/ui/art/paint';
import { sheephaven, type PubArt } from '../src/ui/art/sheephaven';

const pub = venues.venues.find((v) => v.id === 'pub')!;
const art = pub.art as unknown as PubArt;
const draw = (width: number, height: number) => {
  const b = new Brush(width, height, 2);
  const words: { text: string; x: number; y: number }[] = [];
  sheephaven(b, { width, height }, art, pub.name, (text, x, y) => void words.push({ text, x, y }), true);
  return { b, words };
};
describe.each([[320, 180], [422, 195], [466, 215], [256, 192], [400, 180]])('the Sheephaven Bay at %i x %i', (width, height) => {
  const { b, words } = draw(width, height);
  it('fills the whole picture', () => {
    let gaps = 0;
    for (let i = 3; i < b.data.length; i += 4) if (b.data[i] !== 255) gaps++;
    expect(gaps).toBe(0);
  });
  it('is mostly that bright green', () => {
    const [r, g, bl] = rgb(art.front);
    let green = 0;
    for (let i = 0; i < b.data.length; i += 4) if (Math.abs(b.data[i] - r) < 40 && Math.abs(b.data[i + 1] - g) < 40 && Math.abs(b.data[i + 2] - bl) < 40) green++;
    expect(green / (b.w * b.h)).toBeGreaterThan(0.12);
  });
  it('has its name over the middle and a number over each door, all on the picture', () => {
    expect(words.filter((w) => w.text === art.signs.number)).toHaveLength(2);
    expect(Math.abs(words.find((w) => w.text === pub.name)!.x - width / 2)).toBeLessThan(width * 0.03);
    for (const w of words) expect([w.x > 0, w.x < width, w.y > 0, w.y < height]).toEqual([true, true, true, true]);
  });
});
it('has no prices, brands or real people on its signs', () => expect([...art.signs.board, ...art.signs.banner].join(' ')).toBe('ALES WINE SPIRITS GOOD FOOD QUIZ NIGHT MONDAY'));
