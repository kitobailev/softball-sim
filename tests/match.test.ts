import { describe, expect, it } from 'vitest';
import { matchTuning } from '../src/sim/config';
import type { BattedBall } from '../src/sim/contact';
import { Match } from '../src/sim/match';
import { LivePlay, type PlaySetup } from '../src/sim/play';
import { createRng } from '../src/sim/rng';
import { opposition, ourSquad, substitute } from '../src/sim/team';
import { nine, player } from './helpers';

const start = (seed = 1, options = {}) => Match.create(ourSquad('basemakers'), opposition('dt-underdogs'), seed, options);
const sure = { catching: 10, throwing: 10 };
/** A generator that never fumbles or throws wild. */
const steady = { ...createRng(1), next: () => 0.5 };
const live = (ball: BattedBall, on: PlaySetup['on'], extra: Partial<PlaySetup> = {}) =>
  new LivePlay({ ball, batter: player('bat'), on, outs: 0, fielders: nine(sure), rng: steady, ...extra });
const grounder = (spray: number, speed = 80): BattedBall => ({ speed, launch: -6, spray, height: 2.5 });
const highBall: BattedBall = { speed: 79, launch: 48, spray: -12.5, height: 3 };
const [a, b, c] = ['a', 'b', 'c'].map((id) => player(id, { speed: 5 }));

describe('walks', () => {
  it.each([
    [[null, null, null], ['X', null, null], 0],
    [['a', null, null], ['X', 'a', null], 0],
    [[null, 'b', null], ['X', 'b', null], 0],
    [['a', null, 'c'], ['X', 'a', 'c'], 0],
    [['a', 'b', 'c'], ['X', 'a', 'b'], 1],
  ])('from %j', (before, after, runs) => {
    const m = start();
    const batter = m.batter.id;
    m.state.bases = [...before];
    expect(m.finishWalk().runs.length).toBe(runs);
    expect(m.state.bases).toEqual(after.map((x) => (x === 'X' ? batter : x)));
  });
});

describe('a ball in play', () => {
  it('only forces runners with everyone behind them full', () => {
    const p = live(grounder(-10), [a, null, c]);
    const [bat, first, third] = p.runners;
    expect([bat, first, third].map((r) => p.isForced(r))).toEqual([true, true, false]);
  });
  it('can turn a ground ball into a double play', () => {
    const slow = (id: string) => player(id, { speed: 1 });
    const p = live(grounder(-14, 95), [slow('a'), null, null], { batter: slow('bat') }).finish();
    expect(p.outs.map((o) => [o.player, o.base, o.how])).toEqual([['a', 2, 'forceOut'], ['bat', 1, 'forceOut']]);
  });
  it('counts no run when the third out is a force', () => {
    const p = live(grounder(-14, 95), [a, b, c], { outs: 2 }).finish();
    expect(p.outs.at(-1)!.how).toBe('forceOut');
    expect(p.runs).toEqual([]);
  });
  it('counts no run when the third out is a catch', () => {
    const p = live(highBall, [null, null, c], { outs: 2, control: 'running' });
    p.send(p.runners[1]);
    const s = p.finish();
    expect(s.batter).toBe('caught');
    expect(s.runs).toEqual([]);
  });
  it('puts out a runner who left early and could not get back', () => {
    const p = live(highBall, [a, null, null], { control: 'running' });
    p.send(p.runners[1]);
    const s = p.finish();
    expect(s.batter).toBe('caught');
    expect(s.outs.map((o) => o.player)).toEqual(['bat', 'a']);
  });
  it('keeps runners who wait on their base after a catch', () => {
    const s = live(highBall, [a, null, null]).finish();
    expect(s.batter).toBe('caught');
    expect(s.bases).toEqual(['a', null, null]);
  });
  it('sends the runner in front too, so two never share a base', () => {
    const p = live({ speed: 95, launch: 18, spray: 20, height: 3 }, [a, null, null], { control: 'running' });
    while (p.t < 1.8) p.advance(1 / 30);
    const [bat, first] = p.runners;
    bat.target = 1;
    first.target = 2;
    p.send(bat);
    expect([bat.target, first.target]).toEqual([2, 3]);
  });
  it('gives the same result however often the screen refreshes', () => {
    const at = (fps: number) => {
      const p = live(grounder(20, 90), [a, b, null], { rng: createRng(5) });
      for (let i = 0; i < fps * 40 && !p.over; i++) p.advance(1 / fps);
      return p.summary();
    };
    expect(at(144)).toEqual(at(60));
    expect(at(24)).toEqual(at(60));
  });
});

describe('covering the bases', () => {
  it('never moves anyone further than they could run, whoever goes for the ball', () => {
    const chasers = new Set<string>();
    for (let spray = -44; spray <= 44; spray += 4) for (const speed of [60, 80, 100]) for (const on of [[null, null, null], [a, b, c]]) {
      const p = live(grounder(spray, speed), on);
      chasers.add(p.chaser);
      let was = structuredClone(p.spots);
      let chasing = true;
      while (!p.over) {
        p.advance(1 / 30);
        // Whoever is after the ball reaches out for the last bit of it.
        const most = chasing && p.ball.mode !== 'hit' ? 3 : 1.2;
        chasing = p.ball.mode === 'hit';
        for (const [pos, s] of Object.entries(p.spots)) expect(Math.hypot(s.x - was[pos as 'P'].x, s.y - was[pos as 'P'].y), `${pos} at ${p.t}`).toBeLessThan(most);
        was = structuredClone(p.spots);
      }
    }
    expect(chasers.size).toBeGreaterThan(5);
  });
});

