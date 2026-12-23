import { expect, it } from 'vitest';
import { isOver, newSeason, nextWeek, simulateFixture, toPlay, winnerOf } from '../src/sim/season';
import { DEFAULT_TEAM as US } from '../src/sim/edition';

/** Plays whole seasons, every match in full. Split over several files so they run side by side. */
export function checkSeasons(from: number, seasons = Number(process.env.SEASONS ?? 24) / 4) {
  it(`plays ${seasons} whole seasons with realistic scores`, () => {
    let runs = 0;
    let matches = 0;
    let cups = 0;
    const winners = new Set<string>();
    for (let i = from * 1000; i < from * 1000 + seasons; i++) {
      const s = newSeason(i, 1 + (i % 2));
      while (!isOver(s)) {
        for (const f of toPlay(s)) simulateFixture(s, f, { difficulty: 'league' });
        nextWeek(s);
      }
      for (const r of s.results) runs += r.score[0] + r.score[1];
      matches += s.results.length;
      const cup = winnerOf(s, 'cup')!;
      winners.add(cup);
      if (cup === US) cups++;
    }
    if (process.env.SEASONS) process.stderr.write(`${seasons} seasons: ${(runs / matches / 2).toFixed(2)} runs a team, ${cups} Cups for us, ${winners.size} different winners` + '\n');
    expect(runs / matches / 2).toBeGreaterThan(12.5);
    expect(runs / matches / 2).toBeLessThan(16.5);
    expect(cups).toBeLessThan(seasons);
    expect(winners.size).toBeGreaterThan(1);
  }, 600_000);
}
