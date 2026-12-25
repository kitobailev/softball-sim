import { describe, expect, it } from 'vitest';
import { matchTuning } from '../src/sim/config';
import { Match } from '../src/sim/match';
import type { LivePlay } from '../src/sim/play';
import { opposition, ourSquad } from '../src/sim/team';
import { Follow, Glide } from '../src/ui/camera';
import { Motion } from '../src/ui/motion';
import { CLOSE, project, SCOREBOARD, stage } from '../src/ui/view';

/** Real balls in play, from real matches. */
function plays(count: number): LivePlay[] {
  const all: LivePlay[] = [];
  for (let seed = 1; all.length < count; seed++) {
    const match = Match.create(ourSquad('basemakers'), opposition(matchTuning.opponents[0]), seed, { user: 0, difficulty: 'league' });
    const start = match.startPlay.bind(match);
    match.startPlay = (ball) => {
      const spray = ((seed * 37 + all.length * 23) % 80) - 40;
      all.push(start({ ...ball, spray }, 'fielding'));
      return start(ball);
    };
    for (let i = 0; i < 25 && all.length < count && match.state.phase === 'atBat'; i++) match.simulateAtBat();
  }
  return all;
}
const inside = () => {
  expect(CLOSE.panX).toBeGreaterThanOrEqual(0);
  expect(CLOSE.panY).toBeGreaterThanOrEqual(0);
  expect(CLOSE.panX + stage.width / CLOSE.zoom).toBeLessThanOrEqual(stage.width + 0.01);
  expect(CLOSE.panY + stage.height / CLOSE.zoom).toBeLessThanOrEqual(stage.height + 0.01);
};

describe('the camera while the ball is in play', () => {
  it('never shows past the edge of the picture, never jumps, and keeps the ball on the screen', () => {
    let [seen, frames] = [0, 0];
    for (const play of plays(60)) {
      const motion = new Motion(play);
      const cam = new Follow(play, motion, false, true, true);
      let last: { x: number; y: number; vx: number; vy: number } | null = null;
      for (let t = 0; t < 12 && !play.over; t += 1 / 60) {
        play.advance(1 / 60);
        motion.advance(1 / 60);
        cam.advance(play, motion, play.canCatch(), 1 / 60);
        inside();
        const spot = project(0, 90, 0, CLOSE);
        if (last) {
          const [vx, vy]: number[] = [spot.x - last.x, spot.y - last.y];
          // No more than a few pixels a frame, and no sudden change of speed from one frame to the next.
          expect(Math.hypot(vx, vy)).toBeLessThan(6);
          expect(Math.hypot(vx - last.vx, vy - last.vy)).toBeLessThan(2.6);
          last = { x: spot.x, y: spot.y, vx, vy };
        } else last = { x: spot.x, y: spot.y, vx: 0, vy: 0 };
        const { ball } = play.between();
        const p = project(ball.x, ball.y, 0, CLOSE);
        frames++;
        if (p.x > 0 && p.x < stage.width && p.y > SCOREBOARD - 6 && p.y < stage.height) seen++;
      }
    }
    expect(seen / frames).toBeGreaterThan(0.98);
  });
  it('keeps still for anyone who has asked for less movement', () => {
    for (const play of plays(5)) {
      const motion = new Motion(play);
      const cam = new Follow(play, motion, true, false, true);
      const was = [CLOSE.panX, CLOSE.panY, CLOSE.zoom];
      for (let t = 0; t < 4; t += 1 / 30) {
        play.advance(1 / 30);
        motion.advance(1 / 30);
        cam.advance(play, motion, true, 1 / 30);
      }
      expect([CLOSE.panX, CLOSE.panY, CLOSE.zoom]).toEqual(was);
      for (const base of [[0, 0], [46, 46], [0, 92], [-46, 46]]) {
        const p = project(base[0], base[1], 0, CLOSE);
        expect(p.x > 0 && p.x < stage.width && p.y > SCOREBOARD && p.y < stage.height).toBe(true);
      }
    }
  });
  it('gets there smoothly at any frame rate, without going past', () => {
    for (const rate of [24, 60, 120]) {
      const glide = new Glide(0);
      let [last, most] = [0, 0];
      for (let t = 0; t < 2; t += 1 / rate) {
        const now = glide.toward(10, 1 / rate, 0.3);
        expect(now).toBeGreaterThanOrEqual(last);
        most = Math.max(most, now);
        last = now;
      }
      expect(most).toBeLessThanOrEqual(10);
      expect(last).toBeCloseTo(10, 2);
    }
  });
});
