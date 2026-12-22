import { difficulty, PARKS, tuning, type Difficulty } from '../sim/config';
import { basemakers, type TeamSheet } from '../sim/team';
import { read, write } from '../state/save';
import { lineupScreen, tossScreen, type Park } from '../ui/screens';
import type { App } from './App';

export const ourTeam = () => read<TeamSheet>('lineup') ?? basemakers();
export const chosenLevel = () => difficulty(read('difficulty'));

/** Line-up, then the toss. Without a fixed place, the person chooses the park as well. */
export function prepare(app: App, o: { opponent: string; at?: { venue: string; ground: string }; onReady(choice: { team: TeamSheet; level: Difficulty; venue: string; batFirst: boolean }): void }) {
  const team = ourTeam();
  let level = chosenLevel();
  const find = (id: string | null) => PARKS.find((p) => p.id === id);
  let park: Park = find(o.at?.venue ?? read('venue')) ?? find(tuning.venue)!;
  const paint = () => void app.scene.setPark(park.id, o.at?.ground);
  const toss = () =>
    app.open(
      tossScreen({
        opponent: o.opponent,
        difficulty: level,
        onDifficulty: (d) => {
          level = d;
          write('difficulty', d.id);
        },
        park,
        onPark: o.at
          ? undefined
          : (p) => {
              park = p;
              write('venue', p.id);
              paint();
            },
        onDone: (batFirst) => o.onReady({ team: structuredClone(team), level, venue: park.id, batFirst }),
      }),
    );
  app.playing(null);
  app.open(
    lineupScreen({
      team,
      during: false,
      onDone: () => {
        write('lineup', team);
        paint();
        toss();
      },
    }),
  );
}
