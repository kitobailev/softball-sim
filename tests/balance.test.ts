import { expect, it } from 'vitest';
import { isOver, newSeason, nextWeek, ourFinish, pastOf, simulateFixture, table, toPlay, winnerOf } from '../src/sim/season';

const [us, many] = (process.env.BALANCE ?? '').split(',');

/** Plays seasons as one team and says how they got on. Only for tools/balance.mjs, which runs several side by side. */
it.runIf(us)('how a team gets on', () => {
  const tally = { won: 0, played: 0, for: 0, against: 0, cups: 0, trophies: 0 };
  const places = [0, 0, 0, 0, 0, 0];
  let past: ReturnType<typeof pastOf> | undefined;
  for (let i = 0; i < Number(many); i++) {
    // A new start every fourth season, so it is not all the story of one long run
    const s = newSeason(9000 + i, 1 + (i % 4), us, i % 4 ? past : undefined);
    while (!isOver(s)) {
      for (const f of toPlay(s)) simulateFixture(s, f, { difficulty: 'league' });
      nextWeek(s);
    }
    for (const { teams, score } of s.results) {
      const k = teams.indexOf(us);
      if (k < 0) continue;
      tally.played++;
      tally.for += score[k];
      tally.against += score[1 - k];
      if (score[k] > score[1 - k]) tally.won++;
    }
    places[table(s, s.leagues.findIndex((l) => l.includes(us))).findIndex((r) => r.team === us)]++;
    if (winnerOf(s, 'cup') === us) tally.cups++;
    if (ourFinish(s)?.won) tally.trophies++;
    past = pastOf(s);
  }
  process.stderr.write(`RESULT ${us}: ${many} seasons, won ${Math.round((100 * tally.won) / tally.played)}% of ${tally.played}, ${(tally.for / tally.played).toFixed(1)} runs to ${(tally.against / tally.played).toFixed(1)}, ${tally.cups} Cups, ${tally.trophies} trophies of any kind, league places first to last ${places.join(' ')}\n`);
  expect(tally.played).toBeGreaterThan(0);
}, 600_000);
