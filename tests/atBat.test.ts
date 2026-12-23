import { describe, expect, it } from 'vitest';
import { AtBat } from '../src/sim/atBat';
import { rules, tuning } from '../src/sim/config';
import { bunt, hintFor, rate, swing, type Rating } from '../src/sim/contact';
import { applyCall } from '../src/sim/count';
import { isFair, isFairBall } from '../src/sim/ballPath';
import { isStrike, makePitch, pitchPosition } from '../src/sim/pitch';
import { createRng } from '../src/sim/rng';
import { average, simulate } from './helpers';

const at = (balls: number, strikes: number) => ({ balls, strikes });

describe('the count', () => {
  it('walks on the fourth ball', () => {
    expect(applyCall(at(2, 2), 'ball').result).toBe('continue');
    expect(applyCall(at(3, 2), 'ball').result).toBe('walk');
  });
  it.each(['calledStrike', 'swingingStrike', 'foul'] as const)('is out on the third strike: %s', (call) => {
    expect(applyCall(at(0, 0), call)).toEqual({ count: at(0, 1), result: 'continue' });
    expect(applyCall(at(0, 2), call).result).toBe('strikeout');
  });
  it('leaves the count alone when the ball is in play', () => {
    expect(applyCall(at(1, 1), 'inPlay')).toEqual({ count: at(1, 1), result: 'inPlay' });
  });
});

describe('the strike zone', () => {
  const z = tuning.strikeZone;
  const mid = (z.knee + z.shoulder) / 2;
  it('includes its edges and nothing beyond them', () => {
    expect(isStrike(z.halfWidth, z.knee, 9)).toBe(true);
    expect(isStrike(-z.halfWidth, z.shoulder, 9)).toBe(true);
    expect(isStrike(z.halfWidth + 0.01, mid, 9)).toBe(false);
    expect(isStrike(0, z.knee - 0.01, 9)).toBe(false);
    expect(isStrike(0, z.shoulder + 0.01, 9)).toBe(false);
  });
  it('needs a legal arc', () => {
    const { min, max } = rules.pitch.arcFeet;
    expect(isStrike(0, mid, min)).toBe(true);
    expect(isStrike(0, mid, max)).toBe(true);
    expect(isStrike(0, mid, min - 0.1)).toBe(false);
    expect(isStrike(0, mid, max + 0.1)).toBe(false);
  });
  it('is crossed where the pitch says it will be', () => {
    const p = makePitch(0.4, 2.2, 10);
    const end = pitchPosition(p, p.duration);
    expect(end.x).toBeCloseTo(0.4);
    expect(end.y).toBeCloseTo(0);
    expect(end.z).toBeCloseTo(2.2);
  });
});

describe('fair or foul', () => {
  it('counts the lines as fair', () => {
    expect(isFair(100, 100)).toBe(true);
    expect(isFair(-100, 100)).toBe(true);
    expect(isFair(101, 100)).toBe(false);
    expect(isFair(0, -1)).toBe(false);
  });
  it('judges a batted ball by its direction', () => {
    const ball = { speed: 80, launch: 20, height: 3 };
    expect(isFairBall({ ...ball, spray: 44 })).toBe(true);
    expect(isFairBall({ ...ball, spray: -46 })).toBe(false);
  });
});

describe('contact', () => {
  const p = makePitch(0, 3, 9);
  const sweet = p.duration - tuning.swing.delay;
  const aim = { x: 0, h: 3 };
  it('misses when far too early, far too late, or nowhere near', () => {
    expect(swing(p, sweet - 0.4, aim, average, createRng(1))).toBeNull();
    expect(swing(p, sweet + 0.4, aim, average, createRng(1))).toBeNull();
    expect(swing(p, sweet, { x: 0, h: 5.2 }, average, createRng(1))).toBeNull();
  });
  it('pulls early swings left and sends late ones right', () => {
    expect(swing(p, sweet - 0.12, aim, average, createRng(1))!.spray).toBeLessThan(-10);
    expect(swing(p, sweet + 0.12, aim, average, createRng(1))!.spray).toBeGreaterThan(10);
  });
  it('makes bunts much softer than swings', () => {
    expect(bunt(p, aim, average, createRng(1))!.speed).toBeLessThan(swing(p, sweet, aim, average, createRng(1))!.speed / 2);
  });
  it('makes a foul bunt with two strikes an out', () => {
    // Find a seed whose bunt goes foul, then replay it with two strikes.
    for (let seed = 0; seed < 500; seed++) {
      const ab = new AtBat(average, 5, createRng(seed), at(0, 2));
      const pitch = ab.nextPitch();
      const out = ab.respond({ type: 'bunt', aim: { x: pitch.x + 0.9, h: pitch.h } });
      if (out.call !== 'foul') continue;
      expect(out.result).toBe('strikeout');
      return;
    }
    throw new Error('No foul bunt found');
  });
  it('replays exactly from the same seed', () => {
    const play = () => {
      const ab = new AtBat(average, 5, createRng(42));
      const pitch = ab.nextPitch();
      const { path: _path, ...rest } = ab.respond({ type: 'swing', tapTime: pitch.duration - 0.05, aim: { x: pitch.x, h: pitch.h } });
      return { pitch, rest };
    };
    expect(play()).toEqual(play());
  });
});

