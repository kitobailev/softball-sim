import { AtBat } from '../sim/atBat';
import { matchTuning, POSITIONS, type Player } from '../sim/config';
import { LivePlay, type Fielders } from '../sim/play';
import { createRng } from '../sim/rng';
import { opposition } from '../sim/team';
import { againScreen, type PitcherPreset, type Tally } from '../ui/screens';
import { resultText, text } from '../ui/words';
import type { App } from './App';

/** One batter, one pitcher, bases empty, as many goes as you like. */
export function practise(app: App, batter: Player, pitcher: PitcherPreset, leave: { home(): void; change(): void }) {
  const team = opposition(matchTuning.opponents[0]);
  const fielders = Object.fromEntries(POSITIONS.map((pos) => [pos, team.players[team.fielding[pos]]])) as Fielders;

  /** How every swing of this session was struck. */
  const tally: Tally = { perfect: 0, excellent: 0, good: 0, ok: 0, miss: 0 };
  const go = () => {
    app.close();
    app.playing({ label: 'Quit', run: leave.home });
    app.hud.showPractice(batter, `${pitcher.name} pitcher`);
    const rng = createRng(Date.now());
    const end = (entry: Parameters<typeof resultText>[0]) => {
      app.say(...resultText(entry, 'bat'));
      app.scene.after(matchTuning.flow.afterPlay.usual, () => app.open(againScreen({ tally, onAgain: go, onChange: leave.change, onHome: leave.home })));
    };
    const blank = { inning: 1, half: 0 as const, batter: batter.id, pitcher: pitcher.id, runs: [], outs: [] };
    app.scene.playAtBat({
      role: 'bat',
      batting: 'us',
      batter,
      atBat: new AtBat(batter.skills, pitcher.pitching, rng, undefined, 1, { who: batter.id }),
      fielders,
      on: [null, null, null],
      startPlay: (ball) => new LivePlay({ ball, batter, on: [null, null, null], outs: 0, fielders, rng, control: 'running' }),
      foulChance: (ball) => {
        const play = new LivePlay({ ball, batter, on: [null, null, null], outs: 0, fielders, rng, foul: true });
        return play.catchable ? play : null;
      },
      onPitch: (o, why) => {
        app.hud.showCount(o.count);
        if (o.result) return;
        const [big, small] = text.calls.bat[o.call as keyof typeof text.calls.bat];
        app.say(big, why || small);
      },
      onSwing: (rating) => tally[rating ?? 'miss']++,
      onEnd: (e) => {
        if (e.result !== 'play') return end({ ...blank, result: e.result });
        const s = e.play.summary();
        end({ ...blank, result: s.batter, outs: s.outs, feet: Math.round(s.carry), ...(s.foul && { foul: s.foul }) });
      },
    });
  };
  void app.atPark(matchTuning.practiceVenue, undefined, () => app.explainOnce('batting', go));
}
