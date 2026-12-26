import data from '../../data/report-formats.json';
import type { Shot } from './shots';
import type { Moment } from './facts';

/** The ways a report can be told, and what a finished one is made of. The writing itself is in report.ts, which is only fetched once the game is open. */
export const FORMATS = data.formats;

export type Block =
  | { kind: 'heading' | 'text' | 'strap' | 'small' | 'verse'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'rows'; rows: [string, string][] }
  | { kind: 'talk'; lines: { who: 'q' | 'a'; text: string }[] }
  | { kind: 'panel'; moment: Moment['type'] | 'end' | 'scene'; who?: string; shout: string; caption: string }
  /** A moment from the match. The picture is drawn from the saved match, so only what it shows is kept. */
  | { kind: 'picture'; shot: Shot; caption: string }
  /** Runs in each innings, ours first. null is an innings nobody needed. */
  | { kind: 'score'; teams: [string, string]; line: [(number | null)[], (number | null)[]] }
  | { kind: 'adventure'; intro: string; people: { who: string; scene: string; choices: { label: string; text: string; ending: 'true' | 'back' | 'bad' }[] }[]; end: string };
/** Finished text, kept as written. Changing the lines later never rewrites an old report. */
export interface Report {
  format: string;
  title: string;
  blocks: Block[];
}

/** The formats open once this many season matches have been played, and these rounds reached. */
export function unlockedBy(played: number, stages: string[]): string[] {
  return FORMATS.filter(({ unlock }) => unlock === 'start' || (unlock.startsWith('match') ? played >= Number(unlock.slice(5)) : stages.includes(unlock))).map((f) => f.id);
}
