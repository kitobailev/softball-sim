import { dailyFor, dailyMatch, DailyMatch, dayOf, endDay, numberOf, settled, startDay, wentWell, type Daily as Today, type DailyBook } from '../sim/daily';
import type { Match } from '../sim/match';
import { read, write } from '../state/save';
import { ourTeam } from '../state/team';
import { copy } from '../ui/copy';
import { comeFrom } from '../ui/pubTonight';
import { dailyScreen } from '../ui/dailyScreen';
import { describe, stillToDo, toTell } from '../ui/dailyWords';
import { isPhone } from '../ui/phone';
import { text } from '../ui/words';
import type { App } from './App';
import type { MatchFlow } from './MatchFlow';
import type { MatchSave } from '../state/save';

type Play = (match: Match, save: MatchSave, leave: ConstructorParameters<typeof MatchFlow>[3]) => void;
const KEY = 'daily';
const today = () => dayOf(new Date());
const bookNow = () => read<DailyBook>(KEY);
/** Whether today's has been done, for the title. */
export function dailyState(): 'new' | 'halfway' | 'done' {
  const book = bookNow();
  return book?.day !== today() ? 'new' : book.result ? 'done' : 'halfway';
}

/** One situation a day. The first go counts, and after that it can be practised. */
export class Daily {
  constructor(private readonly app: App, private readonly o: { home(): void; play: Play }) {}

  show(practised?: boolean): void {
    const day = today();
    const last = bookNow();
    const book = last?.day === day ? last : null;
    // One that has been started stays as it was, even if an update has changed what the day would have been
    const daily = book?.daily ?? dailyFor(day);
    comeFrom(null);
    this.app.playing(null);
    this.app.open(dailyScreen({
      daily,
      book,
      before: last && numberOf(day) - numberOf(last.day) === 1 ? last.streak : 0,
      practised,
      onGo: () => this.count(daily, book, last),
      onPractise: () => this.play(daily, dailyMatch(daily, ourTeam()), { store() {} }, (did) => this.show(did)),
      onShare: (say) => this.share(book!, say),
      onBack: this.o.home,
    }));
  }
  /** The one that counts. It has begun as soon as they say so, and carries on from the same pitch if the game is closed. */
  private count(daily: Today, started: DailyBook | null, last: DailyBook | null) {
    const match = started?.match ? new DailyMatch(started.match, daily.seed) : dailyMatch(daily, ourTeam());
    let book = started ?? startDay(last, daily, match.snapshot());
    const keep = () => write(KEY, book);
    keep();
    this.play(daily, match, {
      store: (state) => {
        book = { ...book, match: state };
        keep();
      },
    }, (did) => {
      book = endDay(book, did, wentWell(match));
      keep();
      this.show();
    });
  }
  private play(daily: Today, match: Match, save: Pick<MatchSave, 'store'>, done: (did: boolean) => void) {
    const { situation } = daily;
    const ours = match.state.user!;
    this.o.play(match, { load: () => null, clear() {}, ...save }, {
      home: this.o.home,
      after: (m) => done(!!settled(daily, m)),
      short: {
        about: describe(situation),
        over: (m) => settled(daily, m) !== null,
        goal: (m) => stillToDo(situation, { ahead: m.score[ours] - m.score[1 - ours], out: m.state.outs, faced: m.state.log.length }),
      },
    });
  }
  private share(book: DailyBook, say: (what: string) => void) {
    const words = toTell(book);
    const onto = () => copy(words).then(() => say(text.daily.copied), () => say(text.daily.notCopied));
    // A computer's share menu is mostly a surprise. Everyone there can paste.
    if (!isPhone() || !navigator.share) return void onto();
    navigator.share({ text: words }).catch((e: Error) => e.name !== 'AbortError' && void onto());
  }
}
