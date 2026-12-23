import type { LogEntry, MatchState } from '../src/sim/match';
import { ourSide } from '../src/sim/facts';

type Kind = 'single' | 'double' | 'triple' | 'homeRun' | 'error' | 'walk' | 'fly' | 'ground';
const KINDS: Kind[] = ['single', 'homeRun', 'double', 'error', 'triple', 'single', 'fly', 'homeRun', 'walk', 'ground'];
/**
 * A match with the score we want in each innings, ours then theirs. Everything about it apart from what happened is
 * borrowed from a real one. shift changes who does what, and how.
 */
export function madeMatch(from: MatchState, ours: number[], theirs: number[], { first = 'us', shift = 0, stranded = 0 }: { first?: 'us' | 'them'; shift?: number; stranded?: number } = {}): MatchState {
  const s = structuredClone(from);
  if ((ourSide(s) === 0) !== (first === 'us')) {
    s.teams.reverse();
    s.user = s.user === null ? null : ((1 - s.user) as 0 | 1);
  }
  const us = ourSide(s);
  const next = [shift, shift];
  let n = shift;
  s.log = [];
  s.endedEarly = [];
  s.events = [];
  s.line = us === 0 ? [[...ours], [...theirs]] : [[...theirs], [...ours]];
  for (let inning = 1; inning <= Math.max(ours.length, theirs.length); inning++) for (const half of [0, 1] as const) {
    const total = s.line[half][inning - 1];
    if (total === undefined) continue;
    const [bat, field] = [s.teams[half], s.teams[1 - half]];
    const who = () => bat.batting[next[half]++ % bat.batting.length];
    const fielders = Object.values(field.fielding);
    const entry = (result: LogEntry['result'], more: Partial<LogEntry> = {}): LogEntry => ({ inning, half, batter: who(), pitcher: field.fielding.P, result, runs: [], outs: [], ...more });
    const on: string[] = [];
    let left = total;
    // The last half goes on until the winning run, if there is one
    const walkOff = half === 1 && inning === s.line[1].length && s.line[1].reduce((a, b) => a + b, 0) > s.line[0].reduce((a, b) => a + b, 0) && total > 0;
    const out = (i: number) => {
      const fielder = fielders[(n + i) % fielders.length];
      if ((n + i) % 3 === 0) {
        const e = entry('strikeout');
        s.log.push({ ...e, outs: [{ runner: e.batter, base: 1 }] as unknown as LogEntry['outs'] });
      } else {
        const e = entry((n + i) % 3 === 1 ? 'caught' : 'groundOut' as LogEntry['result'], { fielder, feet: (n + i) % 2 ? 60 : 160 });
        s.log.push({ ...e, outs: [{ runner: e.batter, base: 1 }] as unknown as LogEntry['outs'] });
      }
    };
    while (left > 0) {
      const kind = KINDS[n++ % KINDS.length];
      const most = Math.min(left, kind === 'homeRun' ? 4 : kind === 'walk' || kind === 'fly' || kind === 'ground' ? 1 : 3, 1 + (n % 4));
      const need = kind === 'homeRun' ? most - 1 : most;
      while (on.length < (kind === 'walk' ? 3 : need)) {
        const e = entry('single', { feet: 50 });
        on.push(e.batter);
        s.log.push(e);
      }
      const e = entry(kind === 'fly' ? 'caught' : kind === 'ground' ? ('groundOut' as LogEntry['result']) : kind, { ...(kind !== 'walk' && { feet: kind === 'homeRun' ? 210 : kind === 'triple' ? 170 : 90 + (n % 3) * 40 }), ...(['error', 'fly', 'ground'].includes(kind) && { fielder: fielders[n % fielders.length] }) });
      e.runs = [...on.splice(0, need), ...(kind === 'homeRun' ? [e.batter] : [])];
      if (!['homeRun', 'fly', 'ground'].includes(kind)) on.push(e.batter);
      left -= most;
      s.log.push(e);
    }
    for (let i = 0; i < stranded && !walkOff; i++) s.log.push(entry('single', { feet: 50 }));
    if (!walkOff) for (let i = 0; i < 3; i++) out(i);
  }
  return s;
}
/** Scores for every sort of match, ours then theirs. */
export const SCORES: Record<string, [number[], number[]]> = {
  bigWin: [[6, 8, 5, 6], [1, 0, 2, 0]], tightWin: [[2, 1, 0, 2], [1, 1, 1, 1]], tightLoss: [[1, 0, 2, 0], [1, 1, 0, 2]], heavyLoss: [[0, 1, 2, 0], [7, 9, 4, 3]], levelDraw: [[1, 0, 1, 0], [1, 0, 0, 1]],
  comeback: [[0, 1, 5, 4], [4, 3, 0, 1]], blown: [[6, 2, 0, 0], [0, 1, 3, 6]], seesawWin: [[2, 3, 3, 4], [3, 3, 3, 2]], seesawLoss: [[2, 3, 3, 1], [3, 1, 5, 2]], seesawDraw: [[3, 1, 4, 1], [1, 4, 1, 3]],
  caught: [[1, 0, 3, 4], [5, 2, 1, 0]], pegged: [[5, 3, 0, 0], [0, 1, 3, 4]], held: [[6, 1, 1, 0], [0, 1, 3, 3]], short: [[0, 1, 3, 4], [6, 2, 1, 0]], lateWin: [[1, 1, 1, 3], [2, 1, 1, 0]], lateLoss: [[2, 1, 1, 0], [1, 1, 1, 2]],
  goalless: [[0, 0, 0, 0], [0, 0, 0, 0]], nip: [[2, 2, 2, 1], [3, 2, 0, 1]], tuck: [[2, 2, 1, 0], [3, 2, 1, 0]], away: [[2, 1, 7, 0], [1, 0, 1, 2]],
  dull: [[1, 0, 0, 1], [0, 1, 0, 0]], nil: [[0, 0, 0, 0], [0, 0, 0, 1]], slow: [[0, 1, 1, 1], [1, 0, 1, 0]], steady: [[3, 1, 1, 2], [1, 1, 0, 1]], bothBig: [[5, 6, 5, 5], [6, 5, 5, 3]], drawBig: [[4, 5, 0, 5], [5, 4, 5, 0]], one: [[1, 1, 0, 1], [0, 0, 1, 0]],
  nudge: [[3, 0, 1, 1], [0, 1, 0, 1]], still: [[2, 0, 0, 2], [2, 0, 0, 1]], shut: [[4, 1, 5, 0], [0, 0, 0, 2]], early: [[1, 1, 2, 0], [2, 1, 1, 0]], five: [[2, 0, 3, 1, 2], [1, 3, 0, 2, 1]],
};
