import { asDrawnBefore, type OldSeason } from './oldDraw';
import type { MatchState } from '../sim/match';
import { DEFAULT_TEAM } from '../sim/edition';
import { vibesData } from '../sim/vibes';

/**
 * Saves stay on this device. Every save carries a version number. When the format changes, raise VERSION
 * and add a step to MIGRATIONS that turns the previous version into the new one. Never edit an old step.
 */
export const VERSION = 10;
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
};

const PREFIX = 'softball.';
interface Saved {
  version: number;
  data: unknown;
}

export function read<T>(key: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): T | null {
  let raw: string | null = null;
  try {
    raw = storage.getItem(PREFIX + key);
    if (!raw) return null;
    let { version, data } = JSON.parse(raw) as Saved;
    if (!(version >= 1 && version <= VERSION)) throw new Error(`Unknown save version ${version}`);
    for (; version < VERSION; version++) data = MIGRATIONS[version](data as never);
    return data as T;
  } catch {
    // Keep a copy of anything unreadable instead of silently losing it.
    try {
      if (raw) storage.setItem(`${PREFIX}${key}.unreadable`, raw);
    } catch {
      /* Storage is unavailable. */
    }
    return null;
  }
}
export function write(key: string, data: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ version: VERSION, data } satisfies Saved));
  } catch {
    /* Private browsing or full storage. The game still plays, it just cannot be resumed. */
  }
}
export function remove(key: string) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* As above. */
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
