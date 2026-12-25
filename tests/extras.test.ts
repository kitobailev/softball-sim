import { describe, expect, it } from 'vitest';
import history from '../data/history.json';
import sounds from '../data/sound.json';
import teams from '../data/teams.json';
import { matchTuning } from '../src/sim/config';
import { Match } from '../src/sim/match';
import { createRivalMatch, newSeason, RIVAL } from '../src/sim/season';
import { opposition, ourSquad } from '../src/sim/team';

describe('the crowd at Finsbury Park', () => {
  const at = (venue: string, inning: number, gap: number, half: 0 | 1 = 0) => {
    const m = Match.create(ourSquad('basemakers'), opposition('the-comix'), 1, { user: 0, venue, stage: 'cupFinal' });
    m.state.line = [[gap], [0]];
    Object.assign(m.state, { inning, half });
    return m;
  };
  it('only matters late in a close final, while batting by hand', () => {
    expect(at('finsbury-park', 5, 2).underPressure).toBe(true);
    expect(at('finsbury-park', 4, 0).underPressure).toBe(true);
    expect(at('finsbury-park', 2, 0).underPressure).toBe(false);
    expect(at('finsbury-park', 5, 9).underPressure).toBe(false);
    expect(at('finsbury-park', 5, 0, 1).underPressure).toBe(false);
    expect(at('hyde-park', 5, 0).underPressure).toBe(false);
  });
  it('leaves a little less time to swing', () => {
    expect(at('finsbury-park', 5, 0).startAtBat().timingScale).toBeCloseTo(at('hyde-park', 5, 0).startAtBat().timingScale * matchTuning.pressure.timing);
  });
});

describe('the final boss', () => {
  it('is nowhere in the league', () => {
    expect(teams.teams.map((t) => t.id)).not.toContain(RIVAL);
    expect(newSeason(3, 2).leagues.flat()).not.toContain(RIVAL);
  });
  it('is a five-innings final at Finsbury Park, against the strongest team there is', () => {
    const m = createRivalMatch(5, { us: ourSquad('basemakers'), difficulty: 'league', batFirst: true });
    expect([m.innings, m.state.venue, m.state.teams[1].name]).toEqual([5, 'finsbury-park', history.rival.name]);
    const skill = (t: ReturnType<typeof opposition>) => Object.values(t.players).reduce((n, p) => n + Object.values(p.skills).reduce((a, b) => a + b, 0), 0);
    for (const { id } of teams.teams) expect(skill(m.state.teams[1])).toBeGreaterThan(skill(opposition(id, matchTuning.difficulties[1].opponentBoost)));
    expect(m.simulate().winner).not.toBeNull();
  });
});

describe('tunes', () => {
  it.each(Object.entries(sounds.tunes))('%s has only real notes, and its parts loop together', (_, tune) => {
    const lengths = tune.parts.map((p) => p.notes.trim().split(/\s+/).length);
    for (const l of lengths) expect(Math.max(...lengths) % l).toBe(0);
    for (const p of tune.parts) for (const n of p.notes.trim().split(/\s+/)) expect(n).toMatch(p.wave === 'noise' ? /^[KSH.]$/ : p.wave === 'voice' ? /^([A-G]#?[1-7]~?|\.)$/ : /^([A-G]#?[1-7]|\.)$/);
  });
});
