import { newBook, type LegendBook } from '../sim/legends';
import { ourSquad, type TeamSheet } from '../sim/team';
import { chooseTeam, read, us } from './save';

export { us } from './save';

/** The line-up as it was left, unless it belongs to a team they no longer have. */
export function ourTeam(): TeamSheet {
  const saved = read<TeamSheet>('lineup');
  return saved?.id === us() ? saved : ourSquad(us());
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
