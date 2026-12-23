import formatData from '../../data/report-formats.json';
import data from '../../data/reports.json';
import general from '../../data/general.json';
import { editionOf } from './edition';
import { listed, matchFacts, ordinal, ourSide, spelled, type Facts, type MatchFacts, type Moment } from './facts';
import type { MatchState } from './match';
import { createRng, type Rng } from './rng';
import type { Fixture } from './season';

export type Block =
  | { kind: 'heading' | 'text' | 'strap' | 'small' | 'verse'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'rows'; rows: [string, string][] }
  | { kind: 'talk'; lines: { who: 'q' | 'a'; text: string }[] }
  | { kind: 'panel'; moment: Moment['type'] | 'end' | 'scene'; who?: string; shout: string; caption: string }
  | { kind: 'adventure'; intro: string; people: { who: string; scene: string; choices: { label: string; text: string; ending: 'true' | 'back' | 'bad' }[] }[]; end: string };
/** Finished text, kept as written. Changing the lines later never rewrites an old report. */
export interface Report {
  format: string;
  title: string;
  blocks: Block[];
}
/** Which report each line was last used in, so the next one can say something else. */
export type Recent = Record<string, number>;

export const FORMATS = formatData.formats;
export type Format = (typeof FORMATS)[number];
/** Everyone's lines, then any that belong to one team. */
const linesFor = (team: string): Record<string, string[]> => {
  const own = editionOf(team)?.reports.lines ?? {};
  return Object.fromEntries(Object.entries(data.lines).map(([pool, lines]) => [pool, [...lines, ...(own[pool] ?? [])]]));
};
type Part = {
  heading?: string;
  say?: string;
  as?: 'strap' | 'small' | 'verse';
  take?: number;
  again?: string;
  list?: string | string[];
  rows?: string | string[][];
  innings?: string[];
  interview?: string[][];
  letter?: string[];
  verse?: string[];
  panels?: number;
  adventure?: boolean;
};

/** Fills in a line, or gives null if it mentions anything that did not happen. */
export function fill(line: string, facts: Facts): string | null {
  const [, needs = '', say] = /^(?:\[([^\]]*)\] )?([\s\S]*)$/.exec(line)!;
  for (const need of needs.split(' ').filter(Boolean)) if (need.startsWith('!') ? need.slice(1) in facts : !(need in facts)) return null;
  let missing = false;
  const out = say.replace(/\{([\w-]+)(?:#([^#}]*)#([^}]*))?\}/g, (_, key: string, one?: string, many?: string) => {
    const value = facts[key];
    if (value === undefined || value === true) missing = true;
    return one === undefined ? `${value}` : `${spelled(value as number)} ${value === 1 ? one : many}`;
  });
  return missing ? null : out.replace(/(^|[.!?:] |\n)([a-z])/g, (all, before: string, letter: string, at: number) => (before.startsWith(':') ? all : at === 0 || before ? before + letter.toUpperCase() : all));
}

class Writer {
  private said = new Map<string, string>();
  constructor(
    private readonly rng: Rng,
    private readonly recent: Recent,
    private readonly issue: number,
    readonly team: string,
  ) {
    this.lines = linesFor(team);
  }
  readonly lines: Record<string, string[]>;
  /** Picks lines nobody has read lately, and never the same one twice in a report. */
  say(pool: string, facts: Facts, take = 1): string[] {
    const usable = this.lines[pool]
      .map((line, i) => ({ id: `${pool}#${i}`, text: fill(line, facts), order: this.rng.next() }))
      .filter((x): x is typeof x & { text: string } => x.text !== null && this.recent[x.id] !== this.issue)
      .sort((a, b) => (this.recent[a.id] ?? -1) - (this.recent[b.id] ?? -1) || a.order - b.order);
    return usable.slice(0, take).map(({ id, text }) => {
      this.recent[id] = this.issue;
      this.said.set(pool, text);
      return text;
    });
  }
  again = (pool: string) => this.said.get(pool)!;
}

/** Writes a report. recent is updated with the lines that were used. */
export function writeReport(s: MatchState, format: string, o: { fixture?: Fixture; recent?: Recent; seed?: number } = {}): Report {
  const team = s.teams[ourSide(s)].id;
  const recent = o.recent ?? {};
  const issue = Math.max(0, ...Object.values(recent)) + 1;
  const w = new Writer(createRng(o.seed ?? s.rng), recent, issue, team);
  const all = matchFacts(s, o.fixture);
  const facts = all.match;
  facts.wonLine = data.wonLine[facts.won ? 'won' : facts.lost ? 'lost' : 'drew'];
  // A match with no fixture is just a match.
  facts.occasion ??= 'a one-off match';
  Object.assign(facts, general.reports, editionOf(team)?.reports.words);
  const pool = `${format === 'epic-email' ? 'email' : format}.title`;
  const blocks = (data.formats[format as keyof typeof data.formats] as Part[]).flatMap((part) => {
    const made = write(part, w, all);
    const heading = part.heading && fill(part.heading, facts);
    return made.length && heading ? [{ kind: 'heading', text: heading } as Block, ...made] : made;
  });
  return { format, title: w.say(pool, facts)[0], blocks };
}

