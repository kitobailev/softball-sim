import basemakers from '../../data/basemakers-reports.json';
import data from '../../data/reports.json';
import general from '../../data/general.json';
import rules from '../../data/rules.json';
import { matchTuning, PARKS } from './config';
import { DEFAULT_TEAM, hasKaraoke } from './edition';
import { titleOf } from './karaoke';
import { eventBy } from './events';
import { matchFacts, ordinal, ourSide, spelled, type Facts, type MatchFacts, type Moment } from './facts';
import type { MatchState } from './match';
import type { Block, Report } from './reportStyles';
import { createRng, type Rng } from './rng';
import { venueFor, type Competition, type Fixture } from './season';
import { AFTER, choosePictures, type Shot } from './shots';
import { arcOf, leadOf, runsOf, say, scoreOf, standOf, type Arc, type Half, type Play } from './story';

/** Which report each line was last used in, so the next one can say something else. */
export type Recent = Record<string, number>;
/** How our matches before this one went, oldest first. */
export type Form = { competition: Competition; result: 'won' | 'lost' | 'drew' }[];
export const formOf = (matches: { match: MatchState; fixture: Fixture }[]): Form => matches.map(({ match, fixture }) => {
  const { won, lost } = matchFacts(match, fixture).match;
  return { competition: fixture.competition, result: won ? 'won' : lost ? 'lost' : 'drew' };
});
/** Everything known about a match, ready to be written up. */
interface Known extends MatchFacts {
  arc: Arc;
  shots: Shot[];
}

type Part = {
  heading?: string;
  say?: string;
  as?: 'strap' | 'small' | 'verse';
  take?: number;
  again?: string;
  /** Several pools, one after another in the same paragraph. */
  run?: string[];
  /** The match itself, in order, as paragraphs or with a heading for each innings. */
  tell?: string;
  headed?: boolean;
  /** What settled it, the other big innings and anything odd that happened, told in the order they came. */
  moments?: string[];
  list?: string | string[];
  rows?: string | string[][];
  verse?: string[];
  panels?: number;
  adventure?: boolean;
  /** The next part of the running joke, if this report has one. */
  thread?: 1 | 2 | 3;
};

/** What only one team's edition says. The rest of an edition is in edition.ts, which opens with the game. This does not, as there is a lot of it. */
const OWN: Record<string, { words: Record<string, string>; threads: { id: string; for: string[] }[]; lines: Record<string, string[]>; scenes: Record<string, string> } | undefined> = { [DEFAULT_TEAM]: basemakers };

/** Everyone's lines, then any that belong to one team. */
const linesFor = (team: string): Record<string, string[]> => {
  const own = OWN[team]?.lines ?? {};
  const shared: Record<string, string[]> = data.lines;
  return Object.fromEntries([...new Set([...Object.keys(shared), ...Object.keys(own)])].map((pool) => [pool, [...(shared[pool] ?? []), ...(own[pool] ?? [])]]));
};
const parsed = (line: string) => {
  const [, needs = '', say] = /^(?:\[([^\]]*)\] )?([\s\S]*)$/.exec(line)!;
  return { needs: needs.split(' ').filter(Boolean), say };
};

/** Ways of saying part of a line: <one|another>. */
const EITHER = /<([^<>]*)>/g;
/** The one that has gone longest without being used, or any of those that never have been. */
const longestAgo = <T>(list: T[], key: (x: T) => string, recent: Recent, rng: Rng): T | undefined =>
  list.map((x) => ({ x, last: recent[key(x)] ?? 0, luck: rng.next() })).sort((a, b) => a.last - b.last || a.luck - b.luck)[0]?.x;

