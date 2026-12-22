import skillData from '../../data/skills.json';
import text from '../../data/text.json';
import type { Player, Skills } from '../sim/config';
import type { LogEntry, Match } from '../sim/match';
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

export function resultText(entry: LogEntry, role: Role): [string, string] {
  let [big, small] = text.results[role][entry.result];
  if (entry.outs.length === 2) big = text.doublePlay;
  if (entry.outs.length === 3) big = text.triplePlay;
  const far = entry.feet && entry.feet > 60 && ['single', 'double', 'triple', 'homeRun'].includes(entry.result);
  if (far) small = `${entry.feet} feet`;
  const runs = runsText(entry.runs.length);
  return [big, runs ? `${runs} in` : small];
}

export function tickerText(match: Match, entry: LogEntry) {
  const [batting, fielding] = entry.half === 0 ? match.state.teams : [match.state.teams[1], match.state.teams[0]];
  const what = text.ticker[entry.result].replace('{fielder}', entry.fielder ? fielding.players[entry.fielder].name : '');
  const runs = runsText(entry.runs.length);
  return `${batting.players[entry.batter].name}: ${what}${runs ? `. ${runs}` : ''}`;
}
