import text from '../../data/text.json';
import { matchTuning, PARKS } from './config';
import { eventBy } from './events';
import type { LogEntry, MatchState } from './match';
import { snackBy } from './prep';
import { visitorOf } from './team';
import { matchStage, venueFor, type Fixture } from './season';

/**
 * What a match report may say. Everything here is counted from the match log, and anything that did not
 * happen is left out altogether. A line in data/reports.json can only be used if every fact it mentions is here.
 */
export type Facts = Record<string, string | number | true>;
export interface Moment {
  type: 'slam' | 'beamer' | 'double' | 'catch' | 'drop' | 'strikeout';
  inning: number;
  /** One of ours. */
  who: string;
  /** One of theirs, if they were part of it. */
  other?: string;
  feet?: number;
  runs: number;
  /** Place in the log. */
  at: number;
}
export interface InningFacts {
  number: number;
  facts: Facts;
}
export interface MatchFacts {
  match: Facts;
  innings: InningFacts[];
  /** Our best moments, biggest first. */
  moments: Moment[];
}

/** How to name someone of theirs who has just been out. A real person is never the one a report laughs at, so they are not named. */
export const outName = (id: string, name: (id: string) => string) => (visitorOf(id) ? 'their batter' : name(id));
export const ordinal = (n: number) => ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'][n] ?? `${n}th`;
export const listed = (all: string[]) => (all.length < 2 ? (all[0] ?? '') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);
const HITS = ['single', 'double', 'triple', 'homeRun'];
const BASES: Record<string, number> = { single: 1, double: 2, triple: 3, homeRun: 4 };
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const tally = (ids: string[]) => {
  const all = new Map<string, number>();
  for (const id of ids) all.set(id, (all.get(id) ?? 0) + 1);
  return [...all].sort((a, b) => b[1] - a[1]);
};
const mostRuns = (a: LogEntry, b: LogEntry) => b.runs.length - a.runs.length || (b.feet ?? 0) - (a.feet ?? 0);
const furthest = (a: LogEntry, b: LogEntry) => (b.feet ?? 0) - (a.feet ?? 0);
const caught = (e: LogEntry) => e.result === 'caught' && !!e.fielder;

/** Whichever side the person's team is. A match without them is told from the first team's side. */
export const ourSide = (s: MatchState): 0 | 1 => s.user ?? 0;

/** Whoever did most for one side, or no one if nothing happened. */
export const mvpOf = (s: MatchState, side: 0 | 1): string | undefined => mostUseful(s, side)[0];
/** Everyone who did something for one side, most useful first. */
export function mostUseful(s: MatchState, side: 0 | 1): string[] {
  if (s.judging !== 'byPosition') return mostUsefulBefore(s, side);
  const { base, walk, battedIn, scored, out, strikeout, usual } = matchTuning.mvp;
  const [batting, fielding] = [new Map<string, number>(), new Map<string, number>()];
  const add = (to: Map<string, number>, id: string, n: number) => to.set(id, (to.get(id) ?? 0) + n);
  const pitched = new Set<string>();
  for (const e of s.log) {
    if (e.half === side) {
      add(batting, e.batter, (BASES[e.result] ?? 0) * base + (e.result === 'walk' ? walk : 0) + e.runs.length * battedIn);
      for (const id of e.runs) add(batting, id, scored);
    } else {
      pitched.add(e.pitcher);
      if (e.fielder) add(fielding, e.fielder, e.outs.length * out);
      if (e.result === 'strikeout') add(fielding, e.pitcher, strikeout);
    }
  }
  // Pitchers and most of the infield always have plenty to do. What counts is doing more than is usual there.
  const where = Object.entries(s.teams[side].fielding);
  const expected = (id: string) => (usual as Record<string, number>)[pitched.has(id) ? 'P' : (where.find(([, who]) => who === id)?.[0] ?? '')] ?? 0;
  const score = new Map(batting);
  for (const [id, n] of fielding) add(score, id, Math.max(0, n - expected(id)));
  return [...score].sort((x, y) => y[1] - x[1]).map(([id]) => id);
}
/** How it was done at first. Kept only so that matches saved then still have the same MVP. Never change it. */
function mostUsefulBefore(s: MatchState, side: 0 | 1): string[] {
  const score = new Map<string, number>();
  const add = (id: string, n: number) => score.set(id, (score.get(id) ?? 0) + n);
  for (const e of s.log) {
    if (e.half === side) {
      add(e.batter, (BASES[e.result] ?? 0) + (e.result === 'walk' ? 0.5 : 0) + e.runs.length);
      for (const id of e.runs) add(id, 0.5);
    } else {
      if (e.fielder) add(e.fielder, e.outs.length * 1.5);
      if (e.result === 'strikeout') add(e.pitcher, 1.5);
    }
  }
  return [...score].sort((x, y) => y[1] - x[1]).map(([id]) => id);
}

