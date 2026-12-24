import { describe, expect, it } from 'vitest';
import { matchTuning, POSITIONS } from '../src/sim/config';
import { Match } from '../src/sim/match';
import { askAgain, chosen, drillLevel, optionsFor, PARTS, usualReady, whoIsHere, type Ready } from '../src/sim/prep';
import { createMatch, newSeason, nextWeek, ourFixture, readyFor } from '../src/sim/season';
import { opposition, ourSquad } from '../src/sim/team';

const team = () => ourSquad('basemakers');
const ready = (o: Partial<Ready> = {}): Ready => ({ ...usualReady(team(), 1), away: [], ...o });
const start = (o: Parameters<typeof Match.create>[3] = {}) => Match.create(team(), opposition('dt-underdogs'), 7, { user: 0, events: false, ...o });

describe('getting ready', () => {
  it('every choice makes a different match', () => {
    for (const part of PARTS) {
      // A prize changes how we look, and nothing else.
      for (const o of optionsFor(part)) if (o.prize) expect(o.effects).toEqual({});
      const all = optionsFor(part).filter((o) => !o.prize).map(({ id }) => JSON.stringify({ ...start({ ready: ready({ [part]: id }) }).snapshot(), costume: null }));
      expect(new Set(all).size, part).toBe(all.length);
    }
    const drills = [null, { id: 'batting', level: 1 }, { id: 'batting', level: 2 }, { id: 'catching', level: 2 }] as Ready['drill'][];
    expect(new Set(drills.map((drill) => JSON.stringify(start({ ready: ready({ drill }) }).snapshot()))).size).toBe(4);
    const fields = matchTuning.alignments.map((a) => JSON.stringify(Match.create(opposition('dt-underdogs'), team(), 7, { user: 1, field: a.id }).positions));
    expect(new Set(fields).size).toBe(matchTuning.alignments.length);
  });
  it('a boost only lasts as long as it says', () => {
    const m = start({ ready: ready({ snacks: 'flapjacks' }) });
    const power = () => (m.startAtBat().batter.power);
    const early = power();
    m.state.inning = 2;
    expect(early - power()).toBe(1);
  });
  it('costumes are kept with the match, and only fielders for our side move', () => {
    expect(start({ ready: ready({ costume: 'loud' }) }).state.costume).toBe('loud');
    expect(chosen('costume', 'none').kit).toBeUndefined();
    // We are batting, so the other side stand where they always do.
    expect(start({ field: 'deep' }).positions).toEqual(matchTuning.alignments[0].positions);
  });
  it('training pays more the better it goes', () => {
    expect([0, 0.39, 0.4, 0.74, 0.75, 1].map(drillLevel)).toEqual([0, 0, 1, 1, 2, 2]);
  });
});

describe('who can make it', () => {
  it('leaves a full side whoever is away', () => {
    for (const id of ['basemakers', 'the-crabs']) for (let seed = 1; seed < 80; seed++) {
      const t = ourSquad(id);
      const { away } = usualReady(t, seed);
      expect(away.length).toBeGreaterThan(0);
      expect(away.length).toBeLessThanOrEqual(3);
      const here = whoIsHere(t, away);
      expect(new Set(here.batting).size).toBe(10);
      expect(POSITIONS.every((pos) => here.batting.includes(here.fielding[pos]))).toBe(true);
      for (const x of away) expect([...here.batting, ...here.bench]).not.toContain(x);
      expect(here.planned.every((p) => !away.includes(p.on) && !away.includes(p.off))).toBe(true);
    }
  });
  it('asking again works some of the time, and only once', () => {
    let came = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const r = usualReady(team(), seed);
      const before = r.away.length;
      const back = askAgain(r, seed);
      if (back) came++;
      expect(r.away.length).toBe(before - (back ? 1 : 0));
      expect(askAgain(r, seed)).toBeNull();
    }
    expect(came).toBeGreaterThan(90);
    expect(came).toBeLessThan(150);
  });
  it('is the same however often you look, and is who turns up to the match', () => {
    const s = newSeason(12);
    nextWeek(s);
    const f = ourFixture(s)!;
    const r = readyFor(s, f);
    expect(readyFor(s, f)).toBe(r);
    const m = createMatch(s, f, { watched: true });
    const us = m.state.teams[m.state.user!];
    for (const id of r.away) expect(us.batting).not.toContain(id);
  });
});
