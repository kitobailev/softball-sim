import { describe, expect, it } from 'vitest';
import kits from '../data/kits.json';
import teams from '../data/teams.json';
import { DEFAULT_TEAM, kitOf, kitsFor } from '../src/sim/edition';
import { apart, clear, dressIn, madeOf, PALETTE, SHIRTS, type Colour, type Shirt } from '../src/sim/kits';
import { optionsFor } from '../src/sim/prep';
import { byLeague, byLetter, strengthOf } from '../src/sim/teams';

const ids = teams.teams.map((t) => t.id);
const theirKit = (them: string, us: Shirt) => kitsFor(us, them)[1];
describe('kits', () => {
  it('there is one for every team without an edition, made from the palette', () => {
    expect(Object.keys(kits.teams).sort()).toEqual(ids.filter((id) => id !== DEFAULT_TEAM).sort());
    for (const [id, k] of Object.entries(kits.teams)) {
      expect(SHIRTS, id).toContain(k.shirt);
      expect(PALETTE[k.sleeves as Colour], id).toBeTruthy();
      expect(k.sleeves, id).not.toBe(k.shirt);
    }
    // Two charities can share a colour, but nobody is given a made-up kit that somebody else wears.
    const worn = ids.map((id) => JSON.stringify(kitOf(id)));
    for (const id of ids) if (!kits.charityColours.includes(id)) expect(worn.filter((k) => k === JSON.stringify(kitOf(id))), id).toHaveLength(1);
  });
  it('teams with a confirmed colour start in it', () => {
    const shirts = Object.fromEntries([...kits.charityColours, ...kits.ownColours].map((id) => [id, (kits.teams as Record<string, { shirt: string }>)[id].shirt]));
    expect(shirts).toEqual({
      'mighty-cruks': 'pink', 'fairtrade-tea-rexes': 'sky', 'msf-manta-rays': 'red', shablamnesty: 'yellow', 'team-sally-army': 'red', 'dt-underdogs': 'gold',
      girlguiding: 'navy', 'nspcc-narwhals': 'white', 'geckos-and-only-st-john': 'charcoal', 'parkinsons-peacocks': 'blue', 'crisis-catastrophes': 'red', goshtriches: 'blue',
      'age-against-the-machine': 'navy', 'kings-2-be': 'red', 'water-raiders': 'sky', 'london-raiders': 'pink',
    });
    for (const id of ['nspcc-narwhals', 'geckos-and-only-st-john']) expect(kitOf(id).sleeves).toBe(PALETTE.green);
  });
  it('nobody shares a shirt with a team from their own league, except two red charities', () => {
    const reds = ['crisis-catastrophes', 'kings-2-be'];
    for (let l = 1; l <= 8; l++) {
      const league = teams.teams.filter((t) => t.league === l).map((t) => t.id);
      const pair = reds.every((id) => league.includes(id));
      expect(new Set(league.map((id) => kitOf(id).body)).size, `League ${l}`).toBe(pair ? 5 : 6);
    }
    // They are not in the same kit, and whoever is the opposition changes shirt when they meet
    const [a, b] = reds.map(kitOf);
    expect(a).not.toEqual(b);
    expect(a.body).toBe(b.body);
    expect(theirKit(reds[0], b).body).not.toBe(b.body);
    expect(theirKit(reds[1], a).body).not.toBe(a.body);
  });
  it('any two sides can be told apart, by anyone, whatever we have come as', () => {
    const costumes = optionsFor('costume').flatMap((c) => (c.kit ? [c.kit] : []));
    const ours = [...ids.map(kitOf), ...costumes, ...SHIRTS.map((shirt) => madeOf({ shirt, sleeves: 'white' }))];
    for (const us of ours) for (const them of [...ids, 'old-faces', null]) expect(clear(...kitsFor(us, them)), `${us.body} v ${them}`).toBe(true);
  });
  it('the other side keep their own shirts unless they are too much like ours', () => {
    expect(theirKit('dt-underdogs', kitOf(DEFAULT_TEAM))).toEqual(kitOf('dt-underdogs'));
    const same = kitOf('dt-underdogs');
    expect(theirKit('dt-underdogs', same).body).not.toBe(same.body);
    expect(theirKit('dt-underdogs', same).sleeves).toBe(same.sleeves);
  });
  it('a real kit is never changed, so whoever meets it changes instead', () => {
    const real = kitOf(DEFAULT_TEAM);
    for (const id of ids) expect(theirKit(DEFAULT_TEAM, kitOf(id))).toEqual(real);
    // White against pale grey, which is what showed that the two had to be further apart
    expect(clear(kitOf('the-crabs'), real)).toBe(false);
    const [ours] = kitsFor(kitOf('the-crabs'), DEFAULT_TEAM);
    expect([ours.body, ours.sleeves]).toEqual([PALETTE.navy, kitOf('the-crabs').sleeves]);
    expect(kitsFor(kitOf('goshtriches'), DEFAULT_TEAM)[0]).toEqual(kitOf('goshtriches'));
  });
  it('red and green are close for some, and black and white never are', () => {
    expect(apart('#B04A30', '#6E7A2F')).toBeLessThan(25);
    expect(apart('#000000', '#FFFFFF')).toBeGreaterThan(90);
  });
});
describe('colours of your own', () => {
  it('can be chosen, change what the other side wear, and go back', () => {
    const usual = kitOf('the-crabs');
    dressIn('the-crabs', { shirt: 'navy', sleeves: 'lime', stripe: 'lime' });
    expect(kitOf('the-crabs')).toEqual({ body: PALETTE.navy, pinstripe: PALETTE.lime, sleeves: PALETTE.lime, shoulders: PALETTE.lime });
    expect(theirKit('dt-underdogs', kitOf('the-crabs')).body).not.toBe(PALETTE.navy);
    dressIn('the-crabs', { shirt: 'green', sleeves: 'nonsense' as Colour });
    expect(kitOf('the-crabs')).toEqual(usual);
    dressIn('the-crabs', null);
    expect(kitOf('the-crabs')).toEqual(usual);
  });
  it('never change a team with an edition', () => {
    const real = kitOf(DEFAULT_TEAM);
    dressIn(DEFAULT_TEAM, { shirt: 'pink', sleeves: 'lime' });
    expect(kitOf(DEFAULT_TEAM)).toEqual(real);
    dressIn(DEFAULT_TEAM, null);
  });
});
describe('finding a team', () => {
  it('every team is in one group, and each group fits on the screen', () => {
    for (const groups of [byLetter(), byLeague()]) {
      expect(groups.flatMap((g) => g.teams.map((t) => t.id)).sort()).toEqual(ids.filter((id) => id !== DEFAULT_TEAM).sort());
      for (const g of groups) expect(g.teams.length, g.name).toBeLessThanOrEqual(8);
    }
    expect(byLetter().find((g) => g.teams.some((t) => t.id === 'the-crabs'))!.name).toContain('C');
  });
  it('says how strong a side is without giving a number', () => {
    for (const t of teams.teams) expect(strengthOf(t)).toMatch(/^[A-Z][a-z ]+$/);
    expect(strengthOf(teams.teams.find((t) => t.strength === 2)!)).toBe('Underdogs');
  });
});
