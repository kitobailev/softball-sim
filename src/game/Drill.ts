import { AtBat } from '../sim/atBat';
import { matchTuning, POSITIONS } from '../sim/config';
import type { BattedBall, Rating } from '../sim/contact';
import { LivePlay, type Fielders } from '../sim/play';
import { drillBy, drillLevel, prep } from '../sim/prep';
import { createRng } from '../sim/rng';
import type { TeamSheet } from '../sim/team';
import type { AtBatView } from '../ui/FieldScene';
import { trainedScreen } from '../ui/readyScreen';
import { put } from '../ui/seasonWords';
import { text } from '../ui/words';
import skillData from '../../data/skills.json';
import type { App } from './App';

/** About 20 seconds of practice before a match. How it goes decides the boost. */
export function drill(app: App, team: TeamSheet, id: string, at: { venue: string; ground: string }, onDone: (level: 0 | 1 | 2) => void, onQuit: () => void) {
  const what = drillBy(id);
  const rng = createRng(Date.now());
  const fielders = Object.fromEntries(POSITIONS.map((pos) => [pos, team.players[team.fielding[pos]]])) as Fielders;
  const people = team.batting.map((p) => team.players[p]);
  let go = 0;
  let score = 0;
  const finish = () => {
    const level = drillLevel(score / what.goes);
    app.playing(null);
    app.openAt(at.venue, at.ground, trainedScreen({ level, skill: skillData.skills.find((s) => s.id === what.skill)!.name, onDone: () => onDone(level) }));
  };
  const count = () => app.hud.showNow(put(text.ready.go, { n: `${Math.min(go + 1, what.goes)}`, of: `${what.goes}` }));
  /** Marks one go. Returns whether there are more. */
  const mark = (worth: number) => {
    score += worth;
    go++;
    if (go >= what.goes) app.scene.after(matchTuning.flow.afterPlay.usual, finish);
    else count();
    return go < what.goes;
  };
  const batter = () => people[go % people.length];
  const base = { fielders, on: [null, null, null], nets: true };

  const bat = () => {
    const practice = () => new AtBat({ ...batter().skills }, 4, rng);
    const view: AtBatView = {
      ...base,
      role: 'bat',
      batting: 'us',
      batter: batter(),
      atBat: practice(),
      startPlay: () => {
        throw new Error('Nobody runs in training');
      },
      onSwing: (rating: Rating | null) => (score += prep.drills.worth[rating ?? 'miss']),
      onPitch: (o, why) => {
        if (!o.ball) {
          const [say, also] = text.calls.bat[o.call as keyof typeof text.calls.bat];
          app.say(say, why || also);
        }
        if (mark(0)) app.scene.after(matchTuning.flow.afterPitch, bat);
      },
      onEnd: () => {},
    };
    app.scene.playAtBat(view);
  };
  const highBall = (): LivePlay => {
    for (;;) {
      const ball: BattedBall = { speed: 62 + rng.next() * 14, launch: 48 + rng.next() * 12, spray: (rng.next() - 0.5) * 56, height: 3 };
      const play = new LivePlay({ ball, batter: batter(), on: [null, null, null], outs: 0, fielders, rng, control: 'fielding' });
      if (play.catchable && play.path.hang < 4.2) return play;
    }
  };
  const field = () =>
    app.scene.playBall(
      {
        ...base,
        role: 'pitch',
        batting: 'us',
        batter: batter(),
        atBat: new AtBat({ ...batter().skills }, 4, rng),
        startPlay: () => highBall(),
        onPitch: () => {},
        onEnd: (e) => {
          const held = e.result === 'play' && e.play.caught;
          app.say(held ? text.ready.held : text.ready.dropped);
          if (mark(held ? 1 : 0)) app.scene.after(matchTuning.flow.afterPitch, field);
        },
      },
      highBall(),
    );

  void app.atPark(at.venue, at.ground, () => {
    app.playing({ label: 'Leave training', run: onQuit });
    app.hud.showPractice({ ...batter(), name: what.name }, text.ready.drillAgainst);
    count();
    (id === 'batting' ? bat : field)();
  });
}
