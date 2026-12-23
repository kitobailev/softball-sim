import { describe, expect, it } from 'vitest';
import calendar from '../data/calendar.json';
import history from '../data/history.json';
import teamData from '../data/teams.json';
import { rules } from '../src/sim/config';
import { COMPETITIONS, createMatch, fixtures, groundFor, isOver, knowsTieBreaker, LEAGUES, leagueRound, matchStage, newSeason, nextWeek, ourFinish, ourFixture, rank, record, scoreFor, simulateFixture, table, ties, toPlay, venueFor, weekOf, winnerOf, type Fixture, type Result, type Row, type SeasonState } from '../src/sim/season';
import { DEFAULT_TEAM as US } from '../src/sim/edition';

const stages = calendar.weeks.map((w) => w.stage);
/** Runs a season with made-up scores, which is quick enough to check every rule. */
function run(s: SeasonState, until = 'end', score: (f: Fixture) => [number, number] = (f) => (f.teams[0] < f.teams[1] ? [9, 4] : [4, 9])) {
  while (!isOver(s) && weekOf(s)!.stage !== until) {
    for (const f of toPlay(s)) record(s, f, score(f));
    nextWeek(s);
  }
  return s;
}

describe('the league', () => {
  it('starts with the real 2026 leagues, then draws new ones', () => {
    expect(newSeason(1).leagues[4]).toContain(US);
    expect(newSeason(1).leagues[4]).toContain('dt-underdogs');
    const next = newSeason(7, 2);
    expect(next.leagues.flat().sort()).toEqual(teamData.teams.map((t) => t.id).sort());
    expect(next.leagues.every((l) => l.length === rules.season.teamsPerLeague)).toBe(true);
    expect(newSeason(8, 2).leagues).not.toEqual(next.leagues);
  });
  it.each([1, 2])('season %i has everyone play everyone in their league once', (number) => {
    const s = newSeason(3, number);
    for (let l = 0; l < LEAGUES; l++) {
      const rounds = Array.from({ length: rules.season.leagueMatchesPerTeam }, (_, r) => leagueRound(s, l, r));
      for (const r of rounds) expect(r.flat().sort()).toEqual([...s.leagues[l]].sort());
      expect(new Set(rounds.flat().map((t) => [...t].sort().join())).size).toBe(15);
    }
  });
  it('gives us our 2026 opponents in the order we met them', () => {
    const s = newSeason(5);
    const met = Array.from({ length: 5 }, (_, r) => leagueRound(s, 4, r).find((t) => t.includes(US))!.find((t) => t !== US));
    expect(met).toEqual(history.results2026.filter((r) => r.stage === 'league').map((r) => r.opponent));
  });
  it('adds up points and runs', () => {
    const s = newSeason(1);
    const [a, b, c] = s.leagues[0];
    const game = (teams: [string, string], score: [number, number]): Result => ({ stage: 'round1', competition: 'league', slot: 0, game: 0, teams, score });
    s.results = [game([a, b], [10, 4]), game([c, a], [6, 6])];
    const row = table(s, 0).find((r) => r.team === a)!;
    expect(row).toEqual({ team: a, played: 2, won: 1, drawn: 1, lost: 0, runsFor: 16, runsAgainst: 10, points: 4 });
  });
});

