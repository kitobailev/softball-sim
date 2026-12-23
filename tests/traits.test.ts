import { describe, expect, it } from 'vitest';
import squad from '../data/basemakers.json';
import vibes from '../data/vibes.json';
import { AtBat } from '../src/sim/atBat';
import { answer } from '../src/sim/computer';
import { alignment, POSITIONS, type Player, type Position } from '../src/sim/config';
import type { BattedBall } from '../src/sim/contact';
import { Match, type LogEntry } from '../src/sim/match';
import { makePitch } from '../src/sim/pitch';
import { LivePlay, type PlaySetup } from '../src/sim/play';
import { createRng, type Rng } from '../src/sim/rng';
import { opposition, ourSquad } from '../src/sim/team';
import { has, traitOf, VIBES } from '../src/sim/traits';
import { vibesAtEnd, vibesNextWeek } from '../src/sim/vibes';
import { average, nine, player } from './helpers';

const always = (n: number): Rng => ({ ...createRng(1), next: () => n, gauss: () => 0, range: (a, b) => (a + b) / 2 });
const steady = always(0.5);
const grounder = (spray: number, speed = 80): BattedBall => ({ speed, launch: -6, spray, height: 2.5 });
const highBall: BattedBall = { speed: 79, launch: 48, spray: -12.5, height: 3 };
const someone = player('someone');
const as = (id: string, change = {}) => player(id, change);
const field = (at: Partial<Record<Position, Player>> = {}) => ({ ...nine({ catching: 10, throwing: 10 }), ...at });
const live = (ball: BattedBall, extra: Partial<PlaySetup> = {}) => new LivePlay({ ball, batter: someone, on: [null, null, null], outs: 0, fielders: field(), rng: steady, ...extra });
const chaser = (ball: BattedBall) => live(ball).chaser;
const start = (seed = 1, options = {}) => Match.create(ourSquad('basemakers'), opposition('dt-underdogs'), seed, { user: 0, ...options });
const log = (m: Match, batter: string, result: LogEntry['result'], extra: Partial<LogEntry> = {}) =>
  m.state.log.push({ inning: m.state.inning, half: m.state.half, batter, pitcher: 'x', result, runs: [], outs: [], ...extra });
const bringUp = (m: Match, id: string) => {
  const t = m.state.teams[0];
  if (!t.batting.includes(id)) t.batting[0] = id;
  m.state.next[0] = t.batting.indexOf(id);
  m.state.alterEgo = null;
  return m;
};