export function matchFacts(s: MatchState, fixture?: Fixture): MatchFacts {
  const us = ourSide(s);
  const them = us === 0 ? 1 : 0;
  const name = (id: string) => (s.teams[us].players[id] ?? s.teams[them].players[id]).name;
  const [ours, theirs] = [sum(s.line[us]), sum(s.line[them])];

  /** The things worth a mention in some part of a match. */
  const highlights = (log: LogEntry[]): Facts => {
    const f: Facts = {};
    const bat = log.filter((e) => e.half === us);
    const field = log.filter((e) => e.half === them);
    const hits = bat.filter((e) => HITS.includes(e.result));
    const beamers = bat.filter((e) => e.result === 'homeRun');
    if (hits.length) f.hits = hits.length;
    if (beamers.length) {
      const by = tally(beamers.map((e) => e.batter));
      f.beamerCount = beamers.length;
      f.beamers = listed(by.map(([id, n]) => (n > 1 ? `${name(id)} (${n})` : name(id))));
      f.beamerBy = name(by[0][0]);
      const big = [...beamers].sort(furthest)[0];
      f.farBeamerBy = name(big.batter);
      f.beamerFeet = big.feet!;
      // Some are run all the way round rather than hit over everyone.
      if (beamers.every((e) => e.feet! >= matchTuning.reports.deepFeet)) f.deep = true;
      if (beamers.length === 1) f.oneBeamer = true;
      else f.manyBeamers = true;
    }
    const slam = beamers.find((e) => e.runs.length === 4);
    if (slam) Object.assign(f, { slammer: name(slam.batter), slamNth: ordinal(slam.inning) });
    const long = [...hits].sort(furthest)[0];
    if (long?.feet && long.feet >= matchTuning.reports.longFeet) Object.assign(f, { longHitter: name(long.batter), longFeet: long.feet });
    const timely = [...bat].filter((e) => e.result !== 'homeRun' && HITS.includes(e.result) && e.runs.length > 1).sort(mostRuns)[0];
    if (timely) Object.assign(f, { timelyBy: name(timely.batter), timelyRuns: timely.runs.length, timelyHit: timely.result, timelyNth: ordinal(timely.inning) });
    const walks = bat.filter((e) => e.result === 'walk');
    if (walks.length) {
      const [[id, n]] = tally(walks.map((e) => e.batter));
      f.walks = walks.length;
      if (n > 1) Object.assign(f, { walker: name(id), walkerCount: n });
    }
    const catches = field.filter(caught);
    if (catches.length) {
      const best = [...catches].sort(furthest)[0];
      Object.assign(f, { catches: catches.length, ...(catches.length === 1 && { oneCatch: true as const }), catcher: name(best.fielder!), caught: outName(best.batter, name), catchNth: ordinal(best.inning) });
      if (best.feet) f.catchFeet = best.feet;
      const [[id, n]] = tally(catches.map((e) => e.fielder!));
      if (n > 1) Object.assign(f, { safeHands: name(id), safeCatches: n });
    }
    const drops = field.filter((e) => e.result === 'error' && e.fielder);
    if (drops.length) Object.assign(f, { drops: drops.length, dropper: name(drops[0].fielder!), dropNth: ordinal(drops[0].inning) });
    const gifts = bat.filter((e) => e.result === 'error');
    if (gifts.length) Object.assign(f, { gifts: gifts.length, gifted: name(gifts[0].batter) });
    const doubles = field.filter((e) => e.outs.length > 1);
    if (doubles.length) {
      f.doubles = doubles.length;
      f.doubleNth = ordinal(doubles[0].inning);
      if (doubles[0].fielder) f.doubleBy = name(doubles[0].fielder);
    }
    const strikeouts = field.filter((e) => e.result === 'strikeout');
    if (strikeouts.length) {
      const [[id, n]] = tally(strikeouts.map((e) => e.pitcher));
      Object.assign(f, { strikeouts: n, pitcher: name(id), ...(n > 1 && { manyStrikeouts: true }) });
    }
    const theirBeamers = field.filter((e) => e.result === 'homeRun');
    if (theirBeamers.length) Object.assign(f, { theirBeamers: theirBeamers.length, ...(!visitorOf(theirBeamers[0].batter) && { theirBeamerBy: name(theirBeamers[0].batter) }) });
    return f;
  };

  const f = highlights(s.log);
  Object.assign(f, { team: s.teams[us].name, opponent: s.teams[them].name, ourScore: ours, theirScore: theirs, score: `${Math.max(ours, theirs)} to ${Math.min(ours, theirs)}`, [ours > theirs ? 'won' : ours < theirs ? 'lost' : 'drew']: true });
  Object.assign(f, { venue: PARKS.find((p) => p.id === s.venue)!.name, ground: text.reportGround[s.ground as keyof typeof text.reportGround], [`ground-${s.ground}`]: true, runs: ours + theirs, turns: s.log.length });
  const margin = Math.abs(ours - theirs);
  if (margin) f.margin = margin;
  if (margin && margin <= 3) f.close = true;
  if (margin >= 12) f.landslide = true;
  if (fixture) {
    f.occasion = occasion(fixture);
    f[matchStage(fixture) === 'league' ? 'notCup' : 'knockout'] = true;
    if (fixture.stage === 'final') f.isFinal = true;
    if (venueFor(fixture.stage) !== s.venue) throw new Error('That match was not played there');
  }

  const began = s.events ?? [];
  for (const h of began.filter((h) => !h.inning)) f[`event-${eventBy(h.event).id}`] = true;
  const stopped = began.find((h) => h.inning);
  if (stopped) Object.assign(f, { [`event-${eventBy(stopped.event).id}`]: true, eventNth: ordinal(stopped.inning) });

  const snack = snackBy(s.snack);
  if (snack) Object.assign(f, { snack: snack.the, lastSnack: snack.last, [`snack-${snack.kind}`]: true, ...(snack.extra && { favourite: true }) });

  // Innings
  const line = (side: 0 | 1, i: number) => s.line[side][i] ?? 0;
  const played = Math.max(s.line[0].length, s.line[1].length);
  const best = [...s.line[us].keys()].sort((a, b) => line(us, b) - line(us, a))[0];
  if (line(us, best) >= 4) Object.assign(f, { bestNth: ordinal(best + 1), bestRuns: line(us, best) });
  const worst = [...s.line[them].keys()].sort((a, b) => line(them, b) - line(them, a))[0];
  if (line(them, worst) >= 4) Object.assign(f, { theirBestNth: ordinal(worst + 1), theirBestRuns: line(them, worst) });
  // Reports kept from before innings could be ended early have no such list.
  const called = (s.endedEarly ?? []).filter((e) => e.half === us).map((e) => e.inning);
  if (called.length) f.calledNth = ordinal(called[0]);
  // No runs by choice is not the same as no runs.
  const quiet = s.line[us].findIndex((runs, i) => runs === 0 && !called.includes(i + 1));
  if (quiet >= 0) f.quietNth = ordinal(quiet + 1);
  // The last half innings can stop early, so only count those that ran to three outs.
  const shut = [...s.line[them].keys()].filter((i) => line(them, i) === 0);
  if (shut.length) Object.assign(f, { shutouts: shut.length, shutNth: ordinal(shut[0] + 1) });
  let behind = 0;
  let [a, b] = [0, 0];
  const innings = Array.from({ length: played }, (_, i): InningFacts => {
    for (const side of [0, 1] as const) {
      if (side === us) a += line(us, i);
      else b += line(them, i);
      behind = Math.max(behind, b - a);
    }
    const inn = highlights(s.log.filter((e) => e.inning === i + 1));
    Object.assign(inn, { nth: ordinal(i + 1), us: line(us, i), them: line(them, i), soFar: `${a} to ${b}` });
    if (s.line[us][i] === undefined) inn.notNeeded = true;
    else if (called.includes(i + 1)) inn.called = true;
    else if (line(us, i) === 0) inn.blank = true;
    if (line(us, i) >= 6) inn.big = true;
    if (line(them, i) === 0) inn.shut = true;
    if (line(them, i) >= 6) inn.rough = true;
    if (line(us, i) > line(them, i)) inn.better = true;
    if (line(us, i) < line(them, i)) inn.worse = true;
    if (i === played - 1) inn.last = true;
    if (a === b) inn.level = true;
    return { number: i + 1, facts: inn };
  });
  if (f.won && behind >= 3) f.behind = behind;
  const last = s.log.at(-1);
  if (f.won && us === 1 && last?.half === 1 && last.runs.length) f.finisher = name(last.batter);

  // People
  const worth = (side: 0 | 1) => mvpOf(s, side);
  const did = (id: string) => {
    const at = s.log.filter((e) => e.batter === id);
    const made = s.log.filter((e) => caught(e) && e.fielder === id).length;
    const outs = s.log.filter((e) => e.result === 'strikeout' && e.pitcher === id).length;
    const fielded = sum(s.log.filter((e) => e.fielder === id && !caught(e)).map((e) => e.outs.length));
    const n = (v: number, one: string, many: string) => (v ? [`${spelled(v)} ${v === 1 ? one : many}`] : []);
    const hits = at.filter((e) => HITS.includes(e.result)).length;
    const batted = sum(at.map((e) => e.runs.length));
    return { hits, batted, words: listed([...n(hits, 'hit', 'hits'), ...n(batted, 'run batted in', 'runs batted in'), ...n(made, 'catch', 'catches'), ...n(fielded, 'out in the field', 'outs in the field'), ...n(outs, 'strikeout', 'strikeouts')]) };
  };
  const mvp = worth(us);
  if (mvp) {
    const d = did(mvp);
    f.mvp = name(mvp);
    if (d.words) f.mvpDid = d.words;
    if (d.hits) f.mvpHits = d.hits;
    if (d.batted) f.mvpRuns = d.batted;
  }
  const second = mostUseful(s, us)[1];
  const secondDid = second && did(second).words;
  if (second && secondDid) Object.assign(f, { next: name(second), nextDid: secondDid });
  const rival = worth(them);
  const rivalDid = rival && did(rival);
  if (rival && rivalDid && rivalDid.words) {
    f.theirMvp = name(rival);
    f.theirMvpDid = rivalDid.words;
  }
  const home = tally(s.log.filter((e) => e.half === us).flatMap((e) => e.runs))[0];
  if (home && home[1] > 1) Object.assign(f, { scorer: name(home[0]), scored: home[1] });

  return { match: f, innings, moments: moments(s, us, name) };
}

