import { expect, it } from 'vitest';
import { matchTuning, POSITIONS } from '../src/sim/config';
import { Match } from '../src/sim/match';
import { opposition, ourSquad } from '../src/sim/team';
import { Motion } from '../src/ui/motion';

it('a play that is cut short is still seen to its end, and nobody jumps', () => {
  let cut = 0;
  let most = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const match = Match.create(ourSquad('basemakers'), opposition(matchTuning.opponents[0]), seed, { user: 0, difficulty: 'league' });
    const start = match.startPlay.bind(match);
    match.startPlay = (ball) => {
      const play = start(ball, 'running');
      const motion = new Motion(play);
      const at = () => POSITIONS.map((p) => ({ x: motion.fielders[p].x, y: motion.fielders[p].y }));
      let was = at();
      const frame = () => {
        motion.advance(1 / 60);
        const now = at();
        now.forEach((p, i) => (most = Math.max(most, Math.hypot(p.x - was[i].x, p.y - was[i].y))));
        was = now;
      };
      while (!play.over && !play.resting) {
        play.advance(1 / 60);
        frame();
      }
      if (!play.over) {
        cut++;
        play.wrapUp();
        while (play.unwind(1 / 60)) frame();
      }
      return play;
    };
    for (let i = 0; i < 30 && match.state.phase === 'atBat'; i++) match.simulateAtBat();
  }
  expect(cut).toBeGreaterThan(60);
  expect(most).toBeLessThan(1);
});
