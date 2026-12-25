/**
 * Brings in a newer version of the game by itself. It is looked for whenever the game opens or comes back to the front,
 * downloaded in full, and swapped in only while the title screen is showing, so nothing being played is ever lost.
 */
export interface Outside {
  /** What the site is serving, or null if this is it, or there is no telling. */
  newer(): Promise<string | null>;
  /** Fetches all of it. False if it could not be, such as with a poor signal. */
  fetched(version: string): Promise<boolean>;
  reload(): void;
  /** Lasts through a reload, but not once the game is closed. */
  tried: Pick<Storage, 'getItem' | 'setItem'>;
  now(): number;
}
const KEY = 'softball.updating';
/** Milliseconds between looks. */
const EVERY = 60_000;

export class Updates {
  private title: { isConnected: boolean } | null = null;
  private ready: string | null = null;
  private looked = -Infinity;
  private looking = false;
  /** Set when saving does not work, as then a reload would lose things. */
  stuck = false;
  constructor(private readonly outside: Outside) {}

  /** The title screen is up. It is safe to swap for as long as it stays there. */
  atTitle(screen: { isConnected: boolean }) {
    this.title = screen;
    this.swap();
    void this.look();
  }
  async look() {
    const { newer, fetched, now } = this.outside;
    if (this.looking || this.ready || now() - this.looked < EVERY) return;
    this.looking = true;
    this.looked = now();
    try {
      const version = await newer();
      if (version && this.outside.tried.getItem(KEY) !== version && (await fetched(version))) this.ready = version;
    } catch {
      /* No signal. There is always next time. */
    }
    this.looking = false;
    this.swap();
  }
  private swap() {
    if (!this.ready || this.stuck || !this.title?.isConnected) return;
    try {
      // Only ever once for each version, so it cannot go round and round.
      this.outside.tried.setItem(KEY, this.ready);
      if (this.outside.tried.getItem(KEY) !== this.ready) return;
    } catch {
      return;
    }
    this.ready = null;
    this.outside.reload();
  }
}

/** The real thing. The list of files in offline.js says which version the site has. */
export const theSite = (): Outside => {
  const mine = [...document.scripts].map((s) => s.src.split('/').pop()!).find((s) => s.startsWith('index-'));
  return {
    async newer() {
      if (!navigator.onLine) return null;
      const res = await fetch('./offline.js', { cache: 'no-store' });
      const list = res.ok ? await res.text() : '';
      const theirs = /assets\/index-[\w-]+\.js/.exec(list)?.[0];
      return mine && theirs && !theirs.endsWith(`/${mine}`) ? theirs : null;
    },
    async fetched(version) {
      const kept = await navigator.serviceWorker?.getRegistration();
      if (!kept) return true;
      await kept.update();
      const coming = kept.installing ?? kept.waiting;
      if (coming && coming.state !== 'activated') await new Promise<void>((done) => coming.addEventListener('statechange', () => ['activated', 'redundant'].includes(coming.state) && done()));
      return !!(await caches.match(version));
    },
    reload: () => location.reload(),
    tried: sessionStorage,
    now: () => Date.now(),
  };
};
