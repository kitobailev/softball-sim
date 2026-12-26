import text from '../../data/text.json';
import { PARKS } from '../sim/config';
import { Match, type MatchState } from '../sim/match';
import { isOver, table, weekOf, type SeasonState } from '../sim/season';
import { DEFAULT_TEAM } from '../sim/edition';
import { teamBy } from '../sim/teams';
import { opened, PREFIX, VERSION } from './save';

/**
 * Everything someone has done, as one piece of text to keep in a file or paste somewhere else. It goes nowhere by itself.
 * What comes back is checked from top to bottom before anything here is touched, and then swapped in all at once or not at all.
 */
/** What was saved, exactly as it was saved, by where it was kept without the prefix. */
export type Saves = Record<string, string>;
export interface Backup { made: string; version: number; saves: Saves }
export type Problem = 'notOne' | 'damaged' | 'newer';

/** What was here before the last backup was put back, so that it can be undone. */
const UNDO = `${PREFIX}undo`;
const LEFT_OUT = /(^undo|\.unreadable)$/;
/** No phone could keep more than this, so nothing longer is one of ours. */
const MOST = 12_000_000;
const MARK = 'SOFTBALL1';

export function savesHere(storage: Storage = localStorage): Saves {
  const found: Saves = {};
  for (const k of Object.keys(storage)) if (k.startsWith(PREFIX) && !LEFT_OUT.test(k.slice(PREFIX.length))) found[k.slice(PREFIX.length)] = storage.getItem(k)!;
  return found;
}

const through = async (bytes: Uint8Array<ArrayBuffer>, way: GenericTransformStream) => {
  const reader = (new Blob([bytes]).stream().pipeThrough(way) as ReadableStream<Uint8Array<ArrayBuffer>>).getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let size = 0; ; ) {
    const { done, value } = await reader.read();
    if (done) return new Uint8Array(await new Blob(parts).arrayBuffer());
    if ((size += value.length) > MOST) throw new Error('Too long to be ours');
    parts.push(value);
  }
};
const toText = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const toBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/** Changes completely if a single letter does. */
const check = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** One line of letters, with nothing in it that a message would change. */
export async function pack(saves: Saves = savesHere(), made = new Date()): Promise<string> {
  const all = new TextEncoder().encode(JSON.stringify({ made: made.toISOString(), version: VERSION, saves } satisfies Backup));
  const small = 'CompressionStream' in globalThis;
  const body = `${small ? 'z' : 'p'}${toText(small ? await through(all, new CompressionStream('gzip')) : all)}`;
  return `${MARK}.${await check(body)}.${body}`;
}
/** The same, with a word on top about what it is, for whoever finds the file in a year. */
export const asFile = (code: string, day: string) => `${text.title}\n${text.progress.inFile.replace('{day}', day)}\n\n${code}\n`;

/** Reads a backup, and makes sure of every part of it. */
export async function unpack(typed: string): Promise<Backup | Problem> {
  const found = new RegExp(`${MARK}\\.([0-9a-f]{16})\\.([\\w+/=\\s]+)`).exec(typed.slice(0, MOST));
  if (!found) return typed.includes(MARK.slice(0, -1)) ? 'damaged' : 'notOne';
  const body = found[2].replace(/\s+/g, '');
  try {
    if ((await check(body)) !== found[1]) return 'damaged';
    const bytes = toBytes(body.slice(1));
    const back = JSON.parse(new TextDecoder().decode(body[0] === 'z' ? await through(bytes, new DecompressionStream('gzip')) : bytes)) as Backup;
    if (back.version > VERSION) return 'newer';
    const saves: Saves = {};
    for (const [at, raw] of Object.entries(back.saves)) {
      const sound = SOUND[kindOf(at) ?? ''];
      // Something the game no longer keeps, or never did
      if (!sound || typeof raw !== 'string') continue;
      if (!sound(opened(raw) as never)) return 'damaged';
      saves[at] = raw;
    }
    if (!Object.keys(saves).length || Number.isNaN(Date.parse(back.made))) return 'damaged';
    return { made: back.made, version: back.version, saves };
  } catch {
    return 'damaged';
  }
}