describe('batting', () => {
  it('Keith swings harder after leaving the first pitch, and the computer knows it', () => {
    const ab = new AtBat(average, 5, steady, undefined, 1, { who: 'keith' });
    expect(answer(ab, ab.nextPitch())).toEqual({ type: 'leave' });
    ab.respond({ type: 'leave' });
    expect(ab.batter.power).toBe(average.power + 2);
    expect(ab.fired.list).toEqual(['keith']);
    // Picked up again after a save
    expect(new AtBat(average, 5, steady, ab.count, 1, { who: 'keith', fired: ab.fired.list }).batter.power).toBe(average.power + 2);
    const swinger = new AtBat(average, 5, steady, undefined, 1, { who: 'keith' });
    swinger.nextPitch();
    swinger.respond({ type: 'swing', tapTime: 0, aim: { x: 0, h: 3 } });
    expect(swinger.batter.power).toBe(average.power);
  });
  it('Tom hits a clean one further, but not a scuffed one', () => {
    const hit = (who: string, late: number) => {
      const ab = new AtBat(average, 5, steady, undefined, 1, { who });
      const p = ab.nextPitch();
      return { path: ab.respond({ type: 'swing', tapTime: p.duration - 0.05 + late, aim: { x: p.x, h: p.h } }).path!, fired: ab.fired.list };
    };
    expect(hit('tom', 0).path.carry / hit('someone', 0).path.carry).toBeCloseTo(1.15, 1);
    expect(hit('tom', 0).fired).toEqual(['tom']);
    expect(hit('tom', 0.12).path.carry).toBe(hit('someone', 0.12).path.carry);
  });
  it('Esen is told about bad pitches sooner', () => {
    const bad = makePitch(2.5, 3, 9);
    const at = (who: string) => new AtBat(average, 5, steady, undefined, 1, { who }).flagTime(bad);
    expect(at('esen')).toBeLessThan(at('someone'));
  });
  it('Paul sees where every pitch is going', () => {
    const ab = new AtBat(average, 10, steady, undefined, 1, { who: 'paul' });
    expect(ab.foresees).toBe(true);
    expect(ab.nextPitch().readAt).toBe(0);
  });
  it('Dan gets one slow pitch a match, with two strikes', () => {
    const at = (strikes: number, used: string[] = []) => {
      const ab = new AtBat(average, 5, steady, { balls: 0, strikes }, 1, { who: 'dan', used });
      ab.nextPitch();
      return ab.slow;
    };
    expect([at(0), at(1), at(2), at(2, ['dan'])]).toEqual([false, false, true, false]);
  });
  it.each([
    ['gavin', (m: Match): unknown => (m.state.bases = ['x', null, null]), 'power', 1],
    ['rhys', (m: Match): unknown => (m.state.outs = 2), 'power', 2],
  ] as const)('%s gets a boost at the right time', (id, set, skill, by) => {
    const m = bringUp(start(), id);
    const usual = m.batter.skills[skill];
    expect(m.startAtBat().batter[skill]).toBe(usual);
    set(m);
    const ab = m.startAtBat();
    expect(ab.batter[skill]).toBe(Math.min(10, usual + by));
    expect(ab.fired.list).toContain(id);
  });
  it.each([['grace', 'contact'], ['mike', 'power']] as const)('a hit by %s helps the next batter', (id, skill) => {
    const m = bringUp(start(), 'sara');
    const usual = m.batter.skills[skill];
    log(m, id, 'strikeout');
    expect(m.startAtBat().batter[skill]).toBe(usual);
    log(m, id, 'single');
    expect(m.startAtBat().batter[skill]).toBe(usual + 1);
    m.state.inning++;
    expect(m.startAtBat().batter[skill]).toBe(usual);
  });
  it('Joe pushes the infield back', () => {
    const m = bringUp(start(), 'joe');
    const deep = (pos: Position) => Math.hypot(...(m.positions[pos] as [number, number])) - Math.hypot(...(alignment()[pos] as [number, number]));
    expect(deep('SS')).toBeCloseTo(9);
    expect(deep('LF')).toBe(0);
  });
  it('Zoe J is better at everything for one innings', () => {
    const m = bringUp(start(), 'zoe-j');
    const usual = m.batter.skills.contact;
    m.state.alterEgo = 1;
    expect(m.startAtBat().batter.contact).toBe(usual + 1);
    m.state.inning = 2;
    expect(m.startAtBat().batter.contact).toBe(usual);
  });
});

describe('form', () => {
  it('follows the last two times at bat, except for Milly, until a team talk', () => {
    for (const [id, by] of [['sara', -1], ['milly', 0]] as const) {
      const m = bringUp(start(), id);
      const usual = m.batter.skills.contact;
      log(m, id, 'strikeout');
      expect(m.form(id)).toBe(0);
      log(m, id, 'caught');
      expect(m.form(id)).toBe(-1);
      const ab = m.startAtBat();
      expect(ab.batter.contact).toBe(usual + by);
      expect(ab.fired.list.includes('milly')).toBe(id === 'milly');
      m.state.asides.push({ who: 'will', at: m.state.log.length });
      expect(m.form(id)).toBe(0);
    }
  });
  it('Will gives one team talk, when behind', () => {
    const m = bringUp(start(), 'will');
    Object.assign(m.state, { half: 1, phase: 'break', line: [[0], [5]] });
    m.startNextHalf();
    expect(m.newAsides).toContain('will');
    expect(m.state.vibes).toBe(vibes.start + 15);
    Object.assign(m.state, { half: 1, phase: 'break' });
    m.startNextHalf();
    expect(m.state.vibes).toBe(vibes.start + 15);
  });
});

