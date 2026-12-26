import { describe, expect, test } from 'vitest';
import { dailyFor, dailyMatch, DailyMatch, dayOf, endDay, KINDS, numberOf, POOL, settled, startDay, wentWell, type Situation } from '../src/sim/daily';
import { describe as say, stillToDo, toTell } from '../src/ui/dailyWords';
import { ourSquad } from '../src/sim/team';
import { TEAMS } from '../src/sim/teams';
import { PARKS } from '../src/sim/config';

const days = (n: number, from = 0) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 11, 26 + from + i)).toISOString().slice(0, 10));
const us = ourSquad('basemakers');
const playedOut = (day: string, ours = us) => {
  const d = dailyFor(day);
  const m = dailyMatch(d, ours);
  let goes = 0;
  while (settled(d, m) === null) {
    m.simulateAtBat();
    if (++goes > 60) throw new Error(`${day} never ends`);
  }
  return { d, m, did: settled(d, m)! };
};

describe('which one it is', () => {
  test('the day changes at midnight in London, winter and summer, wherever the phone thinks it is', () => {
    expect(dayOf(new Date('2026-12-26T23:59:59Z'))).toBe('2026-12-26');
    expect(dayOf(new Date('2026-12-27T00:00:00Z'))).toBe('2026-12-27');
    expect(dayOf(new Date('2027-07-01T22:59:59Z'))).toBe('2027-07-01');
    expect(dayOf(new Date('2027-07-01T23:00:00Z'))).toBe('2027-07-02');
    expect(numberOf('2027-03-29') - numberOf('2027-03-28')).toBe(1);
  });
  test('the same day is always the same, and every kind takes its turn', () => {
    for (const day of days(9)) expect(dailyFor(day)).toEqual(dailyFor(day));
    expect(days(6).map((d) => dailyFor(d).situation.kind)).toEqual([...KINDS, ...KINDS]);
  });
  test('nothing comes round again for at least four weeks, over three years', () => {
    const last = new Map<string, number>();
    days(1100).forEach((day, i) => {
      const { situation: s } = dailyFor(day);
      const key = say(s);
      expect(i - (last.get(key) ?? -Infinity), `${day}: ${key}`).toBeGreaterThanOrEqual(28);
      last.set(key, i);
    });
  });
  test('every park and plenty of teams get a turn', () => {
    const all = days(300).map(dailyFor);
    expect(new Set(all.map((d) => d.venue)).size).toBe(PARKS.length);
    expect(new Set(all.map((d) => d.opponent)).size).toBeGreaterThan(TEAMS.length * 0.8);
    for (const kind of KINDS) expect(new Set(all.filter((d) => d.situation.kind === kind).map((d) => d.venue)).size, kind).toBe(PARKS.length);
  });
});

describe('what it is', () => {
  test('starts exactly as it says', () => {
    for (const s of POOL) {
      const d = { ...dailyFor('2027-01-05'), situation: s };
      const m = dailyMatch(d, us);
      expect(settled(d, m)).toBe(null);
      expect(m.state.bases.map((b) => (b ? 1 : 0))).toEqual(s.on);
      expect(m.state.outs).toBe(s.outs);
      expect(new Set([...m.state.bases.filter(Boolean), m.batter.id]).size).toBe(s.on.filter(Boolean).length + 1);
      expect(m.userIsBatting).toBe(s.kind === 'win');
      const [first, second] = m.score;
      if (s.kind === 'win') expect(first - second).toBe(s.n - 1);
      if (s.kind === 'hold') expect(first - second).toBe(s.n);
      expect(m.state.line[0].every((n) => n >= 0) && m.state.line[1].every((n) => n >= 0)).toBe(true);
      expect(say(s)).toMatch(/^[A-Z][^{}]+\.$/);
    }
  });
  test('always ends, one way or the other, for any team, and the score agrees', () => {
    for (const team of ['basemakers', 'the-crabs', TEAMS[7].id]) for (const day of days(90)) {
      const { d, m, did } = playedOut(day, ourSquad(team));
      expect(m.state.teams[1 - m.state.user!].id).not.toBe(team);
      if (d.situation.kind === 'win') expect(did).toBe(m.score[1] > m.score[0]);
      if (d.situation.kind === 'hold') expect(did).toBe(m.score[0] > m.score[1]);
      expect(wentWell(m)).toHaveLength(m.state.log.length);
    }
  });
  test('says what is still wanted', () => {
    const s: Situation = { kind: 'outs', outs: 1, on: [0, 0, 0], n: 2, of: 4, spot: 0 };
    expect(stillToDo(s, { ahead: 0, out: 2, faced: 1 })).toBe('Still to get out: one. Batters left: three');
    expect(stillToDo({ ...s, kind: 'win', n: 3 }, { ahead: -1, out: 1, faced: 1 })).toBe('Runs to win: two');
  });
});

