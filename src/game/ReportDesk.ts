import type { MatchState } from '../sim/match';
import type { Recent } from '../sim/report';
import { FORMATS, unlockedBy, type Report } from '../sim/reportStyles';
import type { Fixture } from '../sim/season';
import { read, write } from '../state/save';
import { reportScreen, stylesScreen } from '../ui/reportScreens';
import { text } from '../ui/words';
import type { App } from './App';

/** Everything a report can say is a lot to fetch, so the game opens without it and it follows on behind. */
export const fetchWriter = () => import('../sim/report');

/** A match with whatever has been written about it so far. */
export interface Story {
  match: MatchState;
  fixture?: Fixture;
  reports?: Record<string, Report>;
  /** The format last looked at. */
  shown?: string;
}

/** A match before this one, oldest first, so that a report can say what the result means. */
type Earlier = { match: MatchState; fixture: Fixture }[];

type Writer = Awaited<ReturnType<typeof fetchWriter>>;
/** What a report can look back on, and what to call when the story changes, so the album can save it. */
interface Told {
  earlier?: Earlier;
  keep(): void;
}

/** Has reports written, remembers which lines have been used lately, and knows which formats are open. */
export class ReportDesk {
  constructor(private readonly app: App) {}

  /** Formats stay open for good, whichever season they were earned in. */
  private open = () => read<string[]>('reports.open') ?? unlockedBy(0, []);
  /** Opens whatever this match has earned, and picks something new for its report if it can. The report is written when somebody asks for it. */
  file(story: Story, played: number, stages: string[]) {
    const before = this.open();
    const now = FORMATS.map((f) => f.id).filter((id) => before.includes(id) || unlockedBy(played, stages).includes(id));
    write('reports.open', now);
    this.choose(story, now.filter((id) => !before.includes(id)).at(-1) ?? this.next(now));
  }
  /** The format that has gone longest without being used. */
  private next(open: string[]) {
    const last = read<Record<string, number>>('reports.formats') ?? {};
    return [...open].sort((a, b) => (last[a] ?? 0) - (last[b] ?? 0))[0];
  }
  private choose(story: Story, format: string) {
    story.shown = format;
    write('reports.formats', { ...read<Record<string, number>>('reports.formats'), [format]: Date.now() });
  }
  /** Writes the report chosen for a match in the background, so the album has its headline. find looks the match up afresh, as the writer may take a moment to arrive. */
  async writeUp(find: () => (Told & { story: Story }) | null) {
    // With no signal it is written when somebody opens it instead
    const writer = await fetchWriter().catch(() => null);
    const told = writer && find();
    if (told?.story.shown) this.write(writer!, told.story, told.story.shown, told);
  }
  private write(w: Writer, story: Story, format: string, { earlier, keep }: Told): Report {
    const recent = read<Recent>('reports.recent') ?? {};
    const report = w.withEncore(story.reports?.[format] ?? w.writeReport(story.match, format, { fixture: story.fixture, form: earlier && w.formOf(earlier), recent }), story.match);
    story.reports = { ...story.reports, [format]: report };
    write('reports.recent', recent);
    keep();
    return report;
  }
  async show(story: Story, back: () => void, keep: () => void = () => {}, earlier?: Earlier) {
    const open = this.open();
    const from = document.querySelector('.screen');
    const writer = await fetchWriter().catch(() => null);
    if (!writer) return this.app.warn(text.noReport);
    // They may have gone somewhere else while it was on its way
    if (!from?.isConnected) return;
    const show = (format: string) => {
      this.choose(story, format);
      const report = writer.illustrated(this.write(writer, story, format, { earlier, keep }), story.match);
      this.app.open(reportScreen(report, story.match, { onBack: back, onOther: () => this.app.open(stylesScreen({ open, onPick: show, onBack: () => show(format) })) }));
    };
    show(story.shown ?? this.next(open));
  }
}