describe('skills make a visible difference', () => {
  it('Power hits it further', () => {
    expect(simulate({ power: 8 }, 5).carry).toBeGreaterThan(simulate({ power: 4 }, 5).carry * 1.2);
  });
  it('Contact means fewer misses and more hits', () => {
    const [low, high] = [simulate({ contact: 4 }, 5), simulate({ contact: 8 }, 5)];
    expect(high.missRate).toBeLessThan(low.missRate - 0.1);
    expect(high.hits).toBeGreaterThan(low.hits + 0.04);
  });
  it('Discipline means chasing fewer bad pitches and reaching base more', () => {
    const [low, high] = [simulate({ discipline: 4 }, 5, 20000), simulate({ discipline: 8 }, 5, 20000)];
    expect(high.chaseRate).toBeLessThan(low.chaseRate - 0.2);
    expect(high.onBase).toBeGreaterThan(low.onBase + 0.01);
  });
  it('swinging beats never swinging, even against a wild pitcher', () => {
    let walks = 0;
    for (let i = 0; i < 2000; i++) {
      const ab = new AtBat(average, 3, createRng(i));
      while (!ab.result) {
        ab.nextPitch();
        ab.respond({ type: 'leave' });
      }
      if (ab.result === 'walk') walks++;
    }
    expect(walks / 2000).toBeLessThan(simulate({}, 3).onBase - 0.2);
  });
  it('Pitching keeps batters off base', () => {
    expect(simulate({}, 9).onBase).toBeLessThan(simulate({}, 3).onBase - 0.05);
  });
  it('bunting is useful but not better than hitting', () => {
    expect(simulate({}, 5, 4000, true).onBase).toBeLessThan(simulate({}, 5).onBase - 0.05);
    expect(simulate({}, 5, 4000, true).onBase).toBeGreaterThan(0.3);
  });
  it('Speed beats out more bunts', () => {
    expect(simulate({ speed: 8 }, 5, 4000, true).hits).toBeGreaterThan(simulate({ speed: 4 }, 5, 4000, true).hits + 0.05);
  });
});

describe('swing ratings', () => {
  const p = makePitch(0, 3, 9);
  const sweet = p.duration - tuning.swing.delay;
  const skilled = (contact: number) => ({ ...average, contact });
  const hit = (contact: number, off: { t?: number; x?: number; h?: number }) => swing(p, sweet + (off.t ?? 0), { x: -(off.x ?? 0), h: 3 - (off.h ?? 0) }, skilled(contact), createRng(1))!;

  it('go up exactly at each limit', () => {
    const { limits } = tuning.ratings;
    expect(limits.map((l) => l.id)).toEqual(['perfect', 'excellent', 'good', 'ok']);
    limits.forEach(({ id, from }, i) => {
      expect(rate(from)).toBe(id);
      if (i < limits.length - 1) expect(rate(from - 0.001)).toBe(limits[i + 1].id);
    });
  });
  it.each([1, 5, 10])('are perfect for a perfect swing, whatever the skill: %i', (contact) => {
    const ball = hit(contact, {});
    expect(rate(ball.quality!)).toBe('perfect');
    expect(hintFor(ball)).toBeNull();
  });
  it('do not depend on luck, and always agree with how hard it was hit', () => {
    const rng = createRng(9);
    const balls = Array.from({ length: 400 }, () => swing(p, sweet + rng.gauss(0.05), { x: rng.gauss(0.4), h: 3 + rng.gauss(0.4) }, average, rng)).filter((b) => b !== null);
    const order: Rating[] = ['ok', 'good', 'excellent', 'perfect'];
    balls.sort((a, b) => a.speed - b.speed);
    for (const [i, b] of balls.entries()) if (i) expect(order.indexOf(rate(b.quality!))).toBeGreaterThanOrEqual(order.indexOf(rate(balls[i - 1].quality!)));
    expect(new Set(balls.map((b) => rate(b.quality!))).size).toBe(4);
  });
  it('point at the bigger mistake', () => {
    expect(hintFor(hit(5, { t: -0.13 }))).toBe('early');
    expect(hintFor(hit(5, { t: 0.13 }))).toBe('late');
    expect(hintFor(hit(5, { h: 0.9 }))).toBe('higher');
    expect(hintFor(hit(5, { h: -0.9 }))).toBe('lower');
    expect(hintFor(hit(5, { x: 0.9 }))).toBe('right');
    expect(hintFor(hit(5, { x: -0.9 }))).toBe('left');
    const wide = makePitch(1.25, 3, 9);
    expect(hintFor(swing(wide, wide.duration - tuning.swing.delay, { x: 1.25, h: 3 }, average, createRng(1))!)).toBe('reached');
  });
});

describe('difficulty', () => {
  it('changes how hard your own hits come off the bat, and nothing else', () => {
    const hit = (exitSpeed?: number, byHand = true) => {
      const atBat = new AtBat(average, 5, createRng(5), undefined, 1, { who: '', exitSpeed });
      const p = atBat.nextPitch();
      return atBat.respond({ type: 'swing', tapTime: p.duration - 0.05, aim: { x: p.x, h: p.h }, byHand }).ball!;
    };
    const [full, less] = [hit(), hit(0.9)];
    expect(less).toEqual({ ...full, speed: full.speed * 0.9 });
    expect(hit(0.9, false)).toEqual(full);
  });
});
