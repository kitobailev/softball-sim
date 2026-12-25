import { describe, expect, it } from 'vitest';
import squad from '../data/basemakers.json';
import looks from '../data/looks.json';
import teams from '../data/teams.json';
import { kitOf, waitingOf } from '../src/sim/edition';
import { optionsFor } from '../src/sim/prep';
import { ballPath } from '../src/sim/ballPath';
import { groundAt, PARKS } from '../src/sim/config';
import { read } from '../src/state/save';
import { Brush } from '../src/ui/art/paint';
import { paintPark } from '../src/ui/art/parks';
import { add, Body, DAYLIGHT, long, sub } from '../src/ui/art/body';
import { faced, facing, paintFigure } from '../src/ui/art/figure';
import { arrange, groupInto, MOST, settle, STANDING } from '../src/ui/art/group';
import { BONE, skeleton, turned } from '../src/ui/art/pose';
import { asDescribed, capColours, lookKey, wear, BATTER_BOX, BATTER_POSES, drawPerson, FILM, lookOf, PERSON_BOX, POSES } from '../src/ui/art/people';
import { STEPS, waitingPose } from '../src/ui/art/waiting';
import { BATTING, FIELDING, project } from '../src/ui/view';

const drawn = (b: Brush, x: number, y: number) => b.data[(y * b.w + x) * 4 + 3] > 0;

