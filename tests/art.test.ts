import { describe, expect, it } from 'vitest';
import squad from '../data/basemakers.json';
import { ballPath } from '../src/sim/ballPath';
import { groundAt, PARKS } from '../src/sim/config';
import { read } from '../src/state/save';
import { Brush } from '../src/ui/art/paint';
import { paintPark } from '../src/ui/art/parks';
import { BATTER_BOX, BATTER_POSES, drawPerson, lookOf, PERSON_BOX, POSES } from '../src/ui/art/people';
import { BATTING, CLOSE, FIELDING, follow, project, stage } from '../src/ui/view';

const drawn = (b: Brush, x: number, y: number) => b.data[(y * b.w + x) * 4 + 3] > 0;

describe('figures', () => {
  // A pose that spills out of its box would be cut off on screen.
  for (const [set, box] of [[BATTER_POSES, BATTER_BOX], [POSES, PERSON_BOX]] as const) {
    it.each(Object.entries(set))('%s fits inside its box', (_, pose) => {
      const s = 14;
      const b = new Brush((box.left + box.right) * s, (box.up + box.down) * s);
      drawPerson(b, box.left * s, box.up * s, s, pose, squad.kit.home, { ...lookOf('keith'), height: 1.06, build: 1.12, style: 'curly' });
      let count = 0;
      for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (drawn(b, x, y)) {
        count++;
        expect(x > 0 && y > 0 && x < b.w - 1 && y < b.h - 1, `edge at ${x}, ${y}`).toBe(true);
      }
      expect(count).toBeGreaterThan(1000);
    });
  }
  it('real players who have not described themselves all look the same', () => {
    const blank = squad.players.filter((p) => p.look.hair === null && !p.look.accessories.length);
    expect(new Set(blank.map((p) => JSON.stringify(lookOf(p.id)))).size).toBeLessThanOrEqual(1);
  });
  it('made-up players vary, but always look like themselves', () => {
    expect(new Set(Array.from({ length: 10 }, (_, i) => JSON.stringify(lookOf(`dt-${i}`)))).size).toBeGreaterThan(7);
    expect(lookOf('dt-3')).toEqual(lookOf('dt-3'));
  });
});

describe('parks', () => {
  it.each(PARKS.map((p) => p.id))('%s paints every pixel in both views', (id) => {
    for (const cam of [BATTING, FIELDING]) {
      const b = paintPark(cam, 1, id, groundAt(id));
      expect(b.data.every((v, i) => i % 4 !== 3 || v === 255)).toBe(true);
    }
  });
  it.each(PARKS.map((p) => p.id))('the ball stands out everywhere at %s, even across the sun', (id) => {
    const light = (r: number, g: number, b: number) => [r, g, b].map((c) => ((c / 255 + 0.055) / 1.055) ** 2.4).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const [yellow, ring] = [light(0xd3, 0xd6, 0x3e), light(0x3b, 0x3d, 0x1a)];
    for (const cam of [BATTING, FIELDING]) {
      const b = paintPark(cam, 1, id, groundAt(id));
      const zone = [project(-1.2, 0, 4, cam), project(1.2, 0, 1, cam)];
      let faint = 0;
      const arrives: number[] = [];
      for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
        const i = (y * b.w + x) * 4;
        const back = light(b.data[i], b.data[i + 1], b.data[i + 2]);
        if (Math.max(contrast(yellow, back), contrast(ring, back)) < 2.4) faint++;
        if (cam === BATTING && x > zone[0].x && x < zone[1].x && y > zone[0].y && y < zone[1].y) arrives.push(contrast(yellow, back));
      }
      expect(faint).toBe(0);
      // Where the pitch arrives, the yellow itself has to show against the ground, bar the odd bright speck.
      // Finsbury's pale clay is the hardest, so there the dark ring round the ball does most of the work.
      const usual = arrives.sort((m, n) => m - n)[Math.floor(arrives.length * 0.05)];
      if (cam === BATTING) expect(usual).toBeGreaterThan(id === 'finsbury-park' ? 1.4 : 2.5);
    }
  });
  it('the close camera never shows past the edge of the picture', () => {
    for (const [x, y, z] of [[0, 0, 0], [-200, 200, 60], [200, 200, 0], [0, 300, 90]]) {
      follow(CLOSE, x, y, z);
      expect(CLOSE.panX).toBeGreaterThanOrEqual(0);
      expect(CLOSE.panY).toBeGreaterThanOrEqual(0);
      expect(CLOSE.panX + stage.width / CLOSE.zoom).toBeLessThanOrEqual(stage.width + 0.01);
      expect(CLOSE.panY + stage.height / CLOSE.zoom).toBeLessThanOrEqual(stage.height + 0.01);
    }
  });
  it('the catcher of a high ball stays in the close view', () => {
    for (const [x, y] of [[-100, 170], [100, 170], [0, 40], [-46, 46]]) {
      follow(CLOSE, x, y, 10);
      const p = project(x, y, 0, CLOSE);
      expect(p.x > 0 && p.x < stage.width && p.y > 0 && p.y <= stage.height).toBe(true);
    }
  });
  it('the ball runs further on clay and baked ground than on grass', () => {
    const ball = { speed: 80, launch: 2, spray: 0, height: 2.5 };
    const far = (venue: string, stage?: string) => ballPath(ball, groundAt(venue, stage)).total;
    expect(far('finsbury-park')).toBeGreaterThan(far('regents-park') * 1.1);
    expect(far('hyde-park', 'tundra')).toBeGreaterThan(far('hyde-park', 'green') * 1.1);
  });
});

it('matches saved before parks and seasons were added can carry on', () => {
  const store = (data: unknown) => ({ getItem: () => JSON.stringify({ version: 1, data }), setItem: () => {} });
  expect(read('match', store({ half: 0, inning: 2 }))).toMatchObject({ half: 0, inning: 2, venue: 'hyde-park', ground: 'green', endedEarly: [], vibes: 50 });
  expect(read('lineup', store({ id: 'basemakers' }))).toEqual({ id: 'basemakers' });
  expect(read('difficulty', store('league'))).toBe('league');
});
