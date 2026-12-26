import teams from '../../data/teams.json';
import { asDrawnBefore, type OldSeason } from './oldDraw';
import type { MatchState } from '../sim/match';
import { DEFAULT_TEAM } from '../sim/edition';
import { vibesData } from '../sim/vibes';

/**
 * Saves stay on this device. Every save carries a version number. When the format changes, raise VERSION
 * and add a step to MIGRATIONS that turns the previous version into the new one. Never edit an old step.
 */
export const VERSION = 14;
const MIGRATIONS: Record<number, (data: never) => unknown> = {
  // Matches gained a park. Everything before that was played at Hyde Park.
  1: (data: unknown) => (data && typeof data === 'object' && 'half' in data ? { ...data, venue: 'hyde-park' } : data),
  // Matches gained a state of the ground. Until then Hyde Park was always green.
  2: (data: unknown) => {
    if (!data || typeof data !== 'object' || !('half' in data)) return data;
    const { venue } = data as { venue?: string };
    return { ...data, ground: venue === 'regents-park' ? 'grass' : venue === 'finsbury-park' ? 'clay' : 'green' };
  },
  // Matches gained a note of any innings ended early.
  3: (data: unknown) => (data && typeof data === 'object' && 'half' in data ? { ...data, endedEarly: [] } : data),
  // Matches and seasons gained Vibes, and matches keep track of traits.
  // Seasons say whose they are. Until then everyone was the Basemakers.
  4: (data: unknown) => {
    if (!data || typeof data !== 'object') return data;
    if ('half' in data) return { ...data, vibes: vibesData.start, fired: [], asides: [], alterEgo: null };
    return 'leagues' in data ? { ...data, us: DEFAULT_TEAM, vibes: vibesData.start } : data;
  },
  // Matches and seasons gained events and fair play. A match already begun carries on without any.
  5: (data: unknown) => {
    if (!data || typeof data !== 'object') return data;
    if ('half' in data) return { ...data, events: [], due: null, boosts: [], fairPlay: 0, fewer: 0 };
    return 'leagues' in data ? { ...data, before: null, seen: [], fairPlay: [] } : data;
  },
  // Matches gained tactical fields and costumes.
  6: (data: unknown) => (data && typeof data === 'object' && 'half' in data ? { ...data, field: 'standard', costume: null } : data),
  // Seasons gained evenings at the pub.
  7: (data: unknown) => (data && typeof data === 'object' && 'leagues' in data ? { ...data, tip: null, evening: null } : data),
  // Seasons are drawn from pots, and carry how strong everyone is. One already begun keeps its leagues, and who plays whom.
  8: (data: unknown) => (data && typeof data === 'object' && 'leagues' in data ? { ...data, ...asDrawnBefore(data as OldSeason) } : data),
  // Matches gained a fairer way to choose the MVP. One still being played has not had an MVP yet, so it gets the new way. The album is a list, so it is left alone.
  9: (data: unknown) => (data && typeof data === 'object' && 'half' in data ? { ...data, judging: 'byPosition' } : data),
  // Every team gained a place of its own for what it saves. All there was belonged to the Basemakers, who keep theirs where it was, so nothing moves.
  10: (data: unknown) => data,
  // Careers gained calls from the captain.
  11: (data: unknown) => (data && typeof data === 'object' && 'progress' in data ? { ...data, calls: { seen: [], standing: 0 } } : data),
  // Runners are put out at a base, as the league's rules say, and never tagged for having stopped short. A match already under way carries on by the new rules.
  12: (data: unknown) => {
    interface Played { log?: { result: string; outs: { how: string }[] }[] }
    const now = (how: string) => (how === 'tagged' ? 'runOut' : how);
    const retold = <T extends Played>(m: T): T => (m.log ? { ...m, log: m.log.map((e) => ({ ...e, result: now(e.result), outs: e.outs.map((o) => ({ ...o, how: now(o.how) })) })) } : m);
    if (!data || typeof data !== 'object') return data;
    // The album is a list of matches with their fixtures.
    if (Array.isArray(data)) return data.map((x) => (x?.match?.log ? { ...x, match: retold(x.match) } : x));
    return 'half' in data ? retold(data as Played) : data;
  },
  // Evenings at the pub gained a turn at the karaoke.
  13: (data: unknown) => {
    const evening = data && typeof data === 'object' && 'leagues' in data && (data as { evening?: object | null }).evening;
    return evening ? { ...(data as object), evening: { ...evening, karaoke: null } } : data;
  },
};