describe('teams level on points', () => {
  const row = (team: string, points: number, runsFor: number, runsAgainst: number): Row => ({ team, points, runsFor, runsAgainst, played: 5, won: 0, drawn: 0, lost: 0 });
  const game = (teams: [string, string], score: [number, number]): Result => ({ stage: 'round1', competition: 'league', slot: 0, game: 0, teams, score });
  const lots = (id: string) => id.charCodeAt(0);
  const names = (rows: Row[]) => rows.map((r) => r.team).join('');
  it('are split by the match between them before run difference', () => {
    expect(names(rank([row('a', 9, 90, 20), row('b', 9, 40, 30)], [game(['a', 'b'], [3, 4])], lots))).toBe('ba');
  });
  it('use run difference if they drew, then runs scored, then lots', () => {
    const drew = [game(['a', 'b'], [4, 4])];
    expect(names(rank([row('a', 9, 40, 30), row('b', 9, 90, 20)], drew, lots))).toBe('ba');
    expect(names(rank([row('a', 9, 40, 30), row('b', 9, 50, 40)], drew, lots))).toBe('ba');
    expect(names(rank([row('a', 9, 40, 30), row('b', 9, 40, 30)], drew, lots))).toBe('ba');
  });
  it('go to run difference when three beat each other in a circle', () => {
    const circle = [game(['a', 'b'], [5, 1]), game(['b', 'c'], [5, 1]), game(['c', 'a'], [5, 1])];
    expect(names(rank([row('a', 9, 40, 30), row('b', 9, 40, 10), row('c', 9, 40, 20)], circle, lots))).toBe('bca');
  });
  it('only use rules the game knows', () => expect(rules.season.tieBreakers.every(knowsTieBreaker)).toBe(true));
});

describe('the knockouts', () => {
  it.each([1, 2, 3, 4, 5, 6])('season %i sends every team to the right competition', (number) => {
    const s = run(newSeason(number * 31, number), 'last16', (f) => [(f.slot * 7 + f.game * 5 + f.teams[0].length) % 9, (f.teams[1].length * 3) % 8]);
    const wanted = { cup: [1, 2], plate: [3, 4], shield: [5, 6] };
    for (const [competition, places] of Object.entries(wanted) as ['cup' | 'plate' | 'shield', number[]][]) {
      const drawn = ties(s, competition, 'last16');
      expect(drawn).toHaveLength(8);
      const expected = Array.from({ length: LEAGUES }, (_, l) => places.map((p) => table(s, l)[p - 1].team)).flat();
      expect(drawn.flatMap((t) => t.teams).sort()).toEqual(expected.sort());
      // Nobody meets a team from their own league straight away.
      for (const t of drawn) expect(s.leagues.some((l) => t.teams.every((id) => l.includes(id)))).toBe(false);
    }
  });
  it('are not drawn until every league match is played', () => {
    expect(ties(run(newSeason(1), 'round5'), 'cup', 'last16')).toEqual([]);
  });
  it('send the losers of the Cup last 16 into their own competition', () => {
    const s = run(newSeason(2), 'quarterFinal');
    const losers = s.results.filter((r) => r.competition === 'cup').map((r) => r.teams[r.score[0] > r.score[1] ? 1 : 0]);
    expect(ties(s, 'bluestepCup', 'quarterFinal').map((t) => t.teams)).toEqual([[losers[0], losers[1]], [losers[2], losers[3]], [losers[4], losers[5]], [losers[6], losers[7]]]);
    expect(ties(s, 'bluestepCup', 'last16')).toEqual([]);
  });
  it('halve each round, and finish with one winner each', () => {
    const s = run(newSeason(4));
    const count = (c: string, stage: string) => s.results.filter((r) => r.competition === c && r.stage === stage).length;
    for (const c of ['cup', 'plate', 'shield']) expect(rules.knockouts.rounds.map((r) => count(c, r))).toEqual([8, 4, 2, 1]);
    expect(rules.knockouts.rounds.map((r) => count('bluestepCup', r))).toEqual([0, 4, 2, 1]);
    for (const c of COMPETITIONS) expect(teamData.teams.map((t) => t.id)).toContain(winnerOf(s, c));
    expect(new Set(COMPETITIONS.map((c) => winnerOf(s, c))).size).toBe(4);
    expect(s.results).toHaveLength(1 + 120 + 45 + 7);
  });
  it('cannot end level', () => {
    const s = run(newSeason(1), 'last16');
    expect(() => record(s, fixtures(s)[0], [5, 5])).toThrow();
  });
});