describe('fielding', () => {
  const second = chaser(grounder(-14));
  it('Emily throws faster, and gets the credit for an out', () => {
    const p = live(grounder(-14, 95), { fielders: field({ [chaser(grounder(-14, 95))]: as('emily', { throwing: 10, catching: 10 }) }) });
    const s = p.finish();
    expect(s.outs.length).toBe(1);
    expect(s.traits).toEqual(['emily']);
  });
  it('Zoe C never lets a ground ball bounce away, but can drop a catch', () => {
    const at = (id: string, ball: BattedBall): ReturnType<LivePlay['finish']> => live(ball, { rng: always(0.999), fielders: field({ [chaser(ball)]: as(id) }) }).finish();
    expect(at('someone', grounder(-14)).batter).toBe('error');
    expect(at('zoe-c', grounder(-14))).toMatchObject({ traits: ['zoe-c'] });
    expect(at('zoe-c', grounder(-14)).batter).not.toBe('error');
    expect(at('zoe-c', highBall).batter).toBe('error');
  });
  it('Maddy picks up and throws in one move', () => {
    const at = (id: string) => {
      const p = live(grounder(-14), { fielders: field({ [second]: as(id, { catching: 10 }) }) });
      while (p.ball.mode === 'hit') p.advance(1 / 30);
      return p.ball.mode === 'held' ? p.ball.readyAt - p.t : NaN;
    };
    expect(at('maddy')).toBeLessThan(at('someone') / 2);
  });
  it.each([['pat', [null, null, null]], ['tori', [someone, null, null]]] as const)('%s has a wider catch at the right time', (id, on) => {
    // The longest run anyone has to make for a high ball
    const run = (ball: BattedBall) => {
      const p = live(ball);
      const at = p.path.at(p.meetTime);
      return p.catchable ? Math.hypot(at.x - p.homes[p.chaser][0], at.y - p.homes[p.chaser][1]) : 0;
    };
    const far = Array.from({ length: 80 }, (_, i): BattedBall => ({ speed: 79, launch: 48, spray: i - 40, height: 3 })).sort((a, b) => run(b) - run(a))[0];
    expect(run(far)).toBeGreaterThan(13);
    const at = (who: string, runners: PlaySetup['on'], ball = far) => live(ball, { on: [...runners], control: 'fielding', fielders: field({ [chaser(ball)]: as(who) }) }).catchWindow();
    expect(at(id, [...on])).toBeGreaterThan(at('someone', [...on]) * 1.1);
    if (id === 'tori') expect(at(id, [null, null, null])).toBeCloseTo(at('someone', [null, null, null]));
  });
  it('Dan and a full meter both slow a high ball down, and it is always caught', () => {
    const at = (extra: Partial<PlaySetup>, id = 'someone') => live(highBall, { rng: always(0.999), fielders: field({ [chaser(highBall)]: as(id) }), ...extra });
    expect(at({}).slow).toBe(false);
    expect(at({ slowCatch: true }).finish()).toMatchObject({ batter: 'caught', traits: [VIBES] });
    expect(at({ slowCatch: true }, 'dan').finish()).toMatchObject({ batter: 'caught', traits: ['dan'] });
    expect(at({ used: ['dan'] }, 'dan').slow).toBe(false);
    expect(at({ slowCatch: true, control: 'fielding' }).catchWindow()).toBeGreaterThan(at({ control: 'fielding' }).catchWindow() * 1.9);
  });
});

describe('running', () => {
  it('Kat sends runners home in a hurry', () => {
    const time = (id: string) => {
      const p = live({ speed: 95, launch: 18, spray: 20, height: 3 }, { batter: as(id), on: [null, null, as('runner')] });
      while (!p.runners[1].home) p.advance(1 / 30);
      return [p.t, p.fired.list] as const;
    };
    expect(time('kat')[0]).toBeLessThan(time('someone')[0]);
    expect(time('kat')[1]).toEqual(['kat']);
  });
  it('Sara often stands her ground at third', () => {
    const outs = (id: string) => {
      let n = 0;
      for (let i = 0; i < 200; i++) {
        const p = live(grounder(-35, 70), { on: [as('first'), as(id, { speed: 1 }), null], control: 'fielding', rng: createRng(i * 99) });
        p.throwTo(3);
        if (p.finish().outs.some((o) => o.player === id)) n++;
      }
      return n;
    };
    const [sara, anyone] = [outs('sara'), outs('runner')];
    expect(anyone).toBeGreaterThan(100);
    expect(sara).toBeLessThan(anyone * 0.7);
  });
  it('Will Jr catches the fielders out once', () => {
    const met = (used: string[]) => live(grounder(-14), { batter: as('will-jr'), used }).meetTime;
    expect(met([])).toBeGreaterThan(met(['will-jr']));
  });
  it('Pete puts numbers on it', () => {
    const p = live(grounder(-14), { on: [someone, null, null], control: 'running', voice: 'pete' });
    expect(p.advice(p.runners[0])).toEqual(expect.any(Number));
    expect(p.fired.list).toEqual(['pete']);
    expect(live(grounder(-14)).advice(live(grounder(-14)).runners[0])).toBeNull();
  });
});

