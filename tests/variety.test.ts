import { expect, it } from 'vitest';
import { matchTuning } from '../src/sim/config';
import { duringMatch, EVENTS } from '../src/sim/events';
import type { LogEntry } from '../src/sim/match';
import { TEAMS } from '../src/sim/teams';
import { resultText } from '../src/ui/words';

it('something that has happened lately does not happen again while there is anything else', () => {
  const inMatch = EVENTS.filter((e) => e.phase === 'inMatch' && !e.wetOnly).map((e) => e.id);
  const seen = inMatch.slice(0, matchTuning.flow.rememberEvents);
  const found = Array.from({ length: 300 }, (_, seed) => duringMatch(seed, false, seen)?.id).filter(Boolean);
  expect(found.length).toBeGreaterThan(120);
  for (const id of found) expect(seen).not.toContain(id);
  expect(Array.from({ length: 60 }, (_, seed) => duringMatch(seed, false, inMatch)).some(Boolean)).toBe(true);
});
it('one-off matches visit every team before meeting anybody again', () => {
  const others = TEAMS.length - 1;
  expect(new Set(Array.from({ length: others }, (_, n) => (n * matchTuning.opponentStep) % others)).size).toBe(others);
});
it('the same result is not described the same way twice running, and never names nobody', () => {
  const entry = { inning: 1, half: 0, batter: 'a', pitcher: 'b', result: 'caught', runs: [], outs: [] } as LogEntry;
  for (const role of ['bat', 'pitch'] as const) for (const result of ['caught', 'strikeout', 'forceOut', 'walk', 'single'] as const) {
    const said = Array.from({ length: 12 }, (_, turn) => resultText({ ...entry, result }, role, false, turn, { fielder: 'Sam', pitcher: 'Ravi' })[1]);
    said.forEach((s, i) => i && expect(s).not.toBe(said[i - 1]));
    for (let turn = 0; turn < 6; turn++) expect(resultText({ ...entry, result }, role, false, turn).join(' ')).not.toContain('{');
  }
});
