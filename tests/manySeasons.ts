import { expect, it } from 'vitest';
import { isOver, newSeason, nextWeek, pastOf, simulateFixture, toPlay, winnerOf } from '../src/sim/season';
import { DEFAULT_TEAM as US } from '../src/sim/edition';

/** Plays whole seasons one after another, every match in full, with each draw seeded on the season before. Split over several files so they run side by side. */
export function checkSeasons(from: number, seasons = Number(process.env.SEASONS ?? 24) / 4) {
  it(`plays ${seasons} whole seasons with realistic scores`, () => {
    let runs = 0;
    let matches = 0;
    let cups = 0;
    const winners = new Set<string>();
    let past: ReturnType<typeof pastOf> | undefined;
    for (let i = from * 1000; i < from * 1000 + seasons; i++) {
      const s = newSeason(i, 1 + i - from * 1000, US, past);
      while (!isOver(s)) {
        for (const f of toPlay(s)) simulateFixture(s, f, { difficulty: 'league' });
        nextWeek(s);
      }
      for (const r of s.results) runs += r.score[0] + r.score[1];
      matches += s.results.length;
      const cup = winnerOf(s, 'cup')!;
      winners.add(cup);
      if (cup === US) cups++;
      past = pastOf(s);
    }
    const now = Object.values(past!.strengths);
    const spread = Math.sqrt(now.reduce((sum, x) => sum + (x - 5.5) ** 2, 0) / now.length);
    if (process.env.SEASONS) process.stderr.write(`${seasons} seasons: ${(runs / matches / 2).toFixed(2)} runs a team, ${cups} Cups for us, ${winners.size} different winners, strengths ${Math.min(...now)} to ${Math.max(...now)}, spread ${spread.toFixed(2)}, ours ${past!.strengths[US]}` + '\n');
    expect(runs / matches / 2).toBeGreaterThan(12.5);
    expect(runs / matches / 2).toBeLessThan(16.5);
    expect(cups).toBeLessThan(seasons);
    expect(winners.size).toBeGreaterThan(1);
  }, 600_000);
}
