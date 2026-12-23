import { describe, expect, it } from 'vitest';
import { matchTuning, rules } from '../src/sim/config';
import { matchFacts } from '../src/sim/facts';
import { Match, type MatchState } from '../src/sim/match';
import { writeReport } from '../src/sim/report';
import { opposition, ourSquad } from '../src/sim/team';
import { read, VERSION } from '../src/state/save';

const { lead } = matchTuning.endInnings;
/** A match with the Basemakers batting and this far ahead. */
function ahead(by: number, user: 0 | 1 = 0, inning = 1) {
  const teams = [ourSquad('basemakers'), opposition('dt-underdogs')] as const;
  const m = Match.create(teams[user], teams[1 - user], 5, { user });
  const s = m.state;
  s.half = user;
  s.inning = inning;
  s.line = [Array(inning).fill(0), Array(user === 1 ? inning : inning - 1).fill(0)];
  s.line[user][0] = by;
  return m;
}

describe('ending an innings early', () => {
  it('is only offered when we are batting and far enough ahead', () => {
    expect(ahead(lead - 1).canEndInnings).toBe(false);
    expect(ahead(lead).canEndInnings).toBe(true);
    expect(ahead(lead, 1).canEndInnings).toBe(true);
    const fielding = ahead(lead);
    fielding.state.half = 1;
    expect(fielding.canEndInnings).toBe(false);
    const simulated = ahead(lead);
    simulated.state.user = null;
    expect(simulated.canEndInnings).toBe(false);
  });
  it('is never offered part of the way through an at bat', () => {
    const m = ahead(lead);
    m.state.count.strikes = 1;
    expect(m.canEndInnings).toBe(false);
    expect(() => m.endInnings()).toThrow();
  });
  it('keeps the score, clears the bases, and carries on from the right batter', () => {
    const m = ahead(lead);
    m.simulateAtBat();
    m.state.outs = 1;
    const due = m.batter.id;
    const score = [...m.score];
    m.endInnings();
    expect(m.state.phase).toBe('break');
    expect(m.score).toEqual(score);
    m.startNextHalf();
    expect([m.state.half, m.state.outs, m.state.bases]).toEqual([1, 0, [null, null, null]]);
    while (m.state.phase === 'atBat') m.simulateAtBat();
    m.startNextHalf();
    expect([m.state.inning, m.state.half, m.batter.id]).toEqual([2, 0, due]);
  });
  it('still gives the other team their last innings', () => {
    const m = ahead(lead, 0, rules.match.innings.league);
    m.endInnings();
    expect(m.state.phase).toBe('break');
    m.startNextHalf();
    expect([m.state.half, m.state.phase]).toEqual([1, 'atBat']);
    m.simulate();
    expect(m.state.phase).toBe('over');
  });
  it('does not come up when batting last in a match already won', () => {
    const m = ahead(lead, 1, rules.match.innings.league);
    m.state.half = 0;
    m.state.outs = rules.match.outsPerHalfInning - 1;
    m.finishStrikeout();
    expect([m.state.phase, m.canEndInnings]).toEqual(['over', false]);
  });
  it('never happens by itself, and is not a league rule', () => {
    const teams = () => [ourSquad('basemakers'), opposition('dt-underdogs')] as const;
    for (let seed = 0; seed < 20; seed++) expect(Match.create(...teams(), seed, { user: 0 }).simulate().state.endedEarly).toEqual([]);
    expect(rules.match.mercyRule).toBeNull();
  });
});

describe('writing about it', () => {
  it('mentions it, and does not call it an innings without runs', () => {
    const m = ahead(lead, 0, 2);
    m.endInnings();
    m.simulate();
    const { match, innings } = matchFacts(m.state);
    expect(match.calledNth).toBe('second');
    expect(innings[1].facts).toMatchObject({ called: true });
    expect(innings[1].facts).not.toHaveProperty('blank');
    expect(match.quietNth).not.toBe('second');
    for (const format of ['dispatch', 'innings', 'review', 'epic-email']) expect(JSON.stringify(writeReport(m.state, format)), format).toMatch(/early|by choice|ahead of schedule|own accord/);
  });
  it('still works for matches kept from before', () => {
    const { endedEarly: _, ...old } = ahead(3).simulate().snapshot();
    expect(matchFacts(old as MatchState).match).not.toHaveProperty('calledNth');
  });
});

it('a match saved half way through before this was added can carry on', () => {
  const { endedEarly: _, ...old } = ahead(lead).snapshot();
  const storage = { getItem: () => JSON.stringify({ version: 3, data: old }), setItem: () => {} };
  const m = new Match(read<MatchState>('match', storage)!);
  expect(VERSION).toBeGreaterThan(3);
  expect(m.canEndInnings).toBe(true);
  m.endInnings();
  expect(m.state.endedEarly).toEqual([{ inning: 1, half: 0 }]);
});
