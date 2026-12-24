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
  it('sends the runner in front too, so two never share a base', () => {
    const p = live({ speed: 95, launch: 18, spray: 20, height: 3 }, [a, null, null], { control: 'running' });
    while (p.t < 1.8) p.advance(1 / 30);
    const [bat, first] = p.runners;
    Object.assign(bat, { target: 1 });
    Object.assign(first, { target: 2, stoppedAt: null });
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

describe("the league's rules on running", () => {
  const step = (p: LivePlay, until: () => boolean) => {
    while (!p.over && !until()) p.advance(1 / 30);
  };
  const quick = (id: string) => player(id, { speed: 10 });
  const gap: BattedBall = { speed: 95, launch: 18, spray: 20, height: 3 };

  it('3.7.1: a catch sends everyone back safely, and nobody moves up or scores', () => {
    const p = live(highBall, [quick('a'), quick('b'), quick('c')], { control: 'running' });
    for (const r of p.runners.slice(1)) p.send(r);
    step(p, () => p.caught);
    expect(p.runners.slice(1).every((r) => r.at > r.start)).toBe(true);
    expect([p.undecided, p.headedFor.size, [1, 2, 3, 4].some((b) => p.worthThrowing(b))]).toEqual([false, 0, false]);
    expect(p.finish()).toMatchObject({ batter: 'caught', runs: [], bases: ['a', 'b', 'c'], outs: [{ player: 'bat', base: 0, how: 'caught' }] });
  });
  it('3.7.1: a runner who is already home goes back to third', () => {
    const lofted: BattedBall = { ...highBall, launch: 60, speed: 88 };
    const p = live(lofted, [null, null, player('c', { speed: 10 })]);
    expect(p.catchable).toBe(true);
    step(p, () => p.caught);
    expect(p.runners[1].at).toBeGreaterThan(3.9);
    expect(p.finish()).toMatchObject({ runs: [], bases: [null, null, 'c'] });
  });
  it('people go back at a run after a catch, without jumping, though the result is already known', () => {
    const p = live(highBall, [quick('a'), null, null]);
    step(p, () => p.over);
    expect(p.goingBack).toBe(true);
    const known = p.summary();
    let was = p.between().runners[1];
    for (let i = 0; p.goingBack && i < 600; i++) {
      p.advance(1 / 60);
      const now = p.between().runners[1];
      expect(Math.hypot(now.x - was.x, now.y - was.y)).toBeLessThan(1);
      was = now;
    }
    expect(p.runners[1].at).toBe(1);
    expect(p.summary()).toEqual(known);
  });
  it('3.7.1: a foul can be caught, and is only a strike if it is dropped', () => {
    const foul: BattedBall = { speed: 50, launch: 56, spray: 48, height: 3 };
    const held = live(foul, [a, null, c], { foul: true });
    expect(held.catchable).toBe(true);
    expect(held.finish()).toMatchObject({ batter: 'caught', foul: true, bases: ['a', null, 'c'], runs: [] });
    const dropped = live(foul, [a, null, c], { foul: true, rng: { ...steady, next: () => 0.999 } });
    dropped.finish();
    expect([dropped.caught, dropped.outs]).toEqual([false, []]);
    expect(dropped.runners.map((r) => r.at)).toEqual([0, 1, 3]);
  });
  it('3.6.7: forced runners go as soon as the ball is hit, however high it is', () => {
    const p = live(highBall, [a, b, null]);
    expect(p.runners.map((r) => r.target)).toEqual([1, 2, 3]);
    expect(live(highBall, [null, b, null]).runners[1].target).toBe(2);
  });
  it('3.6.8: anyone else must set off before the batter is done running to first', () => {
    const p = live(gap, [null, player('b', { speed: 1 }), null], { control: 'running', fielders: nine({ speed: 10, throwing: 10 }) });
    const [bat, second] = p.runners;
    expect(p.nextBase(second)).toBe(3);
    // Nobody goes unless they are sent
    second.target = 2;
    step(p, () => bat.touched >= 1);
    if (second.target === 2) {
      expect(p.staying(second)).toBe('late');
      p.send(second);
    }
    const never = live(grounder(-14, 95), [null, b, null], { control: 'fielding' });
    never.throwTo(1);
    step(never, () => never.outs.length > 0);
    expect(never.outs[0]).toMatchObject({ player: 'bat', base: 1 });
    if (never.runners[1].target === 2) expect(never.staying(never.runners[1])).toBe('late');
  });
  it('3.6.5: nobody sets off again after stopping', () => {
    const p = live(grounder(20, 90), [null, null, null], { control: 'running' });
    const [bat] = p.runners;
    step(p, () => bat.stoppedAt !== null);
    expect([bat.at, p.nextBase(bat)]).toEqual([1, 2]);
    step(p, () => p.t - bat.stoppedAt! > matchTuning.running.pause);
    expect([p.over, p.staying(bat), p.nextBase(bat)]).toEqual([false, 'stopped', null]);
    p.send(bat);
    expect(bat.target).toBe(1);
  });
  it('3.6.10: nobody turns back, and whoever is beaten to a base is out, forced or not', () => {
    const slow = player('b', { speed: 1 });
    const p = live(grounder(-35, 70), [null, slow, null], { control: 'fielding' });
    p.runners[1].target = 3;
    p.throwTo(3);
    let was = 2;
    step(p, () => {
      expect(p.runners[1].at).toBeGreaterThanOrEqual(was);
      was = p.runners[1].at;
      return p.outs.length > 0;
    });
    expect(p.outs).toEqual([{ player: 'b', base: 3, how: 'runOut' }]);
  });
  it('3.6.10: a runner is never sent to a base that will still be taken', () => {
    const p = live(gap, [null, player('b', { speed: 1 }), null], { control: 'running' });
    const [bat, second] = p.runners;
    Object.assign(second, { target: 2, stoppedAt: null });
    bat.touched = bat.at = bat.target = 1;
    expect([p.staying(second), p.staying(bat), p.nextBase(bat)]).toEqual(['late', 'blocked', null]);
  });
  it('are kept by everyone, in every play of many matches', () => {
    for (let seed = 0; seed < 25; seed++) {
      const m = start(seed);
      const real = m.startPlay.bind(m);
      m.startPlay = (...args) => {
        const p = real(...args);
        const finish = p.finish.bind(p);
        p.finish = () => {
          const furthest = p.runners.map((r) => r.at);
          const stopped = p.runners.map(() => -1);
          while (!p.over) {
            p.advance(1 / 30);
            if (p.caught) break;
            p.runners.forEach((r, i) => {
              if (r.at < furthest[i]) throw new Error('Turned back');
              if (stopped[i] >= 0 && r.at > stopped[i]) throw new Error('Set off again');
              furthest[i] = r.at;
              if (r.stoppedAt !== null && p.t - r.stoppedAt > 0.3 && r.at === r.target) stopped[i] = r.at;
            });
          }
          const s = finish();
          if (p.caught && (s.runs.length || s.outs.length !== 1)) throw new Error('Play went on after a catch');
          return s;
        };
        return p;
      };
      expect(m.simulate().state.phase).toBe('over');
      expect(m.state.log.some((e) => e.result === 'caught' && (e.runs.length || e.outs.length > 1))).toBe(false);
    }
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