describe('figures', () => {
  // A pose that spills out of its box would be cut off on screen.
  for (const [set, box] of [[BATTER_POSES, BATTER_BOX], [POSES, PERSON_BOX]] as const) {
    const ways = box === PERSON_BOX ? [0, 1, 2, 3, 4, 5, 6, 7] : [0];
    it.each(Object.entries(set))('%s fits inside its box, whichever way they face', (_, pose) => {
      const s = 7;
      for (const way of ways) {
        const b = new Brush((box.left + box.right) * s, (box.up + box.down) * s);
        drawPerson(b, box.left * s, box.up * s, s, faced(pose, way), squad.kit.home, { ...lookOf('keith'), height: 1.06, build: 1.12, style: 'curly' }, { tip: way % 2 ? 0.4 : 0.1 });
        let count = 0;
        let edge = '';
        for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (drawn(b, x, y)) {
          count++;
          if (x < 1 || y < 1 || x >= b.w - 1 || y >= b.h - 1) edge = `${x}, ${y}, facing ${way}`;
        }
        expect(edge).toBe('');
        expect(count).toBeGreaterThan(200);
      }
    });
    it.each(Object.entries(set))('%s keeps every bone its own length and both feet off the inside of the ground', (_, pose) => {
      const { arms, legs, head } = skeleton(pose);
      for (const { shoulder, elbow, hand } of arms) {
        expect(long(sub(elbow, shoulder))).toBeCloseTo(BONE.upper, 1);
        expect(long(sub(hand, elbow))).toBeCloseTo(BONE.fore, 1);
      }
      for (const { hip, knee, ankle } of legs) {
        expect(long(sub(knee, hip))).toBeCloseTo(BONE.thigh, 1);
        expect(long(sub(ankle, knee))).toBeCloseTo(BONE.shin, 1);
        expect(ankle[2]).toBeGreaterThan(0.2);
      }
      expect(head.at[2]).toBeGreaterThan(2);
    });
  }
  it('both hands stay on the bat all the way through a swing', () => {
    for (const [name, pose] of Object.entries(BATTER_POSES)) {
      const { arms } = skeleton(pose);
      const apart = long(sub(arms[0].hand, arms[1].hand));
      if (!name.startsWith('bunt')) expect(apart, name).toBeLessThan(0.45);
    }
  });
  it('a swing never jumps from one picture to the next', () => {
    for (const film of ['ready', 'load', 'hit', 'through', 'bunt'] as const)
      for (let i = 1; i < FILM[film]; i++) {
        const [a, b] = [skeleton(BATTER_POSES[`${film}${i - 1}`]), skeleton(BATTER_POSES[`${film}${i}`])];
        expect(long(sub(a.arms[0].hand, b.arms[0].hand)), `${film}${i}`).toBeLessThan(1.5);
        expect(long(sub(a.head.at, b.head.at)), `${film}${i}`).toBeLessThan(0.35);
      }
  });
  it('someone going each way faces that way', () => {
    // Straight at the viewer, right across, away, and left across
    expect([facing(0, -1), facing(1, 0), facing(0, 1), facing(-1, 0)]).toEqual([0, 2, 4, 6]);
    const { root } = skeleton(faced(POSES.stand, facing(1, 0)));
    expect(root.f[0]).toBeCloseTo(1);
  });
  it('any team can wear their own colours', () => {
    const b = new Brush(80, 130);
    drawPerson(b, 40, 118, 14, POSES.stand, { body: '#00FF00', pinstripe: '#00FF00', sleeves: '#00FF00', shoulders: '#00FF00' }, lookOf('anyone'));
    let green = 0;
    for (let i = 0; i < b.data.length; i += 4) if (b.data[i + 3] && b.data[i + 1] > 90 && b.data[i + 1] > b.data[i] * 1.5 && b.data[i + 1] > b.data[i + 2] * 1.5) green++;
    expect(green).toBeGreaterThan(400);
  });
  it('the squad are drawn just as the data has them, and the legends stay neutral until described', () => {
    for (const { id, look: { notes: _, ...all } } of squad.players) {
      // What someone always has on is not a choice, so it is not part of what can be set.
      const { always: __, ...look } = { always: null, ...all };
      expect(look.hair, id).not.toBeNull();
      const now = asDescribed(lookOf(id));
      expect({ ...now, accessories: [...now.accessories].sort() }, id).toEqual({ ...look, accessories: [...look.accessories].sort() });
    }
    expect(new Set(squad.legends.map((p) => JSON.stringify(lookOf(p.id)))).size).toBe(1);
  });
  it('nothing shows through a cap, whatever the hair and whichever way they face', () => {
    const [w, h, s] = [70, 70, 28];
    const crown = Math.round(35 + s * (5.75 - skeleton(POSES.stand).head.at[2] - 0.7 * BONE.head));
    const picture = (look: object, way: number) => {
      const b = new Brush(w, h);
      drawPerson(b, 35, 35 + s * 5.75, s, faced(POSES.stand, way), kitOf('basemakers'), { ...lookOf('keith'), beard: false, height: 1, cap: true, capColour: 'gold', ...look });
      return b.data;
    };
    const differ = (a: Uint8ClampedArray, b: Uint8ClampedArray, x: number, y: number) => { const i = (y * w + x) * 4; return a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]; };
    for (const style of looks.styles) for (let way = 0; way < 8; way++) {
      const usual = picture({ style, skin: 'light', hair: 'black' }, way);
      const other = picture({ style, skin: 'dark', hair: 'blond' }, way);
      const cap = picture({ style, skin: 'light', hair: 'black', capColour: 'black' }, way);
      let holes = 0;
      // The crown of the cap. Under the brim there is a face to see.
      for (let y = 0; y < crown; y++) for (let x = 0; x < w; x++) {
        if (!differ(usual, other, x, y)) continue;
        const near = (dx: number, dy: number) => [1, 2, 3, 4, 5, 6].some((n) => x + dx * n >= 0 && x + dx * n < w && y + dy * n >= 0 && y + dy * n < h && differ(usual, cap, x + dx * n, y + dy * n) && !differ(usual, other, x + dx * n, y + dy * n));
        if (near(1, 0) && near(-1, 0) && near(0, 1) && near(0, -1)) holes++;
      }
      expect(holes, `${style}, facing ${way}`).toBe(0);
    }
  });
  it('long hair falls behind the shoulders and over the back of the shirt', () => {
    const below = (way: number, cap: boolean) => {
      const [a, b] = ['black', 'blond'].map((hair) => { const b = new Brush(90, 180); drawPerson(b, 45, 170, 24, { ...faced(POSES.stand, way), glove: false }, kitOf('basemakers'), { ...lookOf('emily'), cap, hair: hair as 'black' }); return b.data; });
      let n = 0;
      // From a little under the collar
      for (let i = 90 * Math.round(170 - 24 * 4.6) * 4; i < a.length; i += 4) if (a[i] !== b[i]) n++;
      return n;
    };
    for (const cap of [false, true]) {
      expect(below(0, cap)).toBe(0);
      expect(below(4, cap)).toBeGreaterThan(40);
    }
  });
  it('every hair style can be told apart from in front, large and small', () => {
    const [w, h] = [90, 90];
    const picture = (style: string, cap: boolean, size: number, hair: 'black' | 'blond' = 'black') => {
      const b = new Brush(w, h);
      drawPerson(b, 45, 45 + size * 5.6, size, { ...POSES.stand, glove: false }, kitOf('basemakers'), { ...lookOf('emily'), height: 1, style, cap, hair });
      return b.data;
    };
    for (const size of [28, 12]) {
      const outside = (style: string, cap: boolean) => {
        const [a, short] = [picture(style, cap, size), picture('short', cap, size)];
        let n = 0;
        for (let i = 3; i < a.length; i += 4) if (a[i] && !short[i]) n++;
        return n / size ** 2;
      };
      // Part of the tail, and the curls over the ears, stick out past the outline of someone with short hair.
      for (const cap of [false, true]) for (const style of ['ponytail', 'curly', 'long']) expect(outside(style, cap), `${style} at ${size}, ${cap ? 'cap' : 'no cap'}`).toBeGreaterThan(0.06);
    }
  });
  it('a cup is held up as high as whoever has it can reach', () => {
    const low = (height: number) => {
      const body = new Body(20);
      const cups: number[] = [];
      const place = body.surface.bind(body);
      // The cup is the shiniest thing there.
      body.surface = (nu, nv, f, paint, gloss, gaps) => { if (gloss === 0.9 && nu === 28) cups.push(body.place.at[2]); place(nu, nv, f, paint, gloss, gaps); };
      groupInto(body, { looks: [{ ...lookOf('emily'), height }], lift: null, kit: kitOf('basemakers'), seed: 0, mascot: null, medal: null, cup: true, banner: false, scene: 'up' });
      return cups[0];
    };
    expect(low(1.1) / low(1)).toBeCloseTo(1.1);
    expect(low(0.9) / low(1)).toBeCloseTo(0.9);
  });
  it('a look set on the phone goes over the data, survives being copied, and can be taken off again', () => {
    const before = lookOf('keith');
    const set = { skin: 'dark', hair: 'grey', style: 'curly', accessories: ['glasses', 'trousers'] };
    wear({ keith: set, nobody: { hair: 'purple', accessories: [] }, broken: null as never });
    expect(lookOf('keith')).toMatchObject({ skin: 'dark', hair: 'grey', style: 'curly', glasses: true, cap: false, shorts: false });
    expect(asDescribed(lookOf('keith'))).toEqual(set);
    // Something that cannot be drawn is left alone
    expect(lookOf('nobody').hair).not.toBe('purple');
    wear({});
    expect(lookOf('keith')).toEqual(before);
  });
  it('Will always has jorts on, whatever is chosen, and nobody else ever does', () => {
    const jorts = { shorts: true, jorts: true };
    const was = lookOf('will');
    expect(was).toMatchObject(jorts);
    // On either side, and in a look saved before there were any
    expect(lookOf('vs-will')).toMatchObject(jorts);
    const saved = { skin: 'tan', hair: 'grey', style: 'curly', accessories: ['trousers', 'glasses', 'cap'], height: 0.95, cap: 'gold' };
    const sneaky = { hair: 'black', accessories: ['jorts', 'cap'], always: ['jorts'], jorts: true } as never;
    wear({ will: saved, 'will-jr': sneaky, keith: sneaky, rachel: sneaky, 'basemakers:107': sneaky });
    expect(lookOf('will')).toMatchObject({ ...jorts, skin: 'tan', hair: 'grey', style: 'curly', glasses: true, cap: true, capColour: 'gold', height: 0.95 });
    for (const id of ['will-jr', 'keith', 'rachel', 'basemakers:107']) expect(lookOf(id).jorts, id).toBeUndefined();
    wear({});
    expect(lookOf('will')).toEqual(was);
    const everyone = [...squad.players, ...squad.legends].map((p) => p.id).filter((id) => id !== 'will');
    for (const id of [...everyone, ...Array.from({ length: 3000 }, (_, i) => `basemakers:${i}`), ...Array.from({ length: 300 }, (_, i) => `the-crabs-${i}`), 'anyone']) expect(lookOf(id).jorts, id).toBeUndefined();
    expect(lookKey(was)).not.toBe(lookKey({ ...was, jorts: undefined }));
  });
  it('jorts can be told from the team shorts at any size and in any costume', () => {
    const count = (size: number, kit: ReturnType<typeof kitOf>, look: ReturnType<typeof lookOf>, way: number) => {
      const b = new Brush(size * 7, size * 8);
      drawPerson(b, size * 3.5, size * 7, size, faced({ ...POSES.stand, glove: false }, way), kit, look);
      let blue = 0;
      // Between the waist and the knee
      for (let y = Math.round(size * 3.6); y < size * 5.4; y++) for (let x = 0; x < b.w; x++) {
        const [r, , bl, a] = b.data.subarray((y * b.w + x) * 4, (y * b.w + x) * 4 + 4);
        if (a && bl > 95 && bl > r * 1.25) blue++;
      }
      return blue / size ** 2;
    };
    const plain = { ...lookOf('will'), jorts: undefined };
    for (const kit of [kitOf('basemakers'), ...optionsFor('costume').flatMap((c) => (c.kit ? [c.kit] : []))]) for (const size of [28, 12, 7, 5]) for (const way of [0, 2, 4])
      expect(count(size, kit, lookOf('will'), way) - count(size, kit, plain, way), `${kit.body} at ${size}, ${way}`).toBeGreaterThan(0.6);
  });
  it('a look at the watch is made of small steps, there and back, with one hand always on the bag', () => {
    for (const move of ['watch', 'road'] as const) {
      const poses = Array.from({ length: STEPS[move] + 1 }, (_, i) => skeleton(waitingPose(move, i)));
      expect(poses[0]).toEqual(skeleton(waitingPose('watch', 0)));
      for (let i = 1; i < poses.length; i++) {
        expect(long(sub(poses[i].arms[1].hand, poses[i - 1].arms[1].hand))).toBeLessThan(0.3);
        expect(long(sub(poses[i].arms[0].hand, poses[0].arms[0].hand))).toBeLessThan(0.15);
      }
    }
    const [still, glance] = [0, STEPS.watch].map((i) => skeleton(waitingPose('watch', i)));
    expect(glance.arms[1].hand[2] - still.arms[1].hand[2]).toBeGreaterThan(1);
    expect(waitingOf('basemakers')?.who).toBe('will');
    expect(waitingOf('the-crabs')).toBeNull();
  });
  it('height and cap colour are part of a look, and make-believe ones are left out', () => {
    const before = lookOf('keith');
    const set = { skin: 'tan', hair: 'black', style: 'short', accessories: ['cap'], height: 1.1, cap: 'gold' };
    wear({ keith: set, maddy: { hair: 'black', accessories: [], height: 9 } });
    expect(lookOf('keith')).toMatchObject({ height: 1.1, capColour: 'gold' });
    expect(asDescribed(lookOf('keith'))).toEqual(set);
    expect(lookKey(lookOf('keith'))).not.toBe(lookKey({ ...lookOf('keith'), capColour: 'sky' }));
    expect(lookOf('maddy').height).toBe(1);
    // One saved before there was either
    wear({ keith: { skin: 'tan', hair: 'black', style: 'short', accessories: ['cap'] } });
    expect(lookOf('keith').height).toBe(1);
    expect(lookOf('keith').capColour).toBeUndefined();
    wear({});
    expect(lookOf('keith')).toEqual(before);
  });
  it('changing one thing about someone made up leaves the rest as it was', () => {
    const was = lookOf('basemakers:107');
    wear({ 'basemakers:107': { ...asDescribed(was), hair: 'red' } });
    expect(lookOf('basemakers:107')).toEqual({ ...was, hair: 'red', cap: !!was.cap, backwards: was.backwards || undefined });
    wear({});
  });
  it('every team is offered caps that can be told apart, its own first', () => {
    for (const { id } of teams.teams) {
      const colours = Object.entries(capColours(kitOf(id)));
      expect(colours[0]).toEqual(['team', kitOf(id).sleeves]);
      expect(colours.length, id).toBeGreaterThanOrEqual(5);
      expect(colours.length).toBeLessThanOrEqual(6);
    }
  });
  it('the cap is drawn in its colour, and nothing else changes', () => {
    const picture = (capColour?: string) => { const b = new Brush(120, 220); drawPerson(b, 60, 205, 28, POSES.stand, kitOf('basemakers'), { ...lookOf('keith'), cap: true, capColour }); return b.data; };
    const [own, gold] = [picture(), picture('gold')];
    let [yellow, below] = [0, 0];
    for (let i = 0; i < own.length; i += 4) if (own[i] !== gold[i] || own[i + 1] !== gold[i + 1]) (i / 4 / 120 < 75 ? yellow++ : below++);
    expect(yellow).toBeGreaterThan(80);
    expect(below).toBe(0);
  });
  it('the tallest and the shortest fit in every picture', () => {
    for (const height of [looks.heights.steps[0], looks.heights.steps.at(-1)!]) for (const [poses, box] of [[POSES, PERSON_BOX], [BATTER_POSES, BATTER_BOX]] as const) for (const [name, pose] of Object.entries(poses)) for (const way of [0, 2, 4, 6]) {
      const { w, h, data } = paintFigure({ key: '', size: 8, box, pose: poses === POSES ? faced(pose, way) : pose, kit: kitOf('basemakers'), look: { ...lookOf('keith'), height }, light: DAYLIGHT, tip: 0.09 });
      let edge = 0;
      for (let x = 0; x < w; x++) edge += +(data[x * 4 + 3] > 0) + +(data[((h - 1) * w + x) * 4 + 3] > 0);
      for (let y = 0; y < h; y++) edge += +(data[y * w * 4 + 3] > 0) + +(data[(y * w + w - 1) * 4 + 3] > 0);
      expect(edge, `${name} at ${height}, facing ${way}`).toBe(0);
    }
  });
  it('made-up players vary, but always look like themselves', () => {
    expect(new Set(Array.from({ length: 10 }, (_, i) => JSON.stringify(lookOf(`dt-${i}`)))).size).toBeGreaterThan(7);
    expect(lookOf('dt-3')).toEqual(lookOf('dt-3'));
  });
});

