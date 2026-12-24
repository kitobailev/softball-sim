import { describe, expect, it } from 'vitest';
import careers from '../data/career.json';
import { callsFor, creditCalls, newCareer, RUNGS, rungOf, type Career } from '../src/sim/career';
import { SECTIONS } from '../src/sim/rulebook';
import { read } from '../src/state/save';
import version10 from './saves/version10.json';
import { asked, knowsThemAll, PLAYS, roundTonight, RULE_QUESTIONS, ruleOf, sectionOf, sectionTest } from '../src/sim/ruleQuestions';

const NUMBERS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const career = () => newCareer('the-crabs', { name: 'Robin', style: 'all', look: 3 });

describe('questions about the rules', () => {
  it('each rest on one thing that a numbered rule says', () => {
    for (const q of RULE_QUESTIONS) {
      expect(ruleOf(q).facts, q.id).toHaveProperty(q.fact);
      expect(ruleOf(q).facts![q.fact], q.id).toBe(q.is);
    }
  });
  it('have an answer that says the number in the rule, and no other answer that does', () => {
    for (const q of RULE_QUESTIONS) if (typeof q.is === 'number') {
      const says = (a: string) => new RegExp(`\\b(${q.is}|${NUMBERS[q.is as number] ?? q.is})\\b`, 'i').test(a);
      expect(q.answers.map(says), q.id).toEqual([true, false, false]);
    }
  });
  it('never turn on something the league leaves open', () => {
    const open = ['agreeBelow'];
    expect(RULE_QUESTIONS.filter((q) => open.includes(q.fact))).toEqual([]);
  });
  it('cover every section, and keep the right answer when shuffled', () => {
    for (const s of SECTIONS) expect(RULE_QUESTIONS.filter((q) => sectionOf(q) === s.id).length, s.id).toBeGreaterThanOrEqual(4);
    const orders = new Set<number>();
    for (let seed = 0; seed < 30; seed++) {
      const q = asked(PLAYS[0], seed);
      expect(q.right).toBe(PLAYS[0].answers[0]);
      expect([...q.answers].sort()).toEqual([...PLAYS[0].answers].sort());
      orders.add(q.answers.indexOf(q.right));
    }
    expect(orders.size).toBe(3);
  });
});
describe('making the call in a career', () => {
  it('asks two or three, harder further up, and none twice until all have been asked', () => {
    const c = career();
    const levels = RUNGS.map((r) => {
      c.standing = r.needs;
      const list = callsFor(c, 7);
      expect([2, 3]).toContain(list.length);
      return list.reduce((n, q) => n + q.level!, 0) / list.length;
    });
    expect(levels[0]).toBe(1);
    expect(levels.at(-1)).toBe(3);
    const seen: string[] = [];
    for (let i = 0; seen.length + 3 <= PLAYS.length; i++) for (const q of callsFor(c, i)) {
      expect(seen).not.toContain(q.id);
      seen.push(q.id);
      c.calls.seen.push(q.id);
    }
    expect(callsFor(c, 99)).toHaveLength(3);
  });
  it('helps a little, never costs anything, and cannot win a place on its own', () => {
    const c = career();
    expect(creditCalls(c, 0)).toEqual({ added: 0, rung: null });
    expect(creditCalls(c, 2).added).toBe(1);
    expect(creditCalls(c, 3).added).toBe(careers.calls.most);
    for (let i = 0; i < 100; i++) creditCalls(c, 3);
    expect(c.standing).toBe(careers.calls.ever);
    expect(rungOf(c).after).toBeGreaterThan(0);
  });
  it('says so when it is what tips someone over', () => {
    const c = career();
    c.standing = RUNGS[1].needs - 0.5;
    expect(creditCalls(c, 1).rung?.id).toBe(RUNGS[1].id);
  });
});

it('a career saved before the captain asked anything carries on', () => {
  const saved = version10.career as { version: number; data: Record<string, unknown> };
  const lost: string[] = [];
  const c = read<Career>('career', { getItem: () => JSON.stringify(saved), setItem: (k) => void lost.push(k) })!;
  expect(lost).toEqual([]);
  expect(c).toEqual({ ...saved.data, calls: { seen: [], standing: 0 } });
  expect(callsFor(c, 1).length).toBeGreaterThan(1);
});

describe('getting every section right', () => {
  it('a test is three different questions, all on the one section', () => {
    for (const s of SECTIONS) for (let seed = 0; seed < 20; seed++) {
      const list = sectionTest(s.id, seed);
      expect(new Set(list.map((q) => q.id)).size).toBe(3);
      for (const q of list) expect([sectionOf(q), q.answers.includes(q.right)]).toEqual([s.id, true]);
    }
  });
  it('rounds at the pub go through the sections still to do, then through them all', () => {
    const done: string[] = [];
    for (let week = 0; !knowsThemAll(done); week++) {
      const next = roundTonight(done, week);
      expect(done).not.toContain(next);
      done.push(next);
    }
    expect(done).toHaveLength(SECTIONS.length);
    expect(new Set(SECTIONS.map((_, week) => roundTonight(done, week))).size).toBe(SECTIONS.length);
  });
});
