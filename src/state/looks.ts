import { isNewStarter } from '../sim/career';
import { wear, type Described } from '../ui/art/people';
import { read, write } from './save';

/** How people have been set to look on this phone, by their id. It never leaves the phone unless it is copied. */
export type Looks = Record<string, Described>;
export const chosenLooks = (): Looks => read<Looks>('looks') ?? {};
export const loadLooks = () => wear(chosenLooks());
/** null goes back to how the data has them. */
export function setLook(id: string, look: Described | null) {
  const all = chosenLooks();
  if (look) all[id] = look;
  else delete all[id];
  write('looks', all);
  wear(all);
}
/** Plain text to paste into a message. Each line can go straight into the squad's data. */
export const looksText = (players: { id: string }[]) => {
  const all = chosenLooks();
  return players.filter((p) => all[p.id] && !isNewStarter(p.id)).map((p) => `"${p.id}": ${JSON.stringify(all[p.id])}`).join('\n');
};
