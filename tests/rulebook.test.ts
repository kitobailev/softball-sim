import { describe, expect, it } from 'vitest';
import rules from '../data/rules.json';
import text from '../data/text.json';
import { pageOf, reasonFor, RULE_FOR, ruleBy, rulebook, search, SECTIONS, type Rule } from '../src/sim/rulebook';
import { pictureNames } from '../src/ui/ruleArt';

const ALL = SECTIONS.flatMap((s) => s.rules);
const words = (r: Rule) => [r.text, ...(r.points ?? []), r.also ?? ''].join(' ');
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const run = (from: string, a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => `${from}.${a + i}`);

describe('the rule book', () => {
  it('has every numbered rule on the league\'s pages, once', () => {
    // As they were on 24 December 2026. The league has no 3.6.3.
    const theirs = [
      '1.1', '1.2', ...run('1.3', 1, 7), ...run('1.4', 1, 4), '1.5', '1.5.1', '1.6', '1.7', '1.8',
      '2.1', ...run('2.2', 1, 6), '2.3', '2.3.1', '2.3.2', '2.4',
      '3.1', '3.2', ...run('3.2', 1, 5), ...run('3.3', 1, 4), ...run('3.4', 1, 11), ...run('3.5', 1, 4), ...run('3.6', 1, 16).filter((n) => n !== '3.6.3'), '3.7.1', '3.7.2',
      '3.8', ...run('3.8', 1, 4), '3.9.1', ...run('4', 1, 4),
    ];
    const ours = ALL.map((r) => r.n);
    expect(new Set(ours).size).toBe(ours.length);
    expect(theirs.filter((n) => !ours.includes(n))).toEqual([]);
    // Anything else shares a number, or had none, and says what it is about.
    expect(ours.filter((n) => !theirs.includes(n))).toEqual(['2.2.1 (kit)', '3.6.15 (sliding)', '5 (leagues)', '5 (knockouts)', '5 (second chance)', '1']);
  });
  it('agrees with the rules the game is played by', () => {
    for (const r of ALL) for (const [fact, path] of Object.entries(r.from ?? {})) {
      const inGame = path.reduce<unknown>((at, key) => (at as Record<string, unknown>)[key], rules);
      expect(r.facts?.[fact], `${r.n} ${fact}`).toBe(inGame);
    }
  });
  it('says every number that a question can rely on', () => {
    for (const r of ALL) for (const [fact, value] of Object.entries(r.facts ?? {})) {
      if (typeof value !== 'number') continue;
      const said = words(r).toLowerCase();
      expect(new RegExp(`\\b(${value}${NUMBERS[value] ? `|${NUMBERS[value]}` : ''}${value === 1 ? '|once' : ''})\\b`).test(said), `${r.n} ${fact}`).toBe(true);
    }
  });
  it('says which page each rule is from, and draws only what it can', () => {
    for (const r of ALL) {
      expect(pageOf(r).url, r.n).toMatch(/^https:\/\/www\.charitysoftball\.co\.uk\/page\//);
      if (r.picture) expect(pictureNames).toContain(r.picture);
    }
    expect(JSON.stringify(rulebook)).not.toContain('\u2014');
  });
  it('can be searched by word or by number', () => {
    const found = (q: string) => search(q).map((x) => x.rule.n);
    expect(found('slide')).toContain('3.6.15 (sliding)');
    expect(found('steal')).toContain('3.6.2');
    expect(found('Bunt!')).toContain('3.4.6');
    expect(found('foul two strikes')).toContain('3.7.1');
    expect(found('3.4.1')).toEqual(['3.4.1', '3.4.10', '3.4.11']);
    expect(found('goalposts')).toEqual([]);
    expect(found('  ')).toEqual([]);
  });
});
describe('the rule behind a play', () => {
  const play = (result: string, more: object = {}) => ({ result, runs: [], outs: [], ...more });
  it('is offered only when a rule decided it', () => {
    expect(reasonFor(play('strikeout'), 'foul')).toBe('foulOut');
    expect(reasonFor(play('strikeout'), 'swingingStrike')).toBeNull();
    expect(reasonFor(play('walk'), 'ball')).toBeNull();
    expect(reasonFor(play('walk', { runs: ['a'] }), 'ball')).toBe('forcedHome');
    expect(reasonFor(play('fieldersChoice', { outs: [{ how: 'forceOut' }] }), 'inPlay')).toBe('runOut');
    expect(reasonFor(play('single', { outs: [{ how: 'runOut' }] }), 'inPlay')).toBe('runOut');
    expect(reasonFor(play('caught', { foul: true, outs: [{ how: 'caught' }] }), 'foul', true)).toBe('foulCaught');
    expect(reasonFor(play('caught', { outs: [{ how: 'caught' }] }), 'inPlay', true)).toBe('goBack');
    expect(reasonFor(play('caught', { outs: [{ how: 'caught' }] }), 'inPlay')).toBeNull();
    expect(reasonFor(play('single'), 'inPlay')).toBeNull();
  });
  it('is in the book, and has something to say', () => {
    for (const [reason, n] of Object.entries(RULE_FOR)) {
      expect(ruleBy(n), reason).toBeTruthy();
      expect(text.rules.why[reason as keyof typeof RULE_FOR]).toBeTruthy();
    }
  });
});
