import { describe, expect, it } from 'vitest';
import data from '../data/career.json';
import skillData from '../data/skills.json';
import { afterMatch, careerSheet, checkName, comesOn, grow, LOOKS, newCareer, newId, nextRung, RUNGS, rungOf, shareOf, suggestedName, type Career } from '../src/sim/career';
import { mvpOf } from '../src/sim/facts';
import { Match } from '../src/sim/match';
import { ourFixture, newSeason, nextWeek, isOver, readyFor, record, simulateFixture, toPlay } from '../src/sim/season';
import { opposition, ourSquad } from '../src/sim/team';
import { traitOf } from '../src/sim/traits';
import { whoIsHere } from '../src/sim/prep';

const US = 'basemakers';
const starter = (over: Partial<Career> = {}): Career => ({ ...newCareer(US, { name: 'Robin', style: 'all', look: 3 }), ...over });
const play = (c: Career, seed: number) => {
  const m = Match.create(careerSheet(c, ourSquad(US), seed), opposition('the-crabs'), seed, { user: 0, events: false });
  return m.simulate().snapshot();
};

describe('someone new', () => {
  it('has the same points as everyone else, whatever they are good at', () => {
    for (const s of data.styles) {
      const all = Object.values(s.skills);
      expect(all.reduce((a, b) => a + b, 0), s.name).toBe(skillData.startingTotal);
      expect(Math.min(...all)).toBeGreaterThanOrEqual(skillData.startingMin);
      expect(Math.max(...all)).toBeLessThanOrEqual(skillData.startingMax);
    }
  });
  it('has a trait whatever they look like, and is never mistaken for anyone in the squad', () => {
    for (const team of [US, 'the-crabs']) for (let n = 0; n < LOOKS + 5; n++) {
      expect(traitOf(newId(team, n))?.name).toBeTruthy();
      expect(ourSquad(team).players[newId(team, n)]).toBeUndefined();
    }
  });
  it('needs a name that nobody else has', () => {
    const squad = ourSquad(US);
    expect(checkName('  ', squad)).toEqual({ problem: 'none' });
    expect(checkName('<b>', squad)).toEqual({ name: 'b' });
    expect(checkName('KEITH', squad)).toEqual({ problem: 'taken' });
    expect(checkName('rachel', squad)).toEqual({ problem: 'taken' });
    expect(checkName(' Zoë  B ', squad)).toEqual({ name: 'Zoë B' });
    for (let n = 0; n < 256; n++) expect(checkName(suggestedName(n), squad)).toEqual({ name: suggestedName(n) });
  });
});

describe('growing', () => {
  it('takes more work the better they are, and stops at the top', () => {
    const c = starter();
    expect(grow(c, 'contact', 4)).toBe(false);
    expect(shareOf(c, 'contact')).toBeCloseTo(4 / 5);
    expect(grow(c, 'contact', 1)).toBe(true);
    expect([c.player.skills.contact, c.progress.contact]).toEqual([6, 0]);
    grow(c, 'contact', 1000);
    expect([c.player.skills.contact, shareOf(c, 'contact')]).toEqual([skillData.max, 1]);
  });
  it('comes from what they did in the match, and nothing is ever lost', () => {
    const c = starter({ standing: 10 });
    for (let seed = 1; seed <= 30; seed++) {
      const m = play(c, seed);
      const before = structuredClone(c);
      const news = afterMatch(c, m);
      const { id } = c.player;
      const hit = m.log.some((e) => e.batter === id && ['single', 'double', 'triple', 'homeRun'].includes(e.result));
      if (!hit) expect(c.player.skills.contact).toBe(before.player.skills.contact);
      expect(news.mvp).toBe(mvpOf(m, 0) === id);
      for (const k of Object.keys(c.player.skills) as (keyof typeof c.player.skills)[]) expect(c.player.skills[k]).toBeGreaterThanOrEqual(before.player.skills[k]);
      expect(c.standing).toBeGreaterThan(before.standing);
      expect(c.played).toBe(seed);
    }
  });
});

describe('a place in the team', () => {
  it('starts on the bench and is earned a step at a time', () => {
    const c = starter();
    const seen: string[] = [];
    for (const r of RUNGS) {
      c.standing = r.needs;
      seen.push(rungOf(c).id);
    }
    expect(seen).toEqual(RUNGS.map((r) => r.id));
    expect(nextRung(c)).toBeNull();
  });
  it('always leaves ten different people, a pitcher who can pitch, and the mainstay', () => {
    for (const team of [US, 'the-crabs']) for (const rung of RUNGS) for (let turn = 0; turn < 12; turn++) {
      const usual = ourSquad(team);
      const c = { ...newCareer(team, { name: 'Robin', style: 'all', look: 1 }), standing: rung.needs };
      const sheet = careerSheet(c, usual, turn);
      const { id } = c.player;
      expect(new Set(sheet.batting).size).toBe(10);
      expect(Object.values(sheet.fielding).sort()).toEqual([...sheet.batting].sort());
      expect(sheet.fielding.P).toBe(usual.fielding.P);
      expect(sheet.batting.includes(id)).toBe(rung.after === 0);
      expect(comesOn(c, sheet)?.afterInnings ?? 0).toBe(rung.after);
      if (rung.bats !== undefined) expect(sheet.batting[rung.bats]).toBe(id);
      if (team === US) expect(comesOn(c, sheet)?.off).not.toBe('maddy');
      expect(usual.players[id]).toBeUndefined();
    }
  });
  it('gets them on in every match of a season, and takes about a season to climb', () => {
    const climbed: number[] = [];
    let [matches, batted] = [0, 0];
    for (let seed = 1; seed <= 6; seed++) {
      const c = starter();
      const s = newSeason(seed);
      for (; !isOver(s); nextWeek(s)) {
        const f = ourFixture(s);
        if (f) {
          const sheet = careerSheet(c, whoIsHere(ourSquad(US), readyFor(s, f).away), seed + s.week);
          const m = simulateFixture(s, f, { us: sheet });
          expect(m.state.teams[m.state.user!].batting, `${seed} ${f.stage}`).toContain(c.player.id);
          matches++;
          batted += +m.state.log.some((e) => e.batter === c.player.id);
          afterMatch(c, m.snapshot());
        }
        for (const other of toPlay(s)) record(s, other, other.teams[0] < other.teams[1] ? [9, 4] : [4, 9]);
      }
      expect(c.played).toBeGreaterThan(7);
      climbed.push(c.standing);
    }
    // Coming on late, the order can end just before them. It should be rare.
    expect(batted / matches).toBeGreaterThan(0.9);
    for (const x of climbed) expect(x).toBeGreaterThanOrEqual(RUNGS[2].needs);
  }, 60_000);
});
