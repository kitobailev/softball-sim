import { describe, expect, it } from 'vitest';
import { appeals, CALLS, countAfter, umpireFor, type UmpireCall } from '../src/sim/appeals';
import { Match } from '../src/sim/match';
import { ruleBy } from '../src/sim/rulebook';
import { opposition, ourSquad } from '../src/sim/team';

const fact = (rule: string, name: string) => ruleBy(rule)!.rule.facts![name];
/** Works out a first pitch from the rule book alone. */
function ruling({ feet, at, did }: NonNullable<UmpireCall['pitch']>) {
  if (did === 'missed') return fact('3.4.5', 'swingAndMiss');
  if (did === 'bunted and missed') return fact('3.4.6', 'missedBunt');
  if (did === 'foul') return fact('3.4.4', 'foulBall');
  if (did === 'blocked') return fact('3.4.2', 'blockingZone');
  expect(did).toBe('left');
  expect(fact('3.3.2', 'zone')).toBe('knee to shoulder');
  const legal = feet >= Number(fact('3.3.2', 'arcMin')) && feet <= Number(fact('3.3.2', 'arcMax'));
  if (legal && ['waist', 'chest'].includes(at)) return 'strike';
  return fact('3.4.2', 'leftIllegalPitch');
}
/** A match with a call waiting, at the first chance for it. */
function waiting(call: UmpireCall, seed = 1) {
  const m = Match.create(ourSquad('basemakers'), opposition('the-crabs'), seed, { user: 0, events: false });
  for (let i = 0; m.state.inning < m.innings; i++) {
    m.state.umpire = { from: 0, mistake: call.mistake, seed: i };
    if (m.umpireCall?.id === call.id) return m;
    if (m.state.phase === 'break') m.startNextHalf();
    else if (i % 40 === 39) m.simulateAtBat();
  }
  return null;
}

describe("the umpire's calls", () => {
  it('are each settled by a numbered rule', () => {
    for (const c of CALLS) {
      expect(fact(c.rule, c.fact), c.id).toBe(c.is);
      if (c.when === 'leadOff') continue;
      if (c.happened) {
        // Out if it is caught, in foul or not, and nobody moves up.
        expect([fact('3.7.1', 'foulCatch'), fact('3.7.1', 'afterCatch')]).toEqual(['out', 'runners go back']);
        expect(c.right, c.id).toBe('out');
        expect(c.wrong, c.id).toBe(c.mistake ? (c.happened === 'caught' ? 'outAndOn' : 'strike') : undefined);
        continue;
      }
      expect(ruling(c.pitch!), c.id).toBe(c.right);
      if (/\d/.test(c.text)) expect(c.text, c.id).toContain(`${c.pitch!.feet} feet`);
      const called = /strike/i.test(c.call) ? 'strike' : /ball/i.test(c.call) ? 'ball' : 'nothing';
      expect(called, c.id).toBe(c.mistake ? c.wrong : c.right);
    }
  });
  it('about a catch put the batter out and send runners back, and otherwise let the mistake stand', () => {
    const at = (id: string, reason: number | null) => {
      const c = CALLS.find((x) => x.id === id)!;
      const m = new Match(waiting(c)!.snapshot());
      const { half, next, outs, bases } = structuredClone(m.state);
      m.answerUmpire(reason === null ? null : c.reasons[reason]);
      return { up: m.state.next[half] !== next[half], outs: m.state.phase === 'atBat' ? m.state.outs - outs : 1, was: bases, now: m.state.bases, last: m.state.log.at(-1), strikes: m.state.count.strikes };
    };
    expect(at('foul-catch', 0)).toMatchObject({ up: true, outs: 1, last: { result: 'caught', foul: true } });
    expect(at('foul-catch', null)).toMatchObject({ up: false, outs: 0, strikes: 1 });
    expect(at('foul-catch-given', null)).toMatchObject({ up: true, outs: 1 });
    const back = at('runner-carries-on', 0);
    expect(back.now).toEqual(back.was);
    const on = at('runner-carries-on', null);
    expect(on.now).toEqual([null, on.was[0], on.was[2]]);
    expect([back.outs, on.outs]).toEqual([1, 1]);
    const given = at('runner-goes-back', 1);
    expect(given.now).toEqual(given.was);
  });
  it('come up in about half of matches, and only once', () => {
    const due = Array.from({ length: 2000 }, (_, i) => umpireFor(i * 7919));
    const some = due.filter((d) => d !== null);
    expect(some.length / due.length).toBeGreaterThan(appeals.chance - 0.05);
    expect(some.length / due.length).toBeLessThan(appeals.chance + 0.05);
    expect(some.filter((d) => d.mistake).length / some.length).toBeCloseTo(appeals.chanceOfMistake, 1);
  });
  it('are put right by the right reason, and stand otherwise', () => {
    for (const c of CALLS.filter((x) => !x.happened)) {
      const start = waiting(c)!;
      expect(start, c.id).not.toBeNull();
      const answer = (reason: string | null) => {
        const m = new Match(start.snapshot());
        const result = m.answerUmpire(reason);
        expect(m.umpireCall).toBeNull();
        expect(m.state.log).toEqual(start.state.log);
        expect(m.score).toEqual(start.score);
        return { result, up: m.state.vibes - start.state.vibes, count: m.state.count, next: m.state.next[m.state.half] };
      };
      const next = start.state.next[start.state.half];
      const right = { count: countAfter(c.right), next };
      const wrong = c.mistake ? { count: countAfter(c.wrong), next: c.when === 'leadOff' ? 0 : next } : right;
      expect(answer(null), c.id).toEqual({ result: null, up: 0, ...wrong });
      expect(answer(c.reasons[0]), c.id).toEqual(c.mistake ? { result: 'right', up: 6, ...right } : { result: 'noMistake', up: -2, ...right });
      expect(answer(c.reasons[1]), c.id).toEqual({ result: c.mistake ? 'wrongReason' : 'noMistake', up: -2, ...wrong });
    }
  });
  it('never come in the last innings or in extra innings', () => {
    for (let seed = 0; seed < 40; seed++) {
      const m = Match.create(ourSquad('basemakers'), opposition('the-crabs'), seed, { user: 0, stage: 'knockout' });
      m.state.umpire = { from: 0, mistake: true, seed };
      while (m.state.phase !== 'over') {
        if (m.state.inning >= m.innings) expect(m.umpireCall).toBeNull();
        if (m.state.phase === 'break') m.startNextHalf();
        else m.simulateAtBat();
      }
    }
  });
  it('change nothing in a match that nobody is asked about', () => {
    for (let seed = 0; seed < 10; seed++) {
      const play = (umpire: boolean) => {
        const m = Match.create(ourSquad('basemakers'), opposition('the-crabs'), seed, { user: 0 });
        if (!umpire) m.state.umpire = null;
        return m.simulate().state.log;
      };
      expect(play(true)).toEqual(play(false));
    }
  });
});
