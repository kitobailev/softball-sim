import data from '../../data/rulebook.json';

export interface Rule {
  /** The league's own number. */
  n: string;
  page: string;
  text: string;
  points?: string[];
  also?: string;
  /** Where this game differs, or leaves something out. */
  game?: string;
  picture?: string;
  /** Other words someone might look for. */
  find?: string;
  /** What a question or a call may rely on. */
  facts?: Record<string, string | number | boolean>;
  /** Where the same fact is in rules.json. */
  from?: Record<string, string[]>;
}
export interface Section {
  id: string;
  name: string;
  rules: Rule[];
}
export const rulebook = data;
export const SECTIONS = data.sections as Section[];
const ALL = SECTIONS.flatMap((s) => s.rules.map((rule) => ({ rule, section: s })));
export const ruleBy = (n: string) => ALL.find((x) => x.rule.n === n) ?? null;
export const pageOf = (rule: Rule) => data.pages.find((p) => p.id === rule.page)!;

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9.]+/g, ' ').trim();
const words = ALL.map(({ rule: r, section }) => plain([r.n, section.name, r.text, ...(r.points ?? []), r.also, r.game, r.find].filter(Boolean).join(' ')));
/** Every rule with all of these words in it. A number on its own finds that rule and those under it. */
export function search(typed: string) {
  const wanted = plain(typed);
  if (!wanted) return [];
  if (/^\d[\d.]*$/.test(wanted) && wanted.includes('.')) return ALL.filter(({ rule }) => rule.n.startsWith(wanted));
  return ALL.filter((_, i) => wanted.split(' ').every((w) => ` ${words[i]}`.includes(` ${w}`)));
}

/** What a finished at bat can turn on. Each is worth a link to its rule, once a match. */
export type Reason = 'foulOut' | 'forcedHome' | 'extra' | 'runOut' | 'tagged';
export const RULE_FOR: Record<Reason, string> = { foulOut: '3.7.1', forcedHome: '3.4.3', extra: '3.2.4', runOut: '3.7.1', tagged: '3.7.1' };
export function reasonFor(entry: { result: string; runs: string[]; outs: { how: string }[] }, lastCall: string | null): Reason | null {
  if (entry.result === 'strikeout') return lastCall === 'foul' ? 'foulOut' : null;
  if (entry.result === 'walk') return entry.runs.length ? 'forcedHome' : null;
  if (entry.outs.some((o) => o.how === 'tagged')) return 'tagged';
  return entry.outs.some((o) => o.how === 'forceOut') ? 'runOut' : null;
}
