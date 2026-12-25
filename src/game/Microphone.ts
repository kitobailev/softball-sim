import { mascotNameOf } from '../sim/edition';
import { karaokeScreen, type Singer } from '../ui/karaokeScreens';
import { pubName } from '../ui/afterScreens';
import { whoIsOut } from '../ui/pubTonight';
import { MASCOT } from '../ui/tavern';
import { us } from '../state/team';
import type { App } from './App';

/** Opens a turn at the microphone for anyone who has come along tonight, or the mascot. Whose night it is, if it is anybody's, goes first. */
export function takeTurn(app: App, people: Record<string, { name: string }>, o: { star?: string; song: string; /** Whether there is a season for the Vibes to go into. */ vibes: boolean; onBack(): void; onSung(place: number, song: string): void; onDone(): void }) {
  const singers: Singer[] = whoIsOut().ours.ids.filter((id) => people[id]).map((id) => ({ id, name: people[id].name }));
  const star = singers.findIndex((x) => x.id === o.star);
  if (star > 0) singers.unshift(...singers.splice(star, 1));
  const mascot = mascotNameOf(us());
  if (mascot) singers.push({ id: MASCOT, name: mascot });
  app.open(karaokeScreen({ ...o, singers, pub: pubName(), open: (el) => app.open(el) }));
}