describe('Vibes', () => {
  const after = (e: Partial<LogEntry> & { batter?: string }, half: 0 | 1 = 0, from = 50) => {
    const m = start();
    Object.assign(m.state, { half, vibes: from });
    if (half) m.state.line[1] = [0];
    if (e.batter) bringUp(m, e.batter);
    m.finishPlay({ batter: 'single', outs: [], runs: [], bases: [null, null, null], fielder: 'x', carry: 0, traits: [], ...(e as object), ...(e.result && { batter: e.result }) } as never);
    return m.state.vibes;
  };
  it('move with what happens', () => {
    expect(after({ result: 'homeRun', batter: 'sara' })).toBe(56);
    expect(after({ result: 'homeRun', batter: 'aarnav' })).toBe(62);
    expect(after({ result: 'caught' }, 1)).toBe(53);
    expect(after({ result: 'caught', fielder: 'mitch' }, 1)).toBe(56);
    expect(after({ result: 'error' }, 1)).toBe(54);
    const m = start();
    m.finishStrikeout();
    expect(m.state.vibes).toBe(48);
  });
  it('stay full until spent on a catch', () => {
    const m = start();
    m.state.vibes = 100;
    m.finishStrikeout();
    expect(m.state.vibes).toBe(100);
    expect(after({ result: 'caught', traits: [VIBES] }, 1, 100)).toBe(vibes.start + 3);
  });
  it('carry over to the next match, and part of it wears off', () => {
    const m = start(4).simulate();
    const [won, plus] = [m.winner === m.ours, m.winner === null ? 0 : m.winner === m.ours ? 10 : -6];
    m.state.vibes = 60;
    expect(vibesAtEnd(m), `${won}`).toBe(60 + plus + 4);
    m.state.teams[0].batting[3] = 'finn';
    expect(vibesAtEnd(m)).toBe(60 + plus + 6);
    expect(vibesNextWeek(80)).toBe(65);
    expect(vibesNextWeek(20)).toBe(35);
  });
  it('mean nothing to a match without us', () => {
    const m = Match.create(opposition('dt-underdogs'), opposition('the-crabs'), 5).simulate();
    expect(m.state.vibes).toBe(vibes.start);
    expect(m.state.log.some((e) => e.traits)).toBe(false);
  });
});

it('every trait in the squad does something in a match, or waits for the pub', () => {
  const later = ['jamie', 'andy', 'rachel', 'finn', 'aarnav', 'mitch'];
  const seen = new Set<string>();
  const people = squad.players.filter((p) => p.agreedToAppear).map((p) => p.id);
  for (let seed = 0; seed < 240; seed++) {
    const us = ourSquad('basemakers');
    const ids = Array.from({ length: 10 }, (_, i) => people[(seed * 7 + i) % people.length]);
    us.batting = ids;
    us.bench = people.filter((id) => !ids.includes(id));
    us.planned = [];
    POSITIONS.forEach((pos, i) => (us.fielding[pos] = ids[(i + seed) % 10]));
    const m = Match.create(us, opposition('dt-underdogs'), seed, { user: 0 }).simulate();
    for (const e of m.state.log) for (const id of e.traits ?? []) seen.add(id);
    for (const a of m.state.asides) seen.add(a.who);
  }
  expect(people.filter((id) => !later.includes(id) && !seen.has(id))).toEqual([]);
  for (const id of ['finn', 'aarnav', 'mitch']) expect(has(id, 'vibesMultiplier')).toBeGreaterThan(1);
  expect(traitOf('dt-underdogs-1')).toBeUndefined();
});
