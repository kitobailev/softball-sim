import type { MatchState } from '../sim/match';

/**
 * Saves stay on this device. Every save carries a version number. When the format changes, raise VERSION
 * and add a step to MIGRATIONS that turns the previous version into the new one. Never edit an old step.
 */
export const VERSION = 2;
const MIGRATIONS: Record<number, (data: never) => unknown> = {
  // Matches gained a park. Everything before that was played at Hyde Park.
  1: (data: unknown) => (data && typeof data === 'object' && 'half' in data ? { ...data, venue: 'hyde-park' } : data),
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

export const matchSave = {
  load: () => read<MatchState>('match'),
  store: (state: MatchState) => write('match', state),
  clear: () => remove('match'),
};
