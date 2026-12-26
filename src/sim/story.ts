import text from '../../data/reports.json';
import { listed, ordinal, ourSide, spelled, type Facts, outName } from './facts';
import type { LogEntry, MatchState } from './match';

/**
 * What happened in a match, in the order it happened, and what it added up to. Reports are written from this, so
 * that they follow the match instead of listing things about it. Nothing here is guessed: it is all counted from the log.
 */
export interface Play {
  /** Which line in data/reports.json says it: play.<kind> */
  kind: string;
  facts: Facts;
  at: number;
  weight: number;
}
/** One side's turn to bat. */
export interface Half {
  inning: number;
  ours: boolean;
  runs: number;
  /** Runs each before and after, ours first. */
  before: [number, number];
  after: [number, number];
  facts: Facts;
  /** What brought the runs in, in order, and what our fielders did. */
  plays: Play[];
  stops: Play[];
  /** First and last place in the log. */
  from: number;
  to: number;
}
export type Shape = 'landslide' | 'comeback' | 'late' | 'held' | 'seesaw' | 'tight' | 'steady' | 'heavy' | 'blown' | 'short' | 'caught' | 'pegged' | 'level';
export interface Arc {
  shape: Shape;
  halves: Half[];
  /** The half innings that settled it, and the play in it that did. */
  turn: Half;
  decider: Play | null;
  /** The next biggest innings by either side, if there was another worth telling. */
  also: Half | null;
  /** True for the whole match. */
  facts: Facts;
}

