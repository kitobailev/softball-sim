/** An iPhone or iPad. An iPad says it is a Mac, but no Mac can be touched. */
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
/** Opened from the home screen, and not in a browser. */
export const isInstalled = () => ['standalone', 'fullscreen', 'minimal-ui'].some((d) => matchMedia(`(display-mode: ${d})`).matches && !document.fullscreenElement) || !!(navigator as { standalone?: boolean }).standalone;
export const isPhone = () => matchMedia('(pointer: coarse)').matches;

/** Android browsers offer to add the game themselves, now and then. The offer is kept until there is a button for it. */
let offer: (Event & { prompt(): Promise<{ outcome: string }> }) | null = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  offer = e as typeof offer;
});
addEventListener('appinstalled', () => (offer = null));
export const canInstall = () => !!offer;
export async function install(): Promise<boolean> {
  const now = offer;
  offer = null;
  return (await now?.prompt())?.outcome === 'accepted';
}

/**
 * Asks the browser not to clear what is saved when it is short of room. Most answer by themselves. One that asks the person
 * is only asked once. On an iPhone it is no promise, as Safari can still clear what has not been used for a week.
 */
export async function keepSaves(asked: { get(): boolean; set(): void }): Promise<void> {
  try {
    if (await navigator.storage.persisted()) return;
    if (/Firefox/.test(navigator.userAgent)) {
      if (asked.get()) return;
      asked.set();
    }
    await navigator.storage.persist();
  } catch {
    /* Cannot be asked. */
  }
}