describe('the same luck for everyone', () => {
  const pitches = (m: DailyMatch) => {
    const a = m.startAtBat();
    const { flight, x, h, duration } = a.nextPitch() as any;
    return { flight, x, h, duration };
  };
  test('the next pitch is the same whatever was done with the last one', () => {
    const d = dailyFor(days(1)[0]);
    const [one, two] = [dailyMatch(d, us) as DailyMatch, dailyMatch(d, us) as DailyMatch];
    const [a, b] = [one.startAtBat(), two.startAtBat()];
    expect(a.nextPitch()).toEqual(b.nextPitch());
    // One swings and misses, and the other leaves it. What is left of the dice is different, but not what comes next
    a.rng.next();
    a.pitch = b.pitch = null;
    a.count = { balls: 0, strikes: 1 };
    b.count = { balls: 0, strikes: 1 };
    one.keepAtBat();
    two.keepAtBat();
    expect(a.nextPitch()).toEqual(b.nextPitch());
  });
  test('when we pitch, the date does not decide what their batters do', () => {
    // The same pitch gets the same answer from anybody, and one a hair different is another story
    for (const day of days(30).filter((x) => dailyFor(x).situation.kind !== 'win')) {
      const answer = (x: number) => {
        const m = dailyMatch(dailyFor(day), us) as DailyMatch;
        const atBat = m.startAtBat();
        atBat.nextPitch({ apex: 9, x });
        return atBat.rng.next();
      };
      expect(answer(0.1)).toBe(answer(0.1));
      expect(new Set([0, 0.002, 0.1, -0.1, 0.4].map(answer)).size, day).toBe(5);
    }
  });
  test('it carries on from the same pitch after being closed', () => {
    const d = dailyFor(days(1)[0]);
    const m = dailyMatch(d, us) as DailyMatch;
    m.simulateAtBat();
    const again = new DailyMatch(JSON.parse(JSON.stringify(m.snapshot())), d.seed);
    expect(pitches(again)).toEqual(pitches(m));
  });
});

describe('the book', () => {
  const book = (day: string, before: any = null) => {
    const { d, m, did } = playedOut(day);
    return endDay(startDay(before, d, m.snapshot()), did, wentWell(m));
  };
  test('counts days in a row, whatever came of them, and starts again kindly', () => {
    let b = book('2026-12-26');
    expect([b.streak, b.best, b.days]).toEqual([1, 1, 1]);
    b = book('2026-12-27', b);
    b = book('2026-12-28', b);
    expect([b.streak, b.best]).toEqual([3, 3]);
    b = book('2026-12-30', b);
    expect([b.streak, b.best, b.days]).toEqual([1, 3, 4]);
    // The clock on the phone was wrong, and has been put right
    expect(book('2026-12-29', b).streak).toBe(1);
  });
  test('the words to share give nothing away', () => {
    for (const day of days(60)) {
      const b = book(day);
      const words = toTell({ ...b, streak: 3 });
      expect(words).toContain('https://kitobailev.github.io/softball-sim/');
      expect(words).toContain('3 days in a row');
      expect(words).not.toContain(say(b.daily.situation));
      expect(words).not.toMatch(/first|second|third|nobody|loaded|ahead|to win|batter|Park\b/i);
    }
  });
});