/** Which team something belongs to, and what it is once a team and a career are taken off the front. */
function placeOf(at: string) {
  const [, team, key] = /^team\.([^.]+)\.(.+)$/.exec(at) ?? [null, DEFAULT_TEAM, at];
  return { team, key: key.replace(/^career\.(?=season)/, '') };
}
const kindOf = (at: string) => {
  const { team, key } = placeOf(at);
  return teamBy(team) ? (key.startsWith('seen.') ? 'seen' : key) : null;
};

// Whether each thing is what the game would expect to find. A match and a season are tried out as well.
type Loose = Record<string, any>;
const isThing = (x: unknown): x is Loose => !!x && typeof x === 'object' && !Array.isArray(x);
const isList = (x: unknown, of: (y: any) => boolean = () => true): x is any[] => Array.isArray(x) && x.every(of);
const isWord = (x: unknown): x is string => typeof x === 'string';
const isCount = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;
const orNull = (ok: (x: any) => boolean) => (x: unknown) => x === null || ok(x);
const isPlayer = (p: unknown) => isThing(p) && isWord(p.id) && isWord(p.name) && isThing(p.skills) && Object.values(p.skills).every(Number.isFinite);
const isSheet = (t: unknown) => isThing(t) && isWord(t.id) && isWord(t.name) && isThing(t.players) && Object.values(t.players).every(isPlayer) && isThing(t.fielding) && [t.batting, t.bench, Object.values(t.fielding)].every((ids) => isList(ids, (id) => !!t.players[id]));
const isMatch = (m: unknown) => {
  if (!isThing(m) || !isList(m.teams, isSheet) || m.teams.length !== 2 || !isList(m.log, isThing) || !isList(m.line, (l) => isList(l, Number.isFinite)) || !PARKS.some((p) => p.id === m.venue) || !isCount(m.inning) || ![0, 1].includes(m.half) || !isList(m.bases) || !isThing(m.count)) return false;
  const match = new Match(structuredClone(m) as MatchState);
  return !!match.batter && match.score.every(Number.isFinite);
};
const isStory = (x: unknown) => isThing(x) && isMatch(x.match);
const isSeason = (s: unknown) => {
  if (!isThing(s) || !teamBy(s.us) || !isCount(s.week) || !isCount(s.number) || !Number.isFinite(s.vibes) || !isList(s.leagues, (l) => isList(l, (id) => !!teamBy(id))) || !isList(s.results, (r) => isThing(r) && isList(r.teams, isWord) && isList(r.score, Number.isFinite)) || ![s.seen, s.fairPlay].every((l) => isList(l))) return false;
  const season = s as SeasonState;
  return season.leagues.every((_, i) => table(season, i).length > 0) && (isOver(season) || !!weekOf(season));
};
const SOUND: Record<string, (x: any) => boolean> = {
  team: (x) => !!teamBy(x),
  settings: isThing,
  difficulty: isWord,
  venue: isWord,
  field: isWord,
  'practice.pitcher': isWord,
  'practice.player': isWord,
  seen: (x) => x !== undefined && !isThing(x),
  match: isMatch,
  'match.over': (x) => isThing(x) && isStory(x.story),
  daily: (x) => isThing(x) && /^\d{4}-\d\d-\d\d$/.test(x.day) && isThing(x.daily) && isThing(x.daily.situation) && isList(x.daily.situation.on) && !!teamBy(x.daily.opponent) && PARKS.some((p) => p.id === x.daily.venue) && orNull(isMatch)(x.match) && orNull((r) => isThing(r) && isList(r.went))(x.result) && [x.streak, x.best, x.days, x.did].every(isCount),
  lineup: isSheet,
  names: (x) => isThing(x) && Object.values(x).every(isWord),
  kit: isThing,
  looks: (x) => isThing(x) && Object.values(x).every(isThing),
  legends: (x) => isThing(x) && isWord(x.team) && isList(x.met, isWord) && isList(x.earned, isWord),
  'reports.open': (x) => isList(x, isWord),
  'reports.formats': isThing,
  'reports.recent': isThing,
  career: (x) => isThing(x) && !!teamBy(x.team) && isPlayer(x.player) && isThing(x.progress) && isCount(x.played) && isThing(x.calls),
  season: isSeason,
  'season.match': isMatch,
  'season.album': (x) => isList(x, isStory),
  'season.albums': (x) => isList(x, (a) => isThing(a) && isCount(a.number) && isList(a.matches, isStory)),
  'season.ended': isThing,
  'season.honours': (x) => isList(x, isThing),
  'season.medals': (x) => isList(x, (m) => isThing(m) && isList(m.medals, (y) => isThing(y) && isList(y.names, isWord))),
  'season.rival': orNull(isThing),
  'season.oldFaces': orNull(isThing),
};

