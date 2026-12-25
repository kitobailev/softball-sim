import skillData from '../../data/skills.json';
import text from '../../data/text.json';
import type { Player, Skills } from '../sim/config';
import type { LogEntry, Match } from '../sim/match';
import type { LivePlay } from '../sim/play';
import { h } from './dom';

export { text };
export type Role = 'bat' | 'pitch';

/** Which third of the scale a skill falls in: 1, 2 or 3. */
export function band(value: number) {
  return skillData.titleBands.findIndex(([lo, hi]) => value >= lo && value <= hi) + 1;
}

/** Skills as three blocks, with their title alongside if there is room. */
export function skillList(player: Player, ids: (keyof Skills)[], titles: boolean) {
  return h(
    'ul',
    { class: titles ? 'skills titled' : 'skills' },
    ...ids.map((id) => {
      const skill = skillData.skills.find((s) => s.id === id)!;
      const level = band(player.skills[id]);
      const title = skill.titles[level - 1];
      const blocks = h('span', { class: 'blocks', role: 'img', 'aria-label': title }, ...[1, 2, 3].map((n) => h('i', { class: n <= level ? 'on' : '' })));
      return h('li', {}, h('span', {}, skill.name), blocks, titles && h('b', {}, title));
    }),
  );
}

export const runsText = (n: number) => (n === 0 ? '' : n === 1 ? '1 run' : `${n} runs`);

/** The same play in the words for it. A catch in foul has some of its own. */
const kindOf = (entry: LogEntry) => (entry.foul ? 'foulCaught' : entry.result);

type Named = { fielder?: string; pitcher?: string };
/** One of the smaller things to say about a play. turn is how many plays there have been, so they take turns. A line that names somebody is skipped if there is nobody to name. */
function aside(role: Role, kind: string, turn: number, who: Named): string | null {
  const lines = ((text.also[role] as Record<string, string[]>)[kind] ?? []).filter((l) => (who.fielder || !l.includes('{fielder}')) && (who.pitcher || !l.includes('{pitcher}')));
  return lines.length ? lines[turn % lines.length].replace('{fielder}', who.fielder ?? '').replace('{pitcher}', who.pitcher ?? '') : null;
}
/** on says whether anyone was on base, who has to go back after a catch. */
export function resultText(entry: LogEntry, role: Role, on = false, turn = 0, who: Named = {}): [string, string] {
  let [big, small] = text.results[role][kindOf(entry)];
  small = aside(role, kindOf(entry), turn, who) ?? small;
  if (entry.result === 'caught' && !entry.foul && on) small = text.goBack;
  if (entry.outs.length === 2) big = text.doublePlay;
  if (entry.outs.length === 3) big = text.triplePlay;
  const far = entry.feet && entry.feet > 60 && ['single', 'double', 'triple', 'homeRun'].includes(entry.result);
  if (far) small = `${entry.feet} feet`;
  const runs = runsText(entry.runs.length);
  return [big, runs ? `${runs} in` : small];
}

/** What to say the moment somebody catches it, while everyone else goes back. */
export function caughtText(play: LivePlay, role: Role, turn = 0, who: Named = {}): [string, string] {
  const kind = play.foul ? 'foulCaught' : 'caught';
  const [big, small] = text.results[role][kind];
  return [big, !play.foul && play.runners.length > 1 ? text.goBack : (aside(role, kind, turn, who) ?? small)];
}

export function tickerText(match: Match, entry: LogEntry) {
  const [batting, fielding] = entry.half === 0 ? match.state.teams : [match.state.teams[1], match.state.teams[0]];
  const what = text.ticker[kindOf(entry)].replace('{fielder}', entry.fielder ? fielding.players[entry.fielder].name : '');
  const runs = runsText(entry.runs.length);
  return `${batting.players[entry.batter].name}: ${what}${runs ? `. ${runs}` : ''}`;
}