function occasion({ competition, stage }: Fixture) {
  if (competition === 'friendly') return 'a friendly';
  if (competition === 'league') return `round ${stage.slice(5)} of the league`;
  const cup = text.season.competitions[competition];
  return `the ${cup} ${text.reportRounds[stage as keyof typeof text.reportRounds]}`;
}

/** Our best moments, one for each person at most, so a comic or an adventure has a proper cast. */
function moments(s: MatchState, us: 0 | 1, name: (id: string) => string): Moment[] {
  const all: (Moment & { weight: number })[] = [];
  s.log.forEach((e, at) => {
    const base = { inning: e.inning, feet: e.feet, runs: e.runs.length, at };
    if (e.half === us) {
      if (e.result === 'homeRun') all.push({ ...base, type: e.runs.length === 4 ? 'slam' : 'beamer', who: name(e.batter), weight: 6 + e.runs.length * 2 });
      return;
    }
    if (!e.fielder && e.result !== 'strikeout') return;
    if (e.outs.length > 1) all.push({ ...base, type: 'double', who: name(e.fielder!), other: outName(e.batter, name), weight: 11 });
    else if (caught(e)) all.push({ ...base, type: 'catch', who: name(e.fielder!), other: outName(e.batter, name), weight: 3 + (e.feet ?? 0) / 40 });
    else if (e.result === 'error') all.push({ ...base, type: 'drop', who: name(e.fielder!), other: outName(e.batter, name), weight: 5 });
    else if (e.result === 'strikeout') all.push({ ...base, type: 'strikeout', who: name(e.pitcher), other: outName(e.batter, name), weight: 2 });
  });
  const seen = new Set<string>();
  return all.sort((x, y) => y.weight - x.weight || x.at - y.at).filter((m) => !seen.has(m.who) && seen.add(m.who)).map(({ weight, ...m }) => m);
}

export const spelled = (n: number) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ?? `${n}`;
