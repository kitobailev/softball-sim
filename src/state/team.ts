import { DEFAULT_TEAM } from '../sim/edition';
import { newBook, type LegendBook } from '../sim/legends';
import { ourSquad, type TeamSheet } from '../sim/team';
import { read, write } from './save';

let team: string | null = null;
/** Which team the person has. The one place that says so: the line-up and the season take it from here. */
export const us = () => (team ??= read<string>('team') ?? DEFAULT_TEAM);
export function chooseTeam(id: string) {
  team = id;
  write('team', id);
}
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