/** What there is, in as few words as will tell two phones apart. */
export interface Contents { team: string; matches: number; season: { number: number; week: number | null } | null; career: string | null; album: number; medals: number; legends: number; looks: number; others: string[] }
export function contents(saves: Saves): Contents {
  const get = <T>(at: string): T | null => {
    try {
      return saves[at] ? (opened(saves[at]) as T) : null;
    } catch {
      return null;
    }
  };
  const team = get<string>('team') ?? DEFAULT_TEAM;
  const mine = <T>(key: string) => get<T>(team === DEFAULT_TEAM ? key : `team.${team}.${key}`);
  const both = <T>(key: string) => ['', 'career.'].flatMap((front) => mine<T[]>(front + key) ?? []);
  const season = mine<SeasonState>('season');
  const others = new Set(Object.keys(saves).filter((at) => /^(season|season\.albums|career|match)$/.test(placeOf(at).key)).map((at) => placeOf(at).team));
  others.delete(team);
  return {
    team: teamBy(team)!.name,
    matches: get<number>('seen.matches') ?? 0,
    season: season && { number: season.number, week: isOver(season) ? null : season.week + 1 },
    career: mine<{ player: { name: string } }>('career')?.player.name ?? null,
    album: both('season.album').length + both<{ matches: unknown[] }>('season.albums').reduce((n, a) => n + a.matches.length, 0),
    medals: both<{ medals: unknown[] }>('season.medals').reduce((n, s) => n + s.medals.length, 0),
    legends: mine<{ met: string[] }>('legends')?.met.length ?? 0,
    looks: Object.keys(mine<object>('looks') ?? {}).length,
    others: [...others].flatMap((id) => teamBy(id)?.name ?? []),
  };
}

/** Puts these in place of what is here. If they will not all fit, everything is put back as it was. */
function swap(saves: Saves): boolean {
  const before = savesHere();
  const put = (all: Saves) => {
    for (const at of Object.keys(savesHere())) if (!(at in all)) localStorage.removeItem(PREFIX + at);
    // Whatever gets shorter goes first, so there is room for the rest
    for (const [at, raw] of Object.entries(all).sort(([a, x], [b, y]) => x.length - (before[a]?.length ?? 0) - (y.length - (before[b]?.length ?? 0)))) localStorage.setItem(PREFIX + at, raw);
  };
  try {
    put(saves);
    return true;
  } catch {
    for (const at of Object.keys(savesHere())) localStorage.removeItem(PREFIX + at);
    put(before);
    return false;
  }
}
/** Brings a backup back, keeping what was here in case it was a mistake. The game has to be opened afresh afterwards. */
export async function restore(back: Backup): Promise<boolean> {
  const before = await pack();
  localStorage.removeItem(UNDO);
  if (!swap(back.saves)) return false;
  try {
    localStorage.setItem(UNDO, before);
  } catch {
    /* No room for both. What they asked for matters more. */
  }
  return true;
}
export const canUndo = () => !!localStorage.getItem(UNDO);
export async function undo(): Promise<boolean> {
  const before = await unpack(localStorage.getItem(UNDO) ?? '');
  if (typeof before === 'string') return false;
  // Only once, as otherwise it would go round and round
  if (!swap(before.saves)) return false;
  localStorage.removeItem(UNDO);
  return true;
}
