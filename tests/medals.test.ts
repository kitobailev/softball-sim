import { describe, expect, it } from 'vitest';
import data from '../data/medals.json';
import { mvpOf } from '../src/sim/facts';
import { Match, type MatchState } from '../src/sim/match';
import { seasonMedals } from '../src/sim/medals';
import { opposition, ourSquad } from '../src/sim/team';

const play = (seed: number, user: 0 | 1 = 0) => {
  const [us, them] = [ourSquad('basemakers'), opposition('the-crabs')];
  const m = user ? Match.create(them, us, seed, { user, stage: 'league' }) : Match.create(us, them, seed, { user, stage: 'league' });
  m.simulate();
  return m.snapshot();
};
describe('season medals', () => {
  const season = [1, 2, 3, 4, 5, 6].map((n) => play(n, (n % 2) as 0 | 1));
  const ours = new Set(season.flatMap((m) => Object.values(m.teams[m.user!].players).map((p) => p.name)));
  const recount: Record<string, (m: MatchState, id: string) => number> = {
    mvp: (m, id) => +(mvpOf(m, m.user!) === id),
    beamers: (m, id) => m.log.filter((e) => e.half === m.user && e.batter === id && e.result === 'homeRun').length,
    batted: (m, id) => m.log.filter((e) => e.half === m.user && e.batter === id).reduce((n, e) => n + e.runs.length, 0),
    scored: (m, id) => m.log.filter((e) => e.half === m.user).flatMap((e) => e.runs).filter((x) => x === id).length,
    catches: (m, id) => m.log.filter((e) => e.half !== m.user && e.result === 'caught' && e.fielder === id).length,
    strikeouts: (m, id) => m.log.filter((e) => e.half !== m.user && e.result === 'strikeout' && e.pitcher === id).length,
  };
  it('go to whoever did most, on our side only, and everyone level shares', () => {
    const medals = seasonMedals(season);
    expect(medals.length).toBeGreaterThan(3);
    for (const medal of medals) {
      const award = data.awards.find((a) => a.id === medal.id)!;
      const totals = new Map<string, number>();
      for (const m of season) for (const p of Object.values(m.teams[m.user!].players)) totals.set(p.name, (totals.get(p.name) ?? 0) + recount[award.of](m, p.id));
      const best = Math.max(...totals.values());
      expect(medal.n, medal.id).toBe(best);
      expect([...medal.names].sort(), medal.id).toEqual([...totals].filter((x) => x[1] === best).map((x) => x[0]).sort());
      for (const name of medal.names) expect(ours).toContain(name);
    }
  });
  it('are not given for next to nothing', () => {
    expect(seasonMedals([])).toEqual([]);
    for (const m of seasonMedals([play(9)])) expect(m.n).toBeGreaterThanOrEqual(data.awards.find((a) => a.id === m.id)!.atLeast);
  });
});
