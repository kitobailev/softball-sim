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
  expect(read('match', store({ half: 0, inning: 2 }))).toEqual({ half: 0, inning: 2, venue: 'hyde-park', ground: 'green', endedEarly: [] });
  expect(read('lineup', store({ id: 'basemakers' }))).toEqual({ id: 'basemakers' });
  expect(read('difficulty', store('league'))).toBe('league');
});