describe('fielding by hand', () => {
  const until = (p: LivePlay, t: number) => {
    while (p.t < t) p.advance(1 / 60);
  };
  it('catches with a tap on time, and drops it otherwise', () => {
    const good = live(highBall, [null, null, null], { control: 'fielding' });
    until(good, good.meetTime - 0.05);
    good.tapCatch();
    expect(good.finish().batter).toBe('caught');

    const early = live(highBall, [null, null, null], { control: 'fielding' });
    until(early, early.meetTime - 0.7);
    early.tapCatch();
    expect(early.finish().batter).toBe('error');

    expect(live(highBall, [null, null, null], { control: 'fielding' }).finish().batter).toBe('error');
  });
  it('throws where it is told', () => {
    const p = live(grounder(-14, 95), [a, null, null], { control: 'fielding' });
    p.throwTo(1);
    const s = p.finish();
    expect(s.outs[0]).toMatchObject({ player: 'bat', base: 1 });
  });
  it('takes a choice before the ball arrives, lets it be changed, and throws at once', () => {
    const p = live(grounder(-14, 95), [a, null, null], { control: 'fielding' });
    p.throwTo(2);
    expect(p.ball.mode).toBe('hit');
    until(p, p.meetTime + 0.05);
    expect(p.chosen).toBe(2);
    p.throwTo(1);
    const { readyAt } = p.ball as { readyAt: number };
    until(p, readyAt + 0.05);
    expect(p.ball).toMatchObject({ mode: 'moving', to: 1 });
    expect(p.chosen).toBeNull();
  });
  it('is only settled once no throw could change anything, and stays settled', () => {
    for (const ball of [grounder(-14, 95), grounder(20, 80), highBall]) {
      const p = live(ball, [a, b, null], { control: 'fielding' });
      let settled = false;
      while (!p.over) {
        p.advance(1 / 60);
        if (p.over) break;
        if (settled) expect(p.undecided).toBe(false);
        settled = !p.undecided;
        if (p.t < p.meetTime) expect(p.undecided).toBe(true);
      }
    }
  });
  it('still ends if nobody throws', () => {
    expect(live(grounder(-14, 95), [a, b, c], { control: 'fielding' }).finish().batter).toBeTruthy();
  });
});

describe('a match', () => {
  it('carries the batting order over between innings', () => {
    const m = start(3).simulate();
    for (const half of [0, 1] as const) {
      const order = m.state.teams[half].batting;
      const names = m.state.log.filter((e) => e.half === half).map((e) => e.batter);
      // The planned change swaps one name for another in the same slot.
      names.forEach((id, i) => {
        const slot = order[i % order.length];
        expect(id === slot || (slot === 'milly' && id === 'emily')).toBe(true);
      });
    }
  });
  it('makes the planned substitution after two innings', () => {
    const m = start(3).simulate();
    expect(m.state.teams[0].batting).toContain('milly');
    expect(m.state.teams[0].bench).toContain('emily');
    expect(m.state.log.filter((e) => e.batter === 'milly').every((e) => e.inning > 2)).toBe(true);
  });
  it('keeps the slot and position when someone comes on', () => {
    const t = ourSquad('basemakers');
    const slot = t.batting.indexOf('emily');
    substitute(t, 'milly', 'emily');
    expect(t.batting[slot]).toBe('milly');
    expect(t.fielding.RC).toBe('milly');
    expect(() => substitute(t, 'milly', 'keith')).toThrow();
  });
  it('stops as soon as the team batting second is ahead in the last innings', () => {
    const m = start();
    Object.assign(m.state, { inning: 4, half: 1, bases: ['x', 'y', 'z'], line: [[0, 0, 0, 5], [0, 0, 0, 5]] });
    m.finishWalk();
    expect(m.state.phase).toBe('over');
    expect(m.winner).toBe(1);
  });
  it('does not bat again when already ahead', () => {
    const m = start();
    Object.assign(m.state, { inning: 4, half: 0, outs: 2, line: [[0, 0, 0, 0], [1, 0, 0]] });
    m.finishStrikeout();
    expect(m.state.phase).toBe('over');
  });
  it('allows a league draw but plays on in a knockout', () => {
    for (const [stage, phase] of [['league', 'over'], ['knockout', 'break']] as const) {
      const m = start(1, { stage });
      Object.assign(m.state, { inning: 4, half: 1, outs: 2, line: [[1, 0, 0, 0], [1, 0, 0, 0]] });
      m.finishStrikeout();
      expect(m.state.phase).toBe(phase);
    }
  });
  it('resumes from a save exactly as if it had never stopped', () => {
    const whole = start(11);
    const first = start(11);
    for (let i = 0; i < 9; i++) for (const m of [whole, first]) {
      if (m.state.phase === 'break') m.startNextHalf();
      m.simulateAtBat();
    }
    const resumed = new Match(JSON.parse(JSON.stringify(first.snapshot())));
    expect(resumed.simulate().snapshot()).toEqual(whole.simulate().snapshot());
  });
});

it('every alignment places all ten fielders', () => {
  for (const al of matchTuning.alignments) expect(Object.keys(al.positions).length).toBe(10);
});
