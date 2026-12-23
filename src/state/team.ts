import { newBook, type LegendBook } from '../sim/legends';
import { checkName } from '../sim/career';
import { editionOf } from '../sim/edition';
import { dressIn, type Colours } from '../sim/kits';
import { ourSquad, renamed, type TeamSheet } from '../sim/team';
import { chooseTeam, read, remove, us, write } from './save';

export { us } from './save';

/** Only a made-up team can be renamed or change its colours. A real one is who it is. */
export const isMadeUp = () => !editionOf(us());
/** What people have been called on this phone, by their id. Like everything else, it never leaves it. */
const names = () => (isMadeUp() ? (read<Record<string, string>>('names') ?? {}) : {});
/** Everyone there is, called what they are called now. */
export const squad = () => renamed(ourSquad(us()), names());
/** Calls someone something else, or null for what they were called to start with. Says what is wrong with a name that will not do. */
export function rename(id: string, typed: string | null): 'none' | 'taken' | null {
  const { [id]: _, ...others } = names();
  if (typed === null) return write('names', others), null;
  const now = squad();
  const { [id]: me, ...players } = now.players;
  const checked = checkName(typed, { ...now, players });
  if ('problem' in checked) return checked.problem;
  write('names', checked.name === ourSquad(us()).players[id].name ? others : { ...others, [id]: checked.name });
  return null;
}
export const loadKit = () => dressIn(us(), read<Colours>('kit'));
export function setKit(colours: Colours | null) {
  if (colours) write('kit', colours);
  else remove('kit');
  dressIn(us(), colours);
}
/** The line-up as it was left, unless it belongs to a team they no longer have. */
export function ourTeam(): TeamSheet {
  const saved = read<TeamSheet>('lineup');
  return saved?.id === us() ? renamed(saved, names()) : squad();
}
/** Which former players have come back. Write it to 'legends' after changing it. */
export function legendBook(): LegendBook {
  const saved = read<LegendBook>('legends');
  return saved?.team === us() ? saved : newBook(us());
}
/** Changes team, then opens the game afresh, so that nothing drawn or worked out for the last team is still about. */
export function moveTo(id: string) {
  chooseTeam(id);
  location.reload();
}
/** The team in the address, such as ?team=the-crabs, taken out of it so that it is only asked about once. */
export function teamInLink(): string | null {
  const url = new URL(location.href);
  const id = url.searchParams.get('team');
  if (id === null) return null;
  url.searchParams.delete('team');
  history.replaceState(null, '', url);
  return id;
}