export const PREFIX = 'softball.';
interface Saved {
  version: number;
  data: unknown;
}
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** What belongs to the person holding the phone, whichever team they have. Anything not listed here belongs to the team. */
const SHARED = /^(team|settings|difficulty|venue|field|practice\.pitcher|daily|seen\..+)$/;
let team: string | null = null;
/** Which team the person has. The one place that says so. */
export const us = () => (team ??= kept());
function kept() {
  try {
    const id = read<string>('team');
    return teams.teams.some((t) => t.id === id) ? id! : DEFAULT_TEAM;
  } catch {
    return DEFAULT_TEAM;
  }
}
/** Everything saved from here on belongs to this team. What the last team saved is left as it was. */
export function chooseTeam(id: string) {
  team = id;
  write('team', id);
}
/** Where something is kept. The first team there was has no name in front, so saves from before there was a choice are still found. */
const place = (key: string) => PREFIX + (SHARED.test(key) || us() === DEFAULT_TEAM ? key : `team.${us()}.${key}`);

/** What is in something that was saved, as this version has it. Throws if it cannot be read. */
export function opened(raw: string): unknown {
  let { version, data } = JSON.parse(raw) as Saved;
  if (!(version >= 1 && version <= VERSION)) throw new Error(`Unknown save version ${version}`);
  for (; version < VERSION; version++) data = MIGRATIONS[version](data as never);
  return data;
}
export function read<T>(key: string, storage: Store = localStorage): T | null {
  let raw: string | null = null;
  let at = PREFIX + key;
  try {
    at = place(key);
    raw = storage.getItem(at);
    if (!raw) return null;
    return opened(raw) as T;
  } catch {
    // Keep a copy of anything unreadable instead of silently losing it.
    try {
      if (raw) storage.setItem(`${at}.unreadable`, raw);
    } catch {
      /* Storage is unavailable. */
    }
    return null;
  }
}
export function write(key: string, data: unknown) {
  try {
    localStorage.setItem(place(key), JSON.stringify({ version: VERSION, data } satisfies Saved));
  } catch {
    // Private browsing or full storage. The game still plays, it just cannot be resumed, so say so.
    globalThis.dispatchEvent?.(new Event('notsaved'));
  }
}
export function remove(key: string) {
  try {
    localStorage.removeItem(place(key));
  } catch {
    /* As above. */
  }
}

/** Whether a team has a season, a career or a match on the go on this phone. */
export function hasPlayed(id: string) {
  try {
    const front = PREFIX + (id === DEFAULT_TEAM ? '' : `team.${id}.`);
    return ['season', 'season.albums', 'career', 'match'].some((key) => localStorage.getItem(front + key));
  } catch {
    return false;
  }
}
/** Whether any team has ever had a season or a career on this phone. */
export function hasSeason() {
  try {
    return Object.keys(localStorage).some((k) => k.startsWith(PREFIX) && /\.(season|season\.ended|season\.albums|career)$/.test(k));
  } catch {
    return false;
  }
}
/** Whether anything has ever been saved here. */
export function isNew() {
  try {
    return !Object.keys(localStorage).some((k) => k.startsWith(PREFIX));
  } catch {
    return true;
  }
}

/** A quick match and a season match are kept apart, so starting one never loses the other. */
const matchSlot = (key: string) => ({
  load: () => read<MatchState>(key),
  store: (state: MatchState) => write(key, state),
  clear: () => remove(key),
});
export type MatchSave = ReturnType<typeof matchSlot>;
export const matchSave = matchSlot('match');
export const seasonMatchSave = matchSlot('season.match');
/** Everything a career has saved, to be cleared when it starts again. */
export const CAREER_KEYS = ['', '.season', '.season.match', '.season.album', '.season.albums', '.season.ended', '.season.honours', '.season.medals', '.season.rival', '.season.oldFaces'].map((x) => `career${x}`);
export const careerMatchSave = matchSlot('career.season.match');