describe('the calendar', () => {
  it('will not move on with matches left, or play one twice', () => {
    const s = run(newSeason(1), 'round1');
    expect(() => nextWeek(s)).toThrow();
    const f = ourFixture(s)!;
    record(s, f, [3, 2]);
    expect(() => record(s, f, [3, 2])).toThrow();
  });
  it('plays each match in the right place, for the right number of innings', () => {
    expect(venueFor('preseason')).toBe('regents-park');
    for (const stage of stages.filter((x) => /round|last16|quarter|semi/.test(x))) expect(venueFor(stage)).toBe('hyde-park');
    expect(venueFor('final')).toBe('finsbury-park');
    const innings = (competition: Fixture['competition'], stage: string) => rules.match.innings[matchStage({ competition, stage, slot: 0, game: 0, teams: ['', ''] })];
    expect([innings('league', 'round1'), innings('cup', 'semiFinal'), innings('cup', 'final'), innings('shield', 'final')]).toEqual([4, 4, 5, 4]);
  });
  it('bakes Hyde Park as the summer goes on, sooner in a hot year', () => {
    const when = Array.from({ length: 40 }, (_, seed) => stages.filter((x) => /round|last16|quarter|semi/.test(x)).map((x) => groundFor(newSeason(seed), x)));
    const age = ['green', 'patchy', 'tundra'];
    for (const year of when) {
      expect(year[0]).toBe('green');
      expect(year.at(-1)).toBe('tundra');
      expect(year.map((g) => age.indexOf(g))).toEqual(year.map((g) => age.indexOf(g)).sort());
    }
    expect(new Set(when.map((y) => y.join())).size).toBeGreaterThan(1);
    expect(groundFor(newSeason(1), 'final')).toBe('clay');
  });
});

describe('our season', () => {
  /** We win or lose as told. Everyone else plays as before. */
  const ours = (win: (stage: string) => boolean) => (f: Fixture): [number, number] => {
    if (!f.teams.includes(US)) return f.teams[0] < f.teams[1] ? [9, 4] : [4, 9];
    return (f.teams[0] === US) === win(f.stage) ? [9, 4] : [4, 9];
  };
  it('can end with the Cup', () => {
    const s = run(newSeason(1), 'end', ours(() => true));
    expect(ourFinish(s)).toEqual({ competition: 'cup', stage: 'final', won: true });
  });
  it('carries on after losing in the Cup last 16, but not after that', () => {
    const lostAt = (stage: string) => run(newSeason(1), 'semiFinal', ours((x) => x !== stage));
    expect(ourFixture(lostAt('last16'))?.competition).toBe('bluestepCup');
    expect(ourFinish(lostAt('last16'))).toBeNull();
    expect(ourFixture(lostAt('quarterFinal'))).toBeNull();
    expect(ourFinish(lostAt('quarterFinal'))).toEqual({ competition: 'cup', stage: 'quarterFinal', won: false });
  });
  it('goes to the Shield from the bottom of the league', () => {
    const s = run(newSeason(1), 'last16', ours(() => false));
    expect(ourFixture(s)?.competition).toBe('shield');
  });
});

describe('season matches', () => {
  it('come out the same however often they are run', () => {
    const score = () => { const s = run(newSeason(9), 'round1'); const f = ourFixture(s)!; simulateFixture(s, f); return s.results.at(-1)!.score; };
    expect(score()).toEqual(score());
  });
  it('get tougher in the later rounds when played by hand', () => {
    const total = (stage: string) => {
      const f: Fixture = { stage, competition: 'cup', slot: 0, game: 0, teams: [US, 'the-comix'] };
      const them = createMatch(newSeason(1), f, { watched: true, batFirst: 0 }).state.teams[1];
      return Object.values(them.players).reduce((sum, p) => sum + Object.values(p.skills).reduce((a, b) => a + b, 0), 0);
    };
    expect(total('final')).toBeGreaterThan(total('semiFinal'));
    expect(total('semiFinal')).toBeGreaterThan(total('last16'));
  });
  it('record the score the right way round, whoever bats first', () => {
    const s = run(newSeason(9), 'round2');
    const f = ourFixture(s)!;
    for (const batFirst of [0, 1] as const) {
      const m = createMatch(s, f, { batFirst }).simulate();
      expect(m.state.teams[0].id).toBe(f.teams[batFirst]);
      expect(scoreFor(f, m)[batFirst]).toBe(m.score[0]);
      expect(m.state.teams[m.state.user!].id).toBe(US);
    }
  });
});