describe('the team photo', () => {
  const everyone = Array.from({ length: MOST + 1 }, (_, n) => n);
  it.each(['sideways', 'shoulders', null] as const)('has room for every number of people, lifted %s', (lift) => {
    for (const n of everyone) for (let way = 0; way < 16; way++) {
      const { back, front, lifted } = arrange(n, lift, way);
      expect(back.length + front.length, `${n} people`).toBe(n);
      const heads = [...back, ...front, ...(lift ? [lifted] : [])].map((p) => {
        const { head, chest } = skeleton(p.pose, 1, 1, p.stand ?? turned(STANDING, p.turn ?? 0));
        expect(chest.at[2] + (p.z ?? 0)).toBeGreaterThan(1.5);
        return [head.at[0] + p.x, head.at[1] + p.y, head.at[2] + (p.z ?? 0)] as const;
      });
      heads.forEach((a, i) => heads.slice(i + 1).forEach((b) => expect(long(sub(a, b)), `two heads together, ${n} people, way ${way}`).toBeGreaterThan(0.75)));
      // Nobody's face is behind someone else's
      heads.forEach((a, i) => heads.slice(i + 1).forEach((b) => expect(Math.hypot(a[0] - b[0], a[2] - b[2]), `one face hides another, ${n} people, way ${way}`).toBeGreaterThan(0.55)));
      for (const [x] of heads) expect(Math.abs(x)).toBeLessThan(6.3);
    }
  });
  it('is not the same every time', () => {
    for (const lift of ['sideways', 'shoulders'] as const) {
      // Not even when one is turned the other way round to look like another
      const shape = (way: number, over: number) => { const a = arrange(10, lift, way); return [...a.back, ...a.front].map((p) => Math.round(p.x * over * 2) / 2).sort((x, y) => x - y).join(); };
      const seen = [0, 1, 2, 3].map((way) => [shape(way, 1), shape(way, -1)]);
      seen.forEach((a, i) => seen.slice(i + 1).forEach((b) => expect(b).not.toContain(a[0])));
    }
  });
  it('neighbours never have the same expression and the same tilt, and heads are at different heights', () => {
    for (let way = 0; way < 8; way++) {
      const { back, front } = arrange(10, 'sideways', way);
      const row = [...back, ...front].sort((a, b) => a.x - b.x);
      row.slice(1).forEach((p, i) => expect([p.pose.mood, p.pose.look]).not.toEqual([row[i].pose.mood, row[i].pose.look]));
      expect(new Set(row.map((p) => p.pose.mood)).size).toBe(3);
      const highs = back.map((p) => skeleton(p.pose).head.at[2]);
      expect(Math.max(...highs) - Math.min(...highs)).toBeGreaterThan(0.2);
    }
  });
  it('an arm round somebody ends on their shoulder', () => {
    let n = 0;
    for (let way = 0; way < 8; way++) for (const lift of ['sideways', 'shoulders'] as const) {
      const row = settle(arrange(10, lift, way).back);
      const all = row.map((p) => ({ p, bones: skeleton(p.pose, 1, 1, turned(STANDING, p.turn ?? 0)) }));
      for (const { p, bones } of all) for (const i of [0, 1]) if (p.round?.[i] && p.pose.fingers?.[i]) {
        const hand = add([p.x, p.y, p.z ?? 0], bones.arms[i].hand);
        const near = Math.min(...all.filter((q) => q.p !== p).flatMap((q) => q.bones.arms.map((a) => long(sub(add([q.p.x, q.p.y, q.p.z ?? 0], a.shoulder), hand)))));
        expect(near, `${lift} ${way}`).toBeLessThan(0.45);
        n++;
      }
    }
    expect(n).toBeGreaterThan(20);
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
    const [yellow, ring] = [light(0xdd, 0xe0, 0x3a), light(0x23, 0x24, 0x0f)];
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