function write(part: Part, w: Writer, all: MatchFacts): Block[] {
  const facts = all.match;
  const texts = (kind: 'text' | 'strap' | 'small' | 'verse', lines: string[]): Block[] => lines.map((text) => ({ kind, text }));
  if (part.say) return texts(part.as ?? 'text', w.say(part.say, facts, part.take));
  if (part.again) return texts('verse', [w.again(part.again)]);
  if (part.verse) return texts('verse', [part.verse.flatMap((p) => w.say(p, facts)).join('\n')]);
  if (part.list) {
    const items = Array.isArray(part.list) ? part.list.flatMap((p) => w.say(p, facts)) : w.say(part.list, facts, part.take);
    return items.length ? [{ kind: 'list', items }] : [];
  }
  if (part.rows) {
    const rows = (part.rows === 'goals' ? data.goals : (part.rows as string[][])).flatMap(([label, p]) => w.say(p, facts).map((text): [string, string] => [label, text]));
    return rows.length ? [{ kind: 'rows', rows }] : [];
  }
  if (part.interview) return [{ kind: 'talk', lines: part.interview.flatMap(([q, a]) => [{ who: 'q' as const, text: w.say(q, facts)[0] }, { who: 'a' as const, text: w.say(a, facts)[0] }]) }];
  if (part.letter) {
    // Each letter has its own answer, in the same place in the list.
    const [ask, reply] = part.letter;
    const question = w.say(ask, facts)[0];
    return [{ kind: 'talk', lines: [{ who: 'q', text: question }, { who: 'a', text: w.lines[reply][w.lines[ask].findIndex((line) => fill(line, facts) === question)] }] }];
  }
  if (part.innings) {
    const pools = part.innings;
    return all.innings.flatMap(({ number, facts: f }): Block[] => {
      const [score] = w.say('innings.score', f).concat(fill(w.lines['innings.score'][number % 3], f) ?? []);
      const events = pools.flatMap((p) => w.say(p, f));
      return [{ kind: 'heading', text: [`${ordinal(number)} innings`, ...w.say('innings.name', f)].join(': ').replace(/^./, (c) => c.toUpperCase()) }, { kind: 'text', text: [score, ...events].filter(Boolean).join(' ') }];
    });
  }
  if (part.panels) return comic(part.panels, w, all);
  return adventure(w, all);
}

const momentFacts = (m: Moment): Facts => ({ nth: ordinal(m.inning), who: m.who, ...(m.other && { other: m.other }), ...(m.feet && { feet: m.feet }) });
const usable = (m: Moment) => {
  const t = data.moments[m.type];
  return [t.scene, t.caption, ...t.choices.map((c) => c[1])].every((line) => fill(line, momentFacts(m)) !== null);
};
function comic(count: number, w: Writer, all: MatchFacts): Block[] {
  const best = all.moments.filter(usable).slice(0, count - 1).sort((a, b) => a.at - b.at);
  const panels = best.map((m): Block => ({ kind: 'panel', moment: m.type, who: m.who, shout: data.moments[m.type].shout, caption: fill(data.moments[m.type].caption, momentFacts(m))! }));
  const spare = w.say('comic.fill', all.match, count - 1 - best.length).map((caption): Block => ({ kind: 'panel', moment: 'scene', shout: '', caption }));
  const end: Block = { kind: 'panel', moment: 'end', who: all.match.mvp as string, shout: w.say('comic.lastShout', all.match)[0], caption: w.say('comic.last', all.match)[0] };
  return [...spare, ...panels, end];
}
function adventure(w: Writer, all: MatchFacts): Block[] {
  const people = all.moments.filter(usable).slice(0, 3).map((m) => {
    const t = data.moments[m.type];
    const say = (line: string) => fill(line, momentFacts(m))!;
    return { who: m.who, scene: say(editionOf(w.team)?.reports.scenes[m.type] ?? t.scene), choices: t.choices.map(([label, text, ending]) => ({ label, text: say(text), ending: ending as 'true' | 'back' | 'bad' })) };
  });
  return [{ kind: 'adventure', intro: w.say('adventure.intro', all.match)[0], people, end: w.say('adventure.end', all.match)[0] }];
}

/** The formats open once this many season matches have been played, and these rounds reached. */
export function unlockedBy(played: number, stages: string[]): string[] {
  return FORMATS.filter(({ unlock }) => unlock === 'start' || (unlock.startsWith('match') ? played >= Number(unlock.slice(5)) : stages.includes(unlock))).map((f) => f.id);
}
export const lineNames = (team: string) => Object.entries(linesFor(team)).flatMap(([pool, lines]) => lines.map((line, i) => ({ id: `${pool}#${i}`, line })));
export { listed };
