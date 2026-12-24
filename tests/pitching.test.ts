import { describe, expect, it } from 'vitest';
import { AtBat } from '../src/sim/atBat';
import { chooseAction } from '../src/sim/computer';
import { matchTuning, rules, tuning } from '../src/sim/config';
import { aimPitch, goldBand, isGold, makePitch, pitchPosition, throwPitch, whyBall } from '../src/sim/pitch';
import { createRng } from '../src/sim/rng';
import { average } from './helpers';

const { halfWidth } = tuning.strikeZone;
const { limit } = tuning.pitch.meter.aim;
const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** Every part of the gold, from one lip to the other, forgiveness and all. */
const golds = (pitching: number) => {
  const { forgive } = tuning.pitch.meter;
  const [from, to] = goldBand(pitching).map((ft, i) => ft + (i ? forgive : -forgive));
  return Array.from({ length: 21 }, (_, i) => Math.min(to, from + ((to - from) * i) / 20));
};

describe('pitching by hand', () => {
  it.each(LEVELS)('gold over the plate is always a strike, at pitching %i', (pitching) => {
    const rng = createRng(pitching);
    let balls = 0;
    for (const apex of golds(pitching)) {
      expect(isGold(apex, pitching)).toBe(true);
      for (let i = 0; i < 1000; i++) if (!aimPitch(pitching, rng, { apex, x: -halfWidth + (2 * halfWidth * (i % 101)) / 100 }).strike) balls++;
    }
    expect(balls).toBe(0);
  });
  it.each(LEVELS)('gold off the plate is always a ball on that side, for being wide, at pitching %i', (pitching) => {
    const rng = createRng(pitching);
    for (const apex of golds(pitching)) for (let i = 1; i <= 200; i++) for (const side of [-1, 1]) {
      const pitch = aimPitch(pitching, rng, { apex, x: side * (halfWidth + ((limit - halfWidth) * i) / 200) });
      expect([pitch.strike, whyBall(pitch), Math.sign(pitch.x)]).toEqual([false, 'wide', side]);
    }
  });
  it('outside the gold but legal can go either way, and an illegal arc never counts', () => {
    const rng = createRng(3);
    const strikes = (apex: number) => Array.from({ length: 4000 }, () => aimPitch(5, rng, { apex, x: 0 })).filter((p) => p.strike).length / 4000;
    const { min, max } = rules.pitch.arcFeet;
    for (const apex of [min + 0.1, 8, max - 0.1]) {
      expect(strikes(apex)).toBeGreaterThan(0.35);
      expect(strikes(apex)).toBeLessThan(0.85);
    }
    expect([strikes(min - 0.1), strikes(max + 0.1)]).toEqual([0, 0]);
  });
  it('better pitchers have more gold and land nearer the aim', () => {
    const off = (pitching: number) => {
      const rng = createRng(1);
      return Array.from({ length: 4000 }, () => Math.abs(aimPitch(pitching, rng, { apex: 10.5, x: 0.4 }).x - 0.4)).reduce((a, b) => a + b) / 4000;
    };
    const wide = (pitching: number) => goldBand(pitching)[1] - goldBand(pitching)[0];
    for (const [low, high] of [[1, 4], [4, 7], [7, 10]]) {
      expect(wide(high)).toBeGreaterThan(wide(low));
      expect(off(high)).toBeLessThan(off(low));
    }
  });
  it('travels to where it was aimed', () => {
    const pitch = aimPitch(10, createRng(1), { apex: 10.5, x: 0.7 });
    expect(pitchPosition(pitch, pitch.duration).x).toBeCloseTo(pitch.x);
    expect(pitch.x).toBeGreaterThan(0.4);
  });
  it('says why a ball was a ball', () => {
    const { min, max } = rules.pitch.arcFeet;
    const why = (x: number, h: number, apex: number) => whyBall(makePitch(x, h, apex));
    expect([why(0, 3, 9), why(1.2, 3, 9), why(-1.2, 3, 9), why(0, 5, 9), why(0, 1, 9), why(0, 3, max + 0.1), why(0, 3, min - 0.1)]).toEqual([null, 'wide', 'wide', 'high', 'low', 'over', 'under']);
    // Whichever it missed by more
    expect([why(1, 5.4, 9), why(1.6, 4.7, 9)]).toEqual(['high', 'wide']);
  });
});

describe('batters against aimed pitches', () => {
  /** Shares over many pitches to one spot: swung at, and hit when swung at. */
  const facing = (x: number, known: number, discipline = 5) => {
    const rng = createRng(11);
    const skills = { ...average, discipline };
    let swings = 0, hits = 0;
    for (let i = 0; i < 6000; i++) {
      const ab = new AtBat(skills, 5, rng);
      const pitch = ab.nextPitch({ apex: 10.5, x });
      pitch.known = known;
      const action = chooseAction(pitch, skills, rng);
      const { ball } = ab.respond(action);
      if (action.type !== 'leave') swings++;
      if (ball) hits++;
    }
    return { swung: swings / 6000, hit: hits / swings };
  };
  it('find the edge harder to hit than the middle, until they are used to it', () => {
    expect(facing(0.75, 0).hit).toBeLessThan(facing(0, 0).hit - 0.05);
    expect(facing(0.75, 1).hit).toBeGreaterThan(facing(0.75, 0).hit + 0.04);
  });
  it('can be tempted just off the plate, less so if disciplined, far off it, or seeing it again', () => {
    const near = facing(1.1, 0);
    expect(near.swung).toBeGreaterThan(0.25);
    expect(facing(1.1, 0, 2).swung).toBeGreaterThan(near.swung + 0.15);
    expect(facing(1.1, 0, 8).swung).toBeLessThan(near.swung - 0.15);
    expect(facing(1.4, 0).swung).toBeLessThan(near.swung - 0.05);
    expect(facing(1.1, 1).swung).toBeLessThan(near.swung - 0.2);
  });
  it('remember the last few spots, and forget old ones', () => {
    const { pitches } = matchTuning.computerBatter.memory;
    const aimedAt: number[] = [];
    const known = (x: number) => new AtBat(average, 5, createRng(1), undefined, 1, { who: '', aimedAt }).nextPitch({ apex: 10.5, x }).known!;
    expect(known(0.7)).toBe(0);
    for (let i = 1; i < pitches; i++) expect(known(0.7)).toBeCloseTo(i / pitches);
    expect(known(-0.7)).toBe(0);
    for (let i = 0; i < pitches; i++) known(-0.7);
    expect(known(0.7)).toBe(0);
    expect(aimedAt).toHaveLength(pitches);
  });
});

it('a pitch nobody aimed is exactly as it always was', () => {
  const pitch = (seed: number, pitching: number) => throwPitch(pitching, createRng(seed));
  expect([pitch(1, 1), pitch(2, 5), pitch(3, 10)].map((p) => [p.x, p.h, p.apex, p.startX, p.known])).toMatchInlineSnapshot(`
    [
      [
        0.5236956365023562,
        1.9766415600569052,
        5.6,
        -0.011211682576686144,
        undefined,
      ],
      [
        -0.8941301542415242,
        3.509990638056629,
        10.205770893882791,
        -0.2984546485822648,
        undefined,
      ],
      [
        -0.33208463862411436,
        2.267751182349886,
        8.16058910134368,
        -0.41640711831860244,
        undefined,
      ],
    ]
  `);
});
