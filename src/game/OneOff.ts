import { hasKaraoke } from '../sim/edition';
import { SONGS, wentDownWell } from '../sim/karaoke';
import { Match } from '../sim/match';
import { ourSide } from '../sim/facts';
import { read, remove, write } from '../state/save';
import { us } from '../state/team';
import { comeFrom } from '../ui/pubTonight';
import { pubScreen, summaryScreen } from '../ui/screens';
import type { App } from './App';
import { takeTurn } from './Microphone';
import type { ReportDesk, Story } from './ReportDesk';

/** A one-off match that is over, kept until its result has been left, so that closing the game loses nothing. */
export interface Over { story: Story; sung: boolean }
const KEY = 'match.over';
export const lastOver = () => read<Over>(KEY);
export function keepOver(match: Match): Over {
  const over: Over = { story: { match: match.snapshot() }, sung: false };
  write(KEY, over);
  return over;
}

/** Everything after a one-off match: the pub, a turn at the karaoke where there is one, how it went and the report. */
export function afterOneOff(app: App, desk: ReportDesk, over: Over, o: { home(): void; again(): void }) {
  const { story } = over;
  const { match: state } = story;
  const match = new Match(state);
  const keep = () => write(KEY, over);
  const leave = (then: () => void) => () => {
    remove(KEY);
    then();
  };
  comeFrom(state.venue, state);
  const sing = (back: () => void) => {
    if (over.sung || !hasKaraoke(us(), state.venue)) return undefined;
    return () => takeTurn(app, state.teams[ourSide(state)].players, {
      song: SONGS[state.log.length % SONGS.length].id,
      vibes: false,
      onBack: back,
      onSung: (place, song) => {
        over.sung = true;
        if (wentDownWell(place)) desk.sang(story, song);
        keep();
      },
      onDone: summary,
    });
  };
  const summary = (): void => app.open(summaryScreen({
    match,
    next: { label: 'Play again', run: leave(o.again) },
    onReport: () => desk.show(story, summary, keep),
    onHome: { label: 'Home', run: leave(o.home) },
    onSing: sing(summary),
  }));
  const pub = (): void => app.open(pubScreen({ match, onDone: summary, onSing: sing(pub) }));
  if (over.sung) summary();
  else pub();
}
