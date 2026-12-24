import data from '../../data/rule-questions.json';
import { mix } from './pub';
import { ruleBy, SECTIONS, type Rule } from './rulebook';

/** A play to draw. Bases are 0 (home), 1, 2, 3 and 4 (home again), and 1.5 is halfway from first to second. */
export interface Drawing {
  /** Who is on base when the ball is hit. */
  on?: number[];
  /** Who runs where. */
  run?: [number, number][];
  /** Where the ball goes, from the bat. */
  hit?: [number, number][];
  /** Where the ball is thrown. */
  thrown?: [[number, number] | number, [number, number] | number];
  /** Anyone in the field who matters. */
  field?: [number, number][];
  /** Colours in fair and foul. */
  fair?: boolean;
  /** Shows the safety bases. */
  safety?: boolean;
  /** Plays it once, instead of showing where everyone starts. */
  moving?: boolean;
}
export interface RuleQuestion {
  id: string;
  /** The rule it is about, and the one fact there that the answer rests on. */
  rule: string;
  fact: string;
  is: string | number | boolean;
  /** How hard it is, for one the captain asks. */
  level?: number;
  ask: string;
  /** The right answer comes first. */
  answers: string[];
  why: string;
  play?: Drawing;
}
/** One as it is asked, with the answers in any order. */
export interface Asked extends Omit<RuleQuestion, 'answers'> {
  answers: string[];
  right: string;
}
export const RULE_QUESTIONS = data.questions as unknown as RuleQuestion[];
export const PLAYS = RULE_QUESTIONS.filter((q) => q.play);
export const ruleOf = (q: { rule: string }): Rule => ruleBy(q.rule)!.rule;
export const sectionOf = (q: { rule: string }) => ruleBy(q.rule)!.section.id;
export const asked = (q: RuleQuestion, seed: number): Asked => ({ ...q, answers: mix(q.answers, seed), right: q.answers[0] });

/** Plays for the captain to ask about: ones not seen yet, and as near as there are to the right level. */
export function playsFor(level: number, n: number, seen: string[], seed: number): Asked[] {
  const fresh = mix(PLAYS.filter((q) => !seen.includes(q.id)), seed);
  const far = (q: RuleQuestion) => Math.abs(q.level! - level);
  return fresh.sort((a, b) => far(a) - far(b)).slice(0, n).map((q, i) => asked(q, seed ^ Math.imul(i + 1, 0x9e3779b1)));
}

/** Three about one section, for a test or a round at the pub. */
export const sectionTest = (section: string, seed: number, n = 3): Asked[] =>
  mix(RULE_QUESTIONS.filter((q) => sectionOf(q) === section), seed).slice(0, n).map((q, i) => asked(q, seed ^ Math.imul(i + 1, 0x9e3779b1)));
/** What the next rules round is about: the sections still to be got right, in turn, and then any of them. */
export function roundTonight(done: string[], evening: number): string {
  const left = SECTIONS.map((s) => s.id).filter((id) => !done.includes(id));
  const list = left.length ? left : SECTIONS.map((s) => s.id);
  return list[evening % list.length];
}
export const knowsThemAll = (done: string[]) => SECTIONS.every((s) => done.includes(s.id));
