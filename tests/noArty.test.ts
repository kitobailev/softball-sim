import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const drawn = vi.hoisted(() => ({ arty: 0, looks: [] as string[] }));
vi.mock('../src/ui/art/people', async (original) => {
  const real = await original<typeof import('../src/ui/art/people')>();
  return { ...real, drawArty: () => void drawn.arty++, lookOf: (id: string) => (drawn.looks.push(id), real.lookOf(id)) };
});
import { DEFAULT_TEAM } from '../src/sim/edition';
import { Match } from '../src/sim/match';
import { opposition, ourSquad } from '../src/sim/team';
import { comicPanel, type PanelArt } from '../src/ui/art/comic';

beforeAll(() => void vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ putImageData() {}, createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) }) }) }));
afterAll(() => void vi.unstubAllGlobals());
vi.stubGlobal('ImageData', class { constructor(readonly data: unknown, readonly width: number, readonly height: number) {} });
const PANELS: PanelArt[] = ['slam', 'beamer', 'catch', 'drop', 'double', 'strikeout', 'end', 'scene'];
const matchFor = (us: string) => Match.create(ourSquad(us), opposition(us === 'the-crabs' ? 'the-comix' : 'the-crabs'), 5, { user: 0 }).state;

describe('comic panels', () => {
  it('have Arty in for the Basemakers, and never for anyone else', () => {
    for (const kind of PANELS) comicPanel(kind, matchFor(DEFAULT_TEAM));
    expect(drawn.arty).toBe(2);
    drawn.arty = 0;
    for (const kind of PANELS) comicPanel(kind, matchFor('the-crabs'));
    expect(drawn.arty).toBe(0);
  });
  it('show whoever it was, as they look', () => {
    for (const us of [DEFAULT_TEAM, 'the-crabs']) {
      const match = matchFor(us);
      const [id, who] = Object.entries(match.teams[0].players)[3];
      drawn.looks = [];
      comicPanel('catch', match, who.name);
      expect(drawn.looks).toEqual([id]);
    }
  });
});