/** Fills in a line, or gives null if it mentions anything that did not happen. choose picks between the ways of saying part of it, out of those that are true. */
export function fill(line: string, facts: Facts, choose: (able: number[], place: number) => number = (able) => able[0]): string | null {
  const { needs, say: written } = parsed(line);
  let place = 0;
  const say = written.replace(EITHER, (_, ways: string) => {
    const all = ways.split('|');
    const able = all.flatMap((way, i) => ([...way.matchAll(/\{([\w-]+)/g)].every(([, key]) => key in facts) ? [i] : []));
    return all[able.length ? choose(able, place) : 0] + (place++, '');
  });
  for (const need of needs) if (need.startsWith('!') ? need.slice(1) in facts : !(need in facts)) return null;
  let missing = false;
  const out = say.replace(/\{([\w-]+)(?:#([^#}]*)#([^}]*))?\}/g, (_, key: string, one?: string, many?: string) => {
    const value = facts[key];
    if (value === undefined || value === true) missing = true;
    if (one === 'time' && (value === 1 || value === 2)) return value === 1 ? 'once' : 'twice';
    return one === undefined ? `${value}` : `${spelled(value as number)} ${value === 1 ? one : many}`;
  });
  return missing ? null : out.replace(/s's\b/g, "s'").replace(/\b([Aa]) (?=(?:8\d*|11|18)\b)/g, '$1n ').replace(/(^|[.!?] |\n)([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase());
}

export const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean);
const opening = (sentence: string, words = 1) => sentence.toLowerCase().replace(/[^\w' -]/g, '').split(' ').slice(0, words).join(' ');
/** How a sentence ends, whatever the numbers in it. */
const ending = (sentence: string) => sentence.toLowerCase().replace(/\d+-\d+/g, '#').replace(/[^\w'# -]/g, '').split(' ').slice(-2).join(' ');

class Writer {
  private said = new Map<string, string>();
  private openings = new Map<string, number>();
  private before = '';
  private readonly salt: number;
  constructor(
    readonly rng: Rng,
    readonly recent: Recent,
    readonly issue: number,
    readonly team: string,
  ) {
    this.lines = linesFor(team);
    this.salt = Math.floor(rng.next() * 2 ** 31);
  }
  readonly lines: Record<string, string[]>;
  /**
   * Picks what to say next. It prefers lines nobody has read lately, lines that say more about this match, and
   * lines that do not start or finish the way the sentence before did. Never the same one twice in a report, unless often is set.
   */
  say(pool: string, facts: Facts, take = 1, often = false, wanted?: (line: string) => boolean): string[] {
    const { weights: w } = data.tuning;
    const usable = this.lines[pool].map((line, i) => ({ id: `${pool}#${i}`, line, text: fill(line, facts, this.way(`${pool}#${i}`)) })).filter((x): x is typeof x & { text: string } => x.text !== null && (often || this.recent[x.id] !== this.issue));
    const score = ({ id, line, text }: (typeof usable)[number]) => {
      const [first] = sentencesOf(text);
      const ago = id in this.recent ? this.issue - this.recent[id] : Infinity;
      return (
        this.rng.next() * w.chance + (ago ? w.recent / (Math.log2(ago) + 1) : w.again) - parsed(line).needs.length * w.detail +
        (this.before && !often ? (opening(first) === opening(this.before) ? w.sameStart : 0) + (this.openings.get(opening(first, 2)) ?? 0) * w.sameWords + (ending(first) === ending(this.before) ? w.sameEnd : 0) : 0)
      );
    };
    const best = usable.map((x) => ({ ...x, score: score(x) })).sort((a, b) => a.score - b.score).filter((x, i) => (wanted ? wanted(x.text) : i < take)).slice(0, take);
    return best.map(({ id, line, text }) => {
      this.used(id, line, facts);
      this.said.set(pool, text);
      if (!often) for (const s of sentencesOf(text)) {
        this.openings.set(opening(s, 2), (this.openings.get(opening(s, 2)) ?? 0) + 1);
        this.before = s;
      }
      return text;
    });
  }
  /** The way of saying part of a line that has gone longest without being used. If several never have been, it could be any of them. */
  private way = (id: string) => (able: number[], place: number): number => {
    const last = able.map((i) => this.recent[`${id}.${place}.${i}`] ?? 0);
    const oldest = Math.min(...last);
    const open = able.filter((_, i) => last[i] === oldest);
    return open.length < 2 ? open[0] : open[Math.floor(createRng([...id].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 0x01000193), this.salt + place)).next() * open.length)];
  };
  again = (pool: string) => this.said.get(pool)!;
  /** A line with its own place outside the pools, such as a scene. */
  one(id: string, line: string, facts: Facts): string {
    const text = fill(line, facts, this.way(id))!;
    this.used(id, line, facts);
    return text;
  }
  /** Remembers which way each part of a line was said. */
  private used(id: string, line: string, facts: Facts) {
    this.recent[id] = this.issue;
    fill(line, facts, (able, place) => {
      const way = this.way(id)(able, place);
      this.recent[`${id}.${place}.${way}`] = this.issue;
      return way;
    });
  }
  /** One play, as part of a sentence. */
  phrase = (p: Play, form: 'past' | 'now' | 'noun', ours: boolean) => lower(this.say(`play.${p.kind}.${form}`, { ...p.facts, [ours ? 'ours' : 'theirs']: true }, 1, true)[0], p.facts);
}
/** Back to a small letter, unless it starts with a name. */
const lower = (text: string, facts: Facts) => (Object.values(facts).some((v) => typeof v === 'string' && /^[A-Z]/.test(v) && text.startsWith(v)) ? text : text.replace(/^./, (c) => c.toLowerCase()));

/** Writes a report. recent is updated with the lines that were used. */
export function writeReport(s: MatchState, format: string, o: { fixture?: Fixture; form?: Form; recent?: Recent; seed?: number } = {}): Report {
  const team = s.teams[ourSide(s)].id;
  const recent = o.recent ?? {};
  const issue = Math.max(0, ...Object.values(recent)) + 1;
  const w = new Writer(createRng(o.seed ?? s.rng), recent, issue, team);
  const arc = arcOf(s);
  const all: Known = { ...matchFacts(s, o.fixture), arc, shots: choosePictures(s, arc) };
  const facts = all.match;
  Object.assign(facts, arc.facts, settingOf(s, o.fixture), singingAfter(s), sumsOf(facts, w), Object.fromEntries(s.teams[ourSide(s)].batting.map((id) => [`with-${id}`, true as const])), o.fixture && meaningOf(o.fixture, facts, o.form), general.reports, OWN[team]?.words);
  if (facts.champions) for (const shot of all.shots) if (shot.type === 'team') shot.type = 'cup';
  if (arc.decider) Object.assign(facts, momentOf(arc, s), { decided: w.phrase(arc.decider, 'past', arc.turn.ours), decidedBy: w.phrase(arc.decider, 'noun', arc.turn.ours) });
  if (arc.also) {
    const { also, turn } = arc;
    const best = [...also.plays].sort((a, b) => b.weight - a.weight)[0];
    Object.assign(facts, { [also.ours ? 'alsoOurs' : 'alsoTheirs']: true, [also.from < turn.from ? 'alsoBefore' : 'alsoAfter']: true, also: w.phrase(best, 'past', also.ours), alsoNth: ordinal(also.inning), alsoRuns: runsOf(also.runs), alsoTo: standOf(also.after), alsoScore: scoreOf(also.after), ...(also.inning === 1 && { alsoFirst: true }) });
  }
  const [title] = w.say(`${format === 'epic-email' ? 'email' : format}.title`, facts);
  const plans = data.formats[format as keyof typeof data.formats] as Part[][];
  const plan = longestAgo([...plans.keys()], (i) => `plan.${format}#${i}`, recent, w.rng)!;
  recent[`plan.${format}#${plan}`] = issue;
  // Something small that keeps coming back. Only one that can be seen through to the end is started.
  const able = [...data.threads, ...(OWN[team]?.threads ?? [])].filter((t) => t.for.includes(format) && [1, 2, 3].every((n) => (w.lines[`thread.${t.id}.${n}`] ?? []).some((line) => fill(line, facts) !== null)));
  const thread = longestAgo(able, (t) => `thread.${t.id}`, recent, w.rng)?.id;
  if (thread && plans[plan].some((p) => p.thread)) recent[`thread.${thread}`] = issue;
  const blocks = plans[plan].map((p) => (p.thread ? (thread ? { say: `thread.${thread}.${p.thread}` } : {}) : p)).filter((p) => Object.keys(p).length).flatMap((part) => {
    const made = write(part, w, all, s);
    const heading = made.length && part.heading && w.one(`heading.${part.heading}`, part.heading, facts);
    return heading ? [{ kind: 'heading', text: heading } as Placed, ...made] : made;
  });
  return { format, title, blocks: [...illustrate(blocks, format, w, all, s), ...encore(s)] };
}
/** A last line about a turn at the karaoke that went down well. It can be added to a report that was written before anyone got to the pub. */
export function encore(s: MatchState): Block[] {
  const song = s.sang && titleOf(s.sang);
  if (!song) return [];
  const lines = linesFor(s.teams[ourSide(s)].id)['karaoke.encore'].map((line) => fill(line, { song })!);
  return [{ kind: 'small', text: lines[Math.floor(createRng(s.rng ^ 0x2b7d).next() * lines.length)] }];
}

/** The play that settled it, for telling slowly. */
function momentOf({ decider, turn }: Arc, s: MatchState): Facts {
  const { b, in: on, hit, feet, homeRun, single } = decider!.facts;
  const outs = s.log.slice(turn.from, decider!.at).reduce((n, e) => n + (e.result === 'strikeout' ? 1 : e.outs.length), 0);
  const standAfter = (plays: Play[]) => {
    const stand: [number, number] = [...turn.before];
    stand[turn.ours ? 0 : 1] += plays.reduce((n, p) => n + (p.facts.runs as number), 0);
    return standOf(stand);
  };
  return { dBy: b, dOuts: ['nobody out', 'one out', 'two out'][outs] ?? 'two out', dFrom: standAfter(turn.plays.filter((p) => p.at < decider!.at)), dStand: standAfter(turn.plays.filter((p) => p.at <= decider!.at)), ...(on && { dIn: on }), ...(hit && { dHit: hit, dHits: true }), ...(feet && !single && { dFeet: feet }), ...(homeRun && { dBeamer: true }), ...((decider!.facts.runs as number) > 1 && { dMany: true }) };
}

/** Sums anyone can check: how far a ball went in buses, and how far we ran to score. */
function sumsOf({ longFeet, ourScore }: Facts, w: Writer): Facts {
  const lap = matchTuning.running.basePath * 4;
  const miles = ((ourScore as number) * lap) / 5280;
  const trip = data.trips.find((t) => miles >= t.miles);
  const many = (u: (typeof data.lengths)[number]) => Math.round((longFeet as number) / u.feet);
  const length = longFeet && longestAgo(data.lengths.filter((u) => many(u) > 1 && many(u) <= 20), (u) => `length.${u.many}`, w.recent, w.rng);
  if (length) w.recent[`length.${length.many}`] = w.issue;
  return { lap, ...(trip && { trip: trip.say }), ...(length && { inLengths: `${say(many(length))} ${length.many}${length.how ?? ''}`, aLength: `${length.one} is about ${length.feet} feet`, lengths: length.many }) };
}

/** Now and then there is something to say about the singing afterwards. The same match always says the same. */
const singingAfter = (s: MatchState): Facts => (hasKaraoke(s.teams[ourSide(s)].id, s.venue) && createRng(s.rng ^ 0x51f6).next() < data.tuning.karaoke ? { karaoke: true } : {});
/** Where a match was played and what for. */
function settingOf(s: MatchState, fixture?: Fixture): Facts {
  const venue = PARKS.find((p) => p.id === s.venue)!.name;
  if (!fixture) return { where: `at ${venue}`, occasion: 'a one-off match', oneOff: true };
  const { competition, stage } = fixture;
  if (competition === 'friendly' || competition === 'league') return { where: `in ${competition === 'friendly' ? 'a friendly' : 'the league'} at ${venue}` };
  const cup = data.cups[competition];
  const { round } = data.rounds[stage as keyof typeof data.rounds];
  return { where: `in ${stage === 'final' ? `the ${cup} final` : `the ${round} of the ${cup}`} at ${venue}`, cup, round: `the ${round}` };
}
/** What the result does for our season. Only what is certain from this match and the ones before it. */
function meaningOf({ competition, stage }: Fixture, { won, drew }: Facts, form?: Form): Facts {
  if (competition === 'friendly') return { friendly: true };
  if (competition === 'league') {
    const round = Number(stage.slice(5));
    const left = rules.season.leagueMatchesPerTeam - round;
    const f: Facts = { ...(left && { leagueLeft: left }), [round === rules.season.leagueMatchesPerTeam ? 'leagueLast' : 'leagueMid']: true };
    if (round === 1) f.leagueFirst = true;
    const league = form?.filter((x) => x.competition === 'league');
    // Someone who has claimed a win without playing has a match missing, so then nothing is said.
    if (league?.length !== round - 1) return f;
    const wins = league.filter((x) => x.result === 'won').length + (won ? 1 : 0);
    if (wins) f.leagueWins = wins;
    else if (!drew) f.noWins = true;
    if (wins === 1 && won) f.firstWin = true;
    if (wins > 1) f[wins === round ? 'allWins' : 'manyWins'] = true;
    return Object.assign(f, { leaguePlayed: spelled(round), wins: spelled(wins) });
  }
  if (stage === 'final') return { [won ? 'champions' : 'runnersUp']: true };
  const { rounds } = rules.knockouts;
  if (won) {
    const next = rounds[rounds.indexOf(stage) + 1] as keyof typeof data.rounds;
    return next === 'final' ? { toFinal: true, finalVenue: PARKS.find((p) => p.id === venueFor('final'))!.name } : { through: true, nextRound: `the ${data.rounds[next].round}` };
  }
  const again = competition === 'cup' && rounds[rounds.indexOf(stage) + 1] === rules.knockouts.bluestepCup.startsAt;
  return again ? { secondChance: true, second: data.cups.bluestepCup } : { out: true };
}

/** A block, and how far through the log it takes the story. */
type Placed = Block & { from?: number; upTo?: number };
const texts = (kind: 'text' | 'strap' | 'small' | 'verse', lines: string[]): Placed[] => lines.map((text) => ({ kind, text }));

function write(part: Part, w: Writer, all: Known, s: MatchState): Placed[] {
  const facts = all.match;
  if (part.tell) return tell(part.tell, !!part.headed, w, all, s);
  if (part.moments) {
    const { arc } = all;
    const [turn, also, event] = part.moments;
    const at = (pool: string, from: number, upTo: number) => w.say(pool, facts).map((text): Placed => ({ kind: 'text', text, from, upTo }));
    const start = (inning: number) => arc.halves.find((h) => h.inning === inning)!.from;
    const events = event ? (s.events ?? []).filter((e) => e.inning) : [];
    // In order, so that nothing is said as if it came next when it did not
    const list = [{ pool: turn, from: start(arc.turn.inning), upTo: arc.turn.to }, ...(arc.also ? [{ pool: also, from: start(arc.also.inning), upTo: arc.also.to }] : []), ...events.map((e) => ({ pool: event, from: 0, upTo: Math.max(e.at, ...arc.halves.filter((h) => h.inning === e.inning).map((h) => h.to)) }))];
    return list.sort((a, b) => a.upTo - b.upTo).flatMap(({ pool, from, upTo }) => at(pool, from, upTo));
  }
  if (part.run) {
    const text = part.run.flatMap((p) => w.say(p, facts)).join(' ');
    return text ? texts(part.as ?? 'text', [text]) : [];
  }
  if (part.say) return texts(part.as ?? 'text', w.say(part.say, facts, part.take));
  if (part.again) return texts('verse', [w.again(part.again)]);
  if (part.verse) return texts('verse', [part.verse.flatMap((p) => w.say(p, facts)).join('\n')]);
  if (part.list) {
    // Nobody is on the same list twice
    const names = new Set<string>();
    const about = (line: string) => line.split(/[ ,:]/)[0];
    const items = Array.isArray(part.list) ? part.list.flatMap((p) => {
      const said = w.say(p, facts, 1, false, (line) => !names.has(about(line)));
      for (const line of said) if (Object.values(s.teams).some((t) => Object.values(t.players).some((x) => x.name.split(' ')[0] === about(line)))) names.add(about(line));
      return said;
    }) : w.say(part.list, facts, part.take);
    return items.length ? [{ kind: 'list', items }] : [];
  }
  if (part.rows) {
    if (typeof part.rows === 'string' && part.rows !== 'goals') {
      const rows = w.say(part.rows, facts, part.take).map((text) => text.split('|') as [string, string]);
      return rows.length ? [{ kind: 'rows', rows }] : [];
    }
    const rows = (part.rows === 'goals' ? data.goals : (part.rows as string[][])).flatMap(([label, p]) => w.say(p, facts).map((text): [string, string] => [label, text]));
    return rows.length ? [{ kind: 'rows', rows }] : [];
  }
  if (part.panels) return comic(part.panels, w, all);
  return adventure(w, all);
}

/** What one side's turn at bat looked like, with its best plays put into words. */
function halfFacts(h: Half, w: Writer, form: 'past' | 'now', { match }: Known, end: number): Facts {
  const f: Facts = { ...h.facts };
  const byWeight = [...h.plays].sort((a, b) => b.weight - a.weight);
  if (byWeight[0]) Object.assign(f, { main: w.phrase(byWeight[0], form, h.ours), mainN: w.phrase(byWeight[0], 'noun', h.ours), hero: byWeight[0].facts.b });
  const pair = byWeight.slice(0, 2).sort((a, b) => a.at - b.at);
  if (pair.length > 1 && pair[0].facts.b !== pair[1].facts.b) Object.assign(f, { p1: w.phrase(pair[0], form, h.ours), p2: w.phrase(pair[1], form, h.ours) });
  // How the match ended is told on its own.
  const stop = h.stops.filter((p) => p.at !== end).sort((a, b) => b.weight - a.weight)[0];
  if (stop) Object.assign(f, { stop: w.phrase(stop, form, false), stopN: w.phrase(stop, 'noun', false) });
  for (const k of ['won', 'lost', 'drew', 'opponent', 'close'] as const) if (k in match) f[k] = match[k];
  return f;
}

/** The match in the order it happened. Innings where nothing changed are passed over quickly. */
function tell(style: string, headed: boolean, w: Writer, all: Known, s: MatchState): Placed[] {
  const { halves, turn, facts: arc } = all.arc;
  const form = data.present.includes(style) ? 'now' : 'past';
  const innings = [...new Set(halves.map((h) => h.inning))].map((n) => halves.filter((h) => h.inning === n));
  const spare = (f: Facts) => {
    const fresh = w.say(`${style}.spare`, f);
    return fresh.length ? fresh : w.say(`${style}.spare`, f, 1, true);
  };
  let just = '';
  const said = innings.map((pair, i): { text: string; upTo: number; quiet: boolean; name?: string } => {
    const n = i + 1;
    const final = i === innings.length - 1;
    const upTo = pair.at(-1)!.to;
    const [before, after] = [pair[0].before, pair.at(-1)!.after];
    const runs = pair.reduce((a, h) => a + h.runs, 0);
    const quiet = !!i && !final && runs <= data.tuning.quiet && !pair.includes(turn) && Math.sign(before[0] - before[1]) === Math.sign(after[0] - after[1]);
    const inning: Facts = { nth: ordinal(n), both: runsOf(runs), stand: standOf(after), score: scoreOf(after), lead: leadOf(after), [runs ? 'some' : 'none']: true, ...(before[0] - before[1] === after[0] - after[1] && { unmoved: true }), ...(just.includes(` ${leadOf(after)}`) && { known: true }) };
    // Told where they came, between one side batting and the other
    const happenings = (half: number) => (s.events ?? []).filter((e) => e.inning === n && (e.at <= pair[0].to || pair.length === 1 ? 0 : 1) === half).flatMap((e) => w.say(`${style}.event`, { ...all.match, [`event-${eventBy(e.event).id}`]: true, eventNth: ordinal(n) }));
    const lines = quiet ? w.say(`${style}.quiet`, inning) : pair.flatMap((h) => {
      const f = halfFacts(h, w, form, all, s.log.length - 1);
      // No need to give the score again when it was only just given
      if (!h.runs && [f.lead, f.stand, f.score].some((x) => just.includes(` ${x}`))) f.known = true;
      const settled = h === turn && arc.turned && !arc.settledLate && n > 1 ? w.say(`${style}.turn`, all.match) : [];
      const line = w.say(`${style}.half`, f);
      const told = line.length ? line : spare(f);
      const counted = told.some((x) => f.batters && x.toLowerCase().includes(`${f.batters}`));
      const detail = h === turn && h.ours && h.runs >= 4 && w.lines[`${style}.detail`] ? w.say(`${style}.detail`, f, 1, false, (x) => !counted || !x.toLowerCase().includes(`${f.batters}`)) : [];
      just = told.join(' ');
      // Every half is told, if only plainly
      return [...told, ...detail, ...(h.facts.called ? w.say(`${style}.called`, f) : []), ...settled, ...happenings(pair.indexOf(h))];
    });
    if (quiet) just = lines.join(' ');
    if (quiet) lines.push(...pair.flatMap((_, i) => happenings(i)));
    if (final) lines.push(...w.say(`${style}.end`, all.match));
    const name = headed ? w.say(`${style}.name`, { ...inning, ...nameFacts(pair, all) })[0] : undefined;
    return { text: lines.join(' '), upTo, quiet, name };
  });
  if (headed) return said.flatMap(({ text, upTo, name }, i): Placed[] => [{ kind: 'heading', text: [`${ordinal(i + 1)} innings`, name].filter(Boolean).join(': ').replace(/^./, (c) => c.toUpperCase()) }, { kind: 'text', text, upTo }]);
  // The first and last innings stand alone, and those between go together until there is enough for a paragraph.
  const paragraphs: { text: string; upTo: number }[] = [];
  let room = false;
  said.forEach(({ text, upTo }, i) => {
    const last = i === said.length - 1;
    if (room && !last && paragraphs.length) Object.assign(paragraphs.at(-1)!, { text: `${paragraphs.at(-1)!.text} ${text}`, upTo });
    else paragraphs.push({ text, upTo });
    room = i > 0 && paragraphs.at(-1)!.text.length < data.tuning.paragraph;
  });
  return paragraphs.map((p) => ({ kind: 'text', ...p }));
}
function nameFacts(pair: Half[], { arc }: Known): Facts {
  const ours = pair.find((h) => h.ours);
  const theirs = pair.find((h) => !h.ours);
  const f: Facts = {};
  if (pair.includes(arc.turn) && arc.facts.turned) f[arc.turn.ours ? 'weTurned' : 'theyTurned'] = true;
  if (ours && ours.runs >= 5) f.ourBig = true;
  if (theirs && theirs.runs >= 5) f.theirBig = true;
  if (ours && !ours.runs) f.ourBlank = true;
  if (theirs && !theirs.runs) f.theirBlank = true;
  if (ours && theirs && ours.runs === theirs.runs) f.even = true;
  if (pair.length === 1) f.half = true;
  return f;
}

/** Puts a picture at the top with the score under it, and the others where the story gets to them. */
function illustrate(blocks: Placed[], format: string, w: Writer, all: Known, s: MatchState): Block[] {
  const us = ourSide(s);
  const innings = Math.max(s.line[0].length, s.line[1].length);
  const line = (side: number) => Array.from({ length: innings }, (_, i) => s.line[side][i] ?? null);
  const score: Block = { kind: 'score', teams: [s.teams[us].name, s.teams[1 - us].name], line: [line(us), line(1 - us)] };
  const picture = (shot: Shot): Block => ({ kind: 'picture', shot, caption: captionOf(shot, w, all) });
  const plain = (b: Placed): Block => {
    const { from, upTo, ...rest } = b;
    return rest as Block;
  };
  // A comic is all pictures already, and an adventure must not give the ending away.
  if (format === 'comic') return blocks.map(plain);
  if (format === 'adventure') return blocks.map(plain);
  const [lead, ...others] = all.shots;
  const rest = others.filter((x) => x.at < AFTER);
  const out: Block[] = [...(lead ? [picture(lead)] : []), score];
  // Each goes under the part of the story it belongs to. If nothing is said about it, it waits until the match has been told.
  const parts = blocks.flatMap((b, i) => (b.upTo === undefined ? [] : [i]));
  const under = new Map<number, Shot[]>();
  [...rest].sort((x, y) => x.at - y.at).forEach((shot, n) => {
    const spread = blocks.findIndex((b, i) => b.kind !== 'heading' && blocks[i + 1]?.kind !== 'list' && i >= Math.floor((blocks.length * (n + 1)) / (rest.length + 1)));
    const part = parts.find((i) => blocks[i].upTo! >= shot.at) ?? parts.at(-1)!;
    // Before the part about a later innings, not after it
    const early = shot.at < (blocks[part]?.from ?? 0) && part > 1 && blocks[part - 1].kind === 'text';
    const at = parts.length ? (early ? part - 1 : part) : spread < 0 ? blocks.length - 1 : spread;
    under.set(at, [...(under.get(at) ?? []), shot]);
  });
  // The team photo belongs at the end.
  return [...out, ...blocks.flatMap((b, i) => [plain(b), ...(under.get(i) ?? []).map(picture)]), ...others.filter((x) => x.at >= AFTER).map(picture)];
}
/** Adds the last line about the karaoke to a report that was written before anyone got to the pub. */
export function withEncore(report: Report, s: MatchState): Report {
  const song = s.sang && titleOf(s.sang);
  if (!song || report.blocks.some((b) => b.kind === 'small' && b.text.includes(song))) return report;
  return { ...report, blocks: [...report.blocks, ...encore(s)] };
}
/** Pictures and a line score for a report written before there were any. Anything newer is left as it is. */
export function illustrated(report: Report, s: MatchState): Report {
  if (['comic', 'adventure'].includes(report.format) || report.blocks.some((b) => b.kind === 'picture' || b.kind === 'score')) return report;
  const arc = arcOf(s);
  const all: Known = { ...matchFacts(s), arc, shots: choosePictures(s, arc) };
  const w = new Writer(createRng(s.rng), {}, 1, s.teams[ourSide(s)].id);
  return { ...report, blocks: illustrate(report.blocks, report.format, w, all, s) };
}
/** What a picture shows, and nothing more. */
export function captionOf(shot: Shot, w: Pick<Writer, 'say'>, { match, arc }: Pick<Known, 'match' | 'arc'>): string {
  const half = arc.halves.find((h) => shot.at >= h.from && shot.at <= h.to);
  return w.say(`caption.${shot.type}`, { ...match, ...shot.facts, ...(Number(shot.facts.feet) >= data.tuning.farHit && { far: true as const }), ...(half && { nth: ordinal(half.inning) }) }, 1, true)[0];
}

const momentFacts = (m: Moment, { arc }: Known): Facts => {
  const h = arc.halves.find((x) => m.at >= x.from && m.at <= x.to)!;
  return { nth: ordinal(m.inning), who: m.who, stand: standOf(h.after), from: standOf(h.before), r: runsOf(m.runs), ...(m.other && { other: m.other }), ...(m.feet && { feet: m.feet }), ...(h.runs && { innRuns: runsOf(h.runs) }), ...(m.runs > 1 && { many: true }) };
};
/** The best moments that can be told, a different sort each time for as long as there are any, in the order they happened. */
function pickMoments(all: Known, count: number, line: (type: Moment['type']) => string): Moment[] {
  const able = all.moments.filter((m) => fill(line(m.type), momentFacts(m, all)) !== null);
  const kind = (m: Moment) => (m.type === 'slam' ? 'beamer' : m.type);
  const first = able.filter((m, i) => able.findIndex((x) => kind(x) === kind(m)) === i);
  return [...first, ...able.filter((m) => !first.includes(m))].slice(0, count).sort((a, b) => a.at - b.at);
}
function comic(count: number, w: Writer, all: Known): Block[] {
  const best = pickMoments(all, count - 1, (type) => data.moments[type].caption);
  const panels = best.map((m, i): Block => ({ kind: 'picture', shot: { type: m.type === 'slam' || m.type === 'beamer' ? 'hit' : m.type, at: m.at, frame: best.slice(0, i).some((x) => ['slam', 'beamer'].includes(x.type)) ? 'wide' : 'close', facts: { who: m.who } }, caption: w.one(`moment.${m.type}`, data.moments[m.type].caption, momentFacts(m, all)) }));
  const spare = w.say('comic.fill', all.match, count - 1 - best.length).map((caption, i): Block => ({ kind: 'picture', shot: { type: 'team', at: i, frame: 'wide', facts: {} }, caption }));
  return [...spare, ...panels, { kind: 'picture', shot: { type: all.match.champions ? 'cup' : 'team', at: AFTER, frame: 'wide', facts: {} }, caption: w.say('comic.last', all.match)[0] }];
}
function adventure(w: Writer, all: Known): Block[] {
  const people = pickMoments(all, 3, (type) => data.moments[type].scene).map((m) => {
    const t = data.moments[m.type];
    const say = (part: string, line: string) => w.one(`moment.${m.type}.${part}`, line, momentFacts(m, all));
    return { who: m.who, scene: say('scene', OWN[w.team]?.scenes[m.type] ?? t.scene), choices: t.choices.map(([label, text, ending], i) => ({ label: say(`${i}`, label), text: say(`${i}.then`, text), ending: ending as 'true' | 'back' | 'bad' })) };
  });
  return [{ kind: 'adventure', intro: w.say('adventure.intro', all.match)[0], people, end: w.say('adventure.end', all.match)[0] }];
}

export const lineNames = (team: string) => Object.entries(linesFor(team)).flatMap(([pool, lines]) => lines.map((line, i) => ({ id: `${pool}#${i}`, line })));
