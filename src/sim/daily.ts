import data from '../../data/daily.json';
import { difficulty, matchTuning, PARKS } from './config';
import { Match, type MatchState } from './match';
import { createRng, shuffled, type Rng } from './rng';
import type { Target } from './pitch';
import { opposition, type TeamSheet } from './team';
import { teamBy, TEAMS } from './teams';

/**
 * One short situation a day, the same for everyone, worked out from nothing but the date in London.
 * win: runs needed before the last out. hold: a lead to keep. outs: so many of the next few batters to get out.
 */
export interface Situation {
  kind: 'win' | 'hold' | 'outs';
  /** Already out. */
  outs: number;
  /** Who is on, as first, second, third. */
  on: [0 | 1, 0 | 1, 0 | 1];
  /** Runs to win, the lead to hold, or how many to get out. */
  n: number;
  /** For outs: how many batters there are to do it in. */
  of?: number;
  /** Where in the batting order it starts. */
  spot: number;
}
export interface Daily {
  day: string;
  seed: number;
  situation: Situation;
  venue: string;
  opponent: string;
}
/** Each kind takes its turn. */
export const KINDS = ['win', 'hold', 'outs'] as const;
export const POOL = data.situations as unknown as Situation[];
const pools = KINDS.map((kind) => POOL.filter((s) => s.kind === kind));

/** The date in London, such as 2026-12-26, whatever the phone is set to. */
export const dayOf = (now: Date) => {
  const part = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map((p) => [p.type, p.value]));
  return `${part.year}-${part.month}-${part.day}`;
};
/** Days since a fixed one, so the day before is always one less. */
export const numberOf = (day: string) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${data.from}T00:00:00Z`)) / 86_400_000);
const wrap = (n: number, size: number) => ((n % size) + size) % size;
const hash = (...parts: number[]) => parts.reduce((h, n) => Math.imul(h ^ (n + 0x9e3779b9), 0x01000193) ^ (h >>> 13), 0x811c9dc5) >>> 0;

export function dailyFor(day: string): Daily {
  const n = numberOf(day);
  const pool = pools[wrap(n, KINDS.length)];
  // All of them come round before any comes back, in the same order each time so that two never fall close together
  const situation = shuffled(pool, data.seed)[wrap(Math.floor(n / KINDS.length), pool.length)];
  const seed = hash(data.seed, n);
  return { day, seed, situation, venue: PARKS[wrap(n, PARKS.length + 1) % PARKS.length].id, opponent: TEAMS[seed % TEAMS.length].id };
}
export const dailyLevel = () => difficulty(data.level);

/** Everything as it stands when they take over. */
export function dailyMatch(d: Daily, ours: TeamSheet): Match {
  const { situation: s } = d;
  const level = dailyLevel();
  const id = d.opponent === ours.id ? matchTuning.opponents.find((o) => o !== ours.id)! : d.opponent;
  const them = opposition(id, level.opponentBoost, 0, teamBy(matchTuning.opponents[0])!.strength);
  const user = s.kind === 'win' ? 1 : 0;
  const match = Match.create(user ? them : ours, user ? ours : them, d.seed, { user, difficulty: level.id, venue: d.venue, events: false });
  const { state } = match;
  const order = state.teams[1].batting;
  const at = s.spot % order.length;
  // Whoever is on got there by batting just before, the furthest round first
  let who = at - s.on.filter(Boolean).length + order.length;
  const bases: (string | null)[] = [null, null, null];
  for (const base of [2, 1, 0]) if (s.on[base]) bases[base] = order[who++ % order.length];
  const last = match.innings;
  // The one with a number of outs to get could be any innings, so it is one that nothing hangs on
  const inning = s.kind === 'outs' ? last - 1 : last;
  const rng = createRng(d.seed ^ 0x5c0e);
  const line = (n: number) => Array.from({ length: n }, () => Math.floor(rng.next() * 4));
  const [first, second] = [line(inning), [...line(inning - 1), 0]];
  const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
  const lead = s.kind === 'win' ? s.n - 1 : s.kind === 'hold' ? s.n : 0;
  const short = sum(second) + lead - sum(first);
  if (s.kind !== 'outs') (short > 0 ? first : second)[0] += Math.abs(short);
  Object.assign(state, { inning, half: 1, outs: s.outs, bases, line: [first, second], next: [0, at] });
  return new DailyMatch(state, d.seed);
}
/**
 * The other side's luck is dealt afresh for every pitch, so what one person did with the last one never changes what the next will be.
 * When we are pitching it depends on the pitch as well: the same one gets the same answer from anybody, and a different one is a
 * different story. Otherwise the date would decide whether their batters hit, and some days could not be done by anyone.
 * One that was put down part way through carries on from the same pitch.
 */
export class DailyMatch extends Match {
  private current: Rng = createRng(0);
  constructor(state: MatchState, private readonly seed: number) {
    super(state);
    // An at bat keeps hold of its luck, so what is inside it changes instead
    this.rng = { next: () => this.current.next(), range: (a, b) => this.current.range(a, b), gauss: (sd) => this.current.gauss(sd), state: () => this.current.state() };
  }
  private deal(thrown: Target | null = null) {
    const { log, count } = this.state;
    this.current = createRng(hash(this.seed, log.length, count.balls, count.strikes, ...(thrown ? [thrown.apex, thrown.x].map((v) => Math.round(v * 1000)) : [])));
  }
  override startAtBat() {
    this.deal();
    const atBat = super.startAtBat();
    atBat.onThrow = (target) => this.deal(target);
    return atBat;
  }
  override keepAtBat() {
    super.keepAtBat();
    this.deal();
  }
}

/** Whether it has been settled, and which way. Null while there is still something to play for. */
export function settled(d: Daily, { state, winner }: Match): boolean | null {
  const { kind, n, of } = d.situation;
  if (kind !== 'outs') return state.phase === 'atBat' ? null : winner === state.user;
  const out = state.outs - d.situation.outs;
  if (out >= n) return true;
  return state.log.length >= of! || n - out > of! - state.log.length ? false : null;
}

/** How each batter went for us, for a row of marks that gives nothing away. */
export const wentWell = ({ state }: Match) => state.log.map((e) => (e.half === state.user) !== (e.outs.length > 0 || e.result === 'strikeout'));

/** How someone is getting on. Only ever theirs: it is never compared with anyone's. */
export interface DailyBook {
  day: string;
  daily: Daily;
  /** The scored go, until it is settled. */
  match: MatchState | null;
  result: { did: boolean; went: boolean[] } | null;
  /** Days in a row with a go at it, whatever came of it, and the most there have been. */
  streak: number;
  best: number;
  days: number;
  did: number;
}
export function startDay(book: DailyBook | null, daily: Daily, match: MatchState): DailyBook {
  const { day } = daily;
  const since = book ? numberOf(day) - numberOf(book.day) : Infinity;
  // A clock that was wrong and has been put right costs nobody anything
  const streak = since === 1 ? book!.streak + 1 : since <= 0 ? book!.streak : 1;
  return { day, daily, match, result: null, streak, best: Math.max(book?.best ?? 0, streak), days: (book?.days ?? 0) + 1, did: book?.did ?? 0 };
}
export function endDay(book: DailyBook, did: boolean, went: boolean[]): DailyBook {
  return { ...book, match: null, result: { did, went }, did: book.did + (did ? 1 : 0) };
}
