import { expect, it } from 'vitest';
import { matchTuning } from '../src/sim/config';
import { Match } from '../src/sim/match';
import type { LivePlay } from '../src/sim/play';
import { opposition, ourSquad } from '../src/sim/team';

it('a play that is only waiting for the ball to come back in can be finished off without changing it', () => {
  let rested = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const match = Match.create(ourSquad('basemakers'), opposition(matchTuning.opponents[0]), seed, { user: 0, difficulty: 'league' });
    const start = match.startPlay.bind(match);
    match.startPlay = (ball) => {
      const play: LivePlay = start(ball, match.userIsBatting ? 'running' : 'fielding');
      const finish = play.finish.bind(play);
      play.finish = () => {
        while (!play.over && !play.resting) play.advance(1 / 30);
        if (play.over) return play.summary();
        rested++;
        const [places, outs] = [play.runners.map((r) => r.at), play.outs.length];
        const end = finish();
        expect(play.runners.map((r) => r.at)).toEqual(places);
        expect(play.outs.length).toBe(outs);
        return end;
      };
      return play;
    };
    for (let i = 0; i < 40 && match.state.phase === 'atBat'; i++) match.simulateAtBat();
  }
  expect(rested).toBeGreaterThan(80);
});
