import type { MatchState } from '../sim/match';
import { encore, FORMATS, formOf, unlockedBy, writeReport, type Recent, type Report } from '../sim/report';
import type { Fixture } from '../sim/season';
import { read, write } from '../state/save';
import { reportScreen, stylesScreen } from '../ui/reportScreens';
import type { App } from './App';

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

/** Writes reports, remembers which lines have been used lately, and knows which formats are open. */
export class ReportDesk {
  constructor(private readonly app: App) {}

  /** Formats stay open for good, whichever season they were earned in. */
  private open = () => read<string[]>('reports.open') ?? unlockedBy(0, []);
  /** Opens whatever this match has earned, and writes it up in something new if it can. */
  file(story: Story, played: number, stages: string[], earlier: Earlier) {
    const before = this.open();
    const now = FORMATS.map((f) => f.id).filter((id) => before.includes(id) || unlockedBy(played, stages).includes(id));
    write('reports.open', now);
    this.write(story, now.filter((id) => !before.includes(id)).at(-1) ?? this.next(now), earlier);
  }
  /** The format that has gone longest without being used. */
  private next(open: string[]) {
    const last = read<Record<string, number>>('reports.formats') ?? {};
    return [...open].sort((a, b) => (last[a] ?? 0) - (last[b] ?? 0))[0];
  }
  private write(story: Story, format: string, earlier?: Earlier): Report {
    const recent = read<Recent>('reports.recent') ?? {};
    const report = (story.reports ??= {})[format] ?? writeReport(story.match, format, { fixture: story.fixture, form: earlier && formOf(earlier), recent });
    story.reports[format] = report;
    story.shown = format;
    write('reports.recent', recent);
    write('reports.formats', { ...read<Record<string, number>>('reports.formats'), [format]: Date.now() });
    return report;
  }
  /** Adds a turn at the karaoke to whatever has been written, and to anything written from now on. */
  sang(story: Story, song: string) {
    story.match.sang = song;
    for (const report of Object.values(story.reports ?? {})) report.blocks.push(...encore(story.match));
  }
  /** keep is called whenever the story changes, so the album can save it. */
  show(story: Story, back: () => void, keep: () => void = () => {}, earlier?: Earlier) {
    const open = this.open();
    const read = (format: string) => {
      const report = this.write(story, format, earlier);
      keep();
      this.app.open(reportScreen(report, story.match, { onBack: back, onOther: () => this.app.open(stylesScreen({ open, onPick: read, onBack: () => read(format) })) }));
    };
    read(story.shown ?? this.next(open));
  }
}