const { shapes } = text.tuning;
const HITS = ['single', 'double', 'triple', 'homeRun'];
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const TEENS = ['eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
/** Numbers as people write them in a story. */
export const say = (n: number) => TEENS[n - 11] ?? spelled(n);
export const runsOf = (n: number) => `${say(n)} ${n === 1 ? 'run' : 'runs'}`;
/** Just the numbers, for a sentence about the match. Only a team can be "6-2 up". */
export const scoreOf = (after: [number, number]) => `${Math.max(...after)}-${Math.min(...after)}`;
/** Such as '8-5 up', always with the bigger number first. */
export const standOf = ([us, them]: [number, number]) => (us === them ? `level at ${us}-${them}` : us > them ? `${us}-${them} up` : `${them}-${us} down`);
/** The same without the score, such as 'four runs ahead'. */
export const leadOf = ([us, them]: [number, number]) => (us === them ? 'level' : `${runsOf(Math.abs(us - them))} ${us > them ? 'ahead' : 'behind'}`);
const gap = ([us, them]: [number, number]) => us - them;

export function arcOf(s: MatchState): Arc {
  const us = ourSide(s);
  const name = (id: string) => (s.teams[us].players[id] ?? s.teams[1 - us].players[id]).name;
  const called = (inning: number, half: 0 | 1) => (s.endedEarly ?? []).some((e) => e.inning === inning && e.half === half);
  const innings = Math.max(s.line[0].length, s.line[1].length);
  const halves: Half[] = [];
  const score: [number, number] = [0, 0];
  for (let inning = 1; inning <= innings; inning++) for (const half of [0, 1] as const) {
    if (s.line[half][inning - 1] === undefined) continue;
    const log = s.log.map((e, at) => ({ e, at })).filter(({ e }) => e.inning === inning && e.half === half);
    const ours = half === us;
    const runs = s.line[half][inning - 1];
    const before: [number, number] = [...score];
    score[ours ? 0 : 1] += runs;
    halves.push({
      inning, ours, runs, before, after: [...score], from: log[0]?.at ?? 0, to: log.at(-1)?.at ?? 0,
      plays: log.flatMap(({ e, at }) => scoring(e, at, ours, name) ?? []),
      stops: ours ? [] : log.flatMap(({ e, at }) => stopping(e, at, name) ?? []),
      facts: {},
    });
  }
  for (const h of halves) {
    if (halves.every((x) => x === h || x.ours !== h.ours || x.runs < h.runs)) h.facts[h.ours ? 'ourBest' : 'theirBest'] = true;
    if (halves.every((x) => x === h || x.runs < h.runs)) h.facts.nightBest = true;
  }
  const last = halves.at(-1)!;
  halves.forEach((h, i) => describe(h, halves[i - 1], h === last, i, called(h.inning, h.ours ? us : (1 - us) as 0 | 1), s.log));

  const end = gap(last.after);
  const way = Math.sign(end);
  // The last time the lead changed hands, the match was settled. For a draw, whatever made it level.
  const turned = [...halves].reverse().find((h) => (way ? Math.sign(gap(h.before)) !== way && Math.sign(gap(h.after)) === way : gap(h.before) !== 0 && gap(h.after) === 0));
  const theirs = way >= 0 ? halves.filter((h) => h.ours) : halves.filter((h) => !h.ours);
  const biggest = [...theirs].sort((a, b) => b.runs - a.runs)[0];
  // Taking the lead at the start settles nothing if the other side stay in touch or it gets much bigger later.
  const turn = !turned || (turned.inning === 1 && innings > 1 && biggest.runs > 2) ? biggest : turned;
  const decider = settledBy(turn, way, turn === turned);

  const also = halves.filter((h) => h !== turn && h.runs >= 3).sort((a, b) => b.runs - a.runs)[0] ?? null;

  const gaps = halves.map((h) => gap(h.after));
  const [most, least] = [Math.max(0, ...gaps), Math.min(0, ...gaps)];
  const changes = halves.filter((h) => Math.sign(gap(h.after)) !== 0 && [...halves.slice(0, halves.indexOf(h))].reverse().map((x) => Math.sign(gap(x.after))).find(Boolean) === -Math.sign(gap(h.after))).length;
  const settledLate = !!turned && turned.inning === innings;
  const shape = ((): Shape => {
    if (!end) return changes >= shapes.changes ? 'seesaw' : -least >= shapes.gap ? 'caught' : most >= shapes.gap ? 'pegged' : 'level';
    const [behind, ahead] = way > 0 ? [-least, most] : [most, -least];
    const by = Math.abs(end);
    if (by >= shapes.landslide) return way > 0 ? 'landslide' : 'heavy';
    if (behind >= shapes.gap) return way > 0 ? 'comeback' : 'blown';
    if (settledLate) return 'late';
    if (ahead >= shapes.gap + by && by <= shapes.close) return way > 0 ? 'held' : 'short';
    if (changes >= shapes.changes) return 'seesaw';
    return by <= shapes.close ? 'tight' : 'steady';
  })();

  const f: Facts = { [`shape-${shape}`]: true, final: `${Math.max(...last.after)}-${Math.min(...last.after)}`, innings: spelled(innings) };
  const peak = halves[gaps.indexOf(most)];
  const low = halves[gaps.indexOf(least)];
  if (most) Object.assign(f, { bestLead: say(most), bestLeadNth: ordinal(peak.inning) });
  if (least) Object.assign(f, { worst: say(-least), worstNth: ordinal(low.inning) });
  if (end) f.by = runsOf(Math.abs(end));
  if (Math.abs(end) === 1) f.byOne = true;
  // When it stopped being a contest
  const over = end ? halves.findIndex((_, i) => gaps.slice(i).every((g) => g * way >= shapes.over)) : -1;
  if (over >= 0 && halves[over].inning < innings) f.overNth = ordinal(halves[over].inning);
  Object.assign(f, { turnNth: ordinal(turn.inning), turnRuns: runsOf(turn.runs), turnFrom: standOf(turn.before), turnTo: standOf(turn.after), [turn.ours ? 'turnOurs' : 'turnTheirs']: true });
  if (turn === turned) f.turned = true;
  if (least && low.inning === turn.inning) f.worstSame = true;
  if (settledLate) f.settledLate = true;
  if (turn.inning === 1) f.turnFirst = true;
  const first = halves.filter((h) => h.inning === 1).at(-1)!;
  f.openStand = standOf(first.after);
  if (gap(first.after) > 0) f.openAhead = true;
  const beforeLast = [...halves].reverse().find((h) => h.inning === innings - 1);
  if (beforeLast) {
    f.lastStand = standOf(beforeLast.after);
    if (beforeLast.after.join() === last.after.join()) f.lastQuiet = true;
    if (Math.abs(gap(beforeLast.after)) <= shapes.close + 1) f.lastNear = true;
  }

  // How it finished
  const e = s.log.at(-1);
  const finish = !e ? 'none' : last.ours ? (e.runs.length && end > 0 ? 'weWonIt' : 'weBatted') : e.runs.length && end < 0 ? 'theyWonIt' : 'theyBatted';
  f[`end-${finish}`] = true;
  if (s.line[1].length < s.line[0].length) f[us === 1 ? 'end-weDidNotNeedTo' : 'end-theyDidNotNeedTo'] = true;
  if (e && !called(last.inning, last.ours ? us : (1 - us) as 0 | 1)) {
    if (e.result === 'caught') f.endCatch = true;
    if (e.result === 'strikeout') f.endStrikeout = true;
    if (!last.ours && e.fielder && e.outs.length) f.endBy = name(e.fielder);
    if (!last.ours && e.result === 'strikeout') f.endBy = name(e.pitcher);
    if (last.facts.left) f.endLeft = last.facts.left;
  }
  return { shape, halves, turn, decider, also, facts: f };
}

/** The play that put someone ahead for good, or else the biggest of the innings. */
function settledBy(h: Half, way: number, settled: boolean): Play | null {
  if (settled) {
    let [a, b] = h.before;
    for (const p of h.plays) {
      if (h.ours) a += p.facts.runs as number;
      else b += p.facts.runs as number;
      if (Math.sign(a - b) === way) return p;
    }
  }
  return [...h.plays].sort((x, y) => y.weight - x.weight)[0] ?? null;
}

/** Something that brought runs in. */
function scoring(e: LogEntry, at: number, ours: boolean, name: (id: string) => string): Play | null {
  if (!e.runs.length) return null;
  const others = e.runs.filter((id) => id !== e.batter);
  const round = others.length < e.runs.length;
  const n = e.runs.length;
  // Their runners are strangers to whoever is reading, so they are only counted.
  const who = others.length ? (ours && others.length < 3 ? listed(others.map(name)) : others.length === 1 ? 'a runner' : `${spelled(others.length)} runners`) : undefined;
  const facts: Facts = { b: e.outs.length ? outName(e.batter, name) : name(e.batter), runs: n, ...(who && { in: who }), ...(e.feet && { feet: e.feet }), ...((e.feet ?? 0) >= text.tuning.farHit && { far: true as const }) };
  const kind = e.result === 'homeRun' ? (n === 4 ? 'slam' : n > 1 ? 'beamer' : 'solo')
    : HITS.includes(e.result) ? (n === 3 ? 'clear' : 'hit')
    : e.result === 'walk' ? 'walk'
    : e.result === 'error' ? (round ? (who ? 'roundIn' : 'round') : 'error')
    : e.result === 'caught' ? 'fly' : 'ground';
  if (HITS.includes(e.result)) Object.assign(facts, { hit: text.hits[e.result as 'single'], [e.result]: true });
  return { kind, facts, at, weight: n * 10 + (e.result === 'homeRun' ? 6 : HITS.includes(e.result) ? 3 : 0) + (e.feet ?? 0) / 60 };
}
/** Something one of our fielders did. */
function stopping(e: LogEntry, at: number, name: (id: string) => string): Play | null {
  if (e.result === 'strikeout') return { kind: 'strikeout', facts: { f: name(e.pitcher), b: outName(e.batter, name) }, at, weight: 4 };
  if (!e.fielder || !e.outs.length) return null;
  const facts: Facts = { f: name(e.fielder), b: outName(e.batter, name), ...(e.feet && { feet: e.feet }) };
  if (e.outs.length > 1) return { kind: 'double', facts, at, weight: 14 };
  if (e.result !== 'caught') return null;
  const deep = (e.feet ?? 0) >= text.tuning.deepCatch;
  return { kind: deep ? 'deep' : 'catch', facts, at, weight: deep ? 8 + (e.feet ?? 0) / 60 : 3 };
}

/** What may be said about half an innings, coming after the one before. */
function describe(h: Half, prev: Half | undefined, last: boolean, i: number, called: boolean, log: LogEntry[]) {
  const f = h.facts;
  const { runs, ours } = h;
  const [was, now] = [gap(h.before), gap(h.after)].map((g) => (ours ? g : -g));
  const isNew = prev?.inning !== h.inning;
  Object.assign(f, { [ours ? 'ours' : 'theirs']: true, r: runsOf(runs), rw: say(runs), stand: standOf(h.after), lead: leadOf(h.after), score: scoreOf(h.after), [runs === 0 ? 'blank' : runs === 1 ? 'one' : runs < 5 ? 'few' : 'big']: true });
  if (runs > 1) f.some = true;
  if (was) f.wasBy = say(Math.abs(was));
  if (now) f.by = say(Math.abs(now));
  if (Math.abs(now) === 1) f.byOne = true;
  // Only the first half of an innings says which one it is.
  if (isNew) Object.assign(f, { new: true, nth: ordinal(h.inning) });
  else f.same = true;
  f.inNth = ordinal(h.inning);
  if (i === 0) f.opening = true;
  if (h.inning === 1) f.firstInnings = true;
  if (last) f.last = true;
  if (called) f.called = true;
  // From whoever is batting: where it left them
  f[was < 0 ? (now < 0 ? (runs ? 'closer' : 'stuck') : now ? 'ahead' : 'levels') : was === 0 ? (now ? 'ahead' : 'still') : runs ? 'pull' : 'waste'] = true;
  if (was < 0 && now > 0) f.passed = true;
  if (now < 0 && -now <= 2) f.near = true;
  if (Math.abs(now) <= 4) f.touch = true;
  if (now <= -6) f.far = true;
  if (now >= 6) f.clear = true;
  if (was < 6) f.wasOpen = true;
  if (prev && prev.runs >= 3 && prev.ours !== ours) f.reply = true;
  if (prev && prev.runs === 0) f.afterNothing = true;
  const batted = log.slice(h.from, h.to + 1);
  const outs = sum(batted.map((e) => e.outs.length)) + batted.filter((e) => e.result === 'strikeout').length;
  const left = batted.length - runs - outs;
  if (left > 0 && !last) f.left = spelled(left);
  if (left > 0 && last && outs >= 3) f.left = spelled(left);
  const hits = batted.filter((e) => HITS.includes(e.result)).length;
  if (hits > 1) f.hits = say(hits);
  if (batted.length >= 9) f.batters = say(batted.length);
  const drops = batted.filter((e) => e.result === 'error').length;
  if (drops) Object.assign(f, { drops, [drops > 1 ? 'manyDrops' : 'oneDrop']: true });
}
