import { difficulty, matchTuning, PARKS, tuning, type Difficulty } from '../sim/config';
import { whoIsHere } from '../sim/prep';
import type { TeamSheet } from '../sim/team';
import { guestsAllowed, invite, metBy } from '../sim/legends';
import { read, write } from '../state/save';
import { legendBook, ourTeam } from '../state/team';
import { lineupScreen, tossScreen, type Park } from '../ui/screens';
import type { App } from './App';

/** How our fielders last stood. */
export const chosenField = () => matchTuning.alignments.find((a) => a.id === read('field'))?.id ?? 'standard';
export const chosenLevel = () => difficulty(read('difficulty'));

/** Line-up, then the toss. Without a fixed place, the person chooses the park as well. */
export function prepare(app: App, o: { opponent: string; at?: { venue: string; ground: string }; /** Whether a legend may join in. */ kind: string; /** Who cannot make it. */ away?: string[]; /** A team someone else has picked, and how to show it. */ sheet?: { team: TeamSheet; show(onDone: () => void): HTMLElement }; onReady(choice: { team: TeamSheet; level: Difficulty; venue: string; batFirst: boolean }): void }) {
  const usual = ourTeam();
  const team = o.sheet?.team ?? whoIsHere(usual, o.away ?? []);
  const before = JSON.stringify(team);
  let level = chosenLevel();
  const find = (id: string | null) => PARKS.find((p) => p.id === id);
  let park: Park = find(o.at?.venue ?? read('venue')) ?? find(tuning.venue)!;
  const toss = () => {
    const screen = tossScreen({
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
            show();
          },
      onDone: (batFirst) => o.onReady({ team: structuredClone(team), level, venue: park.id, batFirst }),
    });
    const show = () => app.openAt(park.id, o.at?.ground, screen);
    show();
  };
  app.playing(null);
  // The park takes a moment to paint, so start now and it is there for the toss.
  void app.scene.setPark(park.id, o.at?.ground);
  if (o.sheet) return app.open(o.sheet.show(toss));
  app.open(
    lineupScreen({
      team,
      during: false,
      guests: guestsAllowed(team.id, o.kind) ? metBy(legendBook()) : [],
      onDone: () => {
        // Someone missing this week keeps their usual place, unless the line-up was changed by hand.
        const ours = structuredClone(team);
        invite(ours, null);
        if (JSON.stringify(ours) !== before) write('lineup', { ...ours, bench: [...ours.bench, ...(o.away ?? []).filter((id) => usual.players[id])] });
        toss();
      },
    }),
  );
}
