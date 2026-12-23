import { describe, expect, it } from 'vitest';
import { fixtures, newSeason, nextWeek, ourFixture, record, toPlay, weekOf, type SeasonState } from '../src/sim/season';
import { DEFAULT_TEAM as US } from '../src/sim/edition';
import { stakes, verdict } from '../src/ui/seasonWords';

/** Plays a season where we win every match until `loseAt`. Collects what was said each week. */
function season(loseAt: string) {
  const s: SeasonState = newSeason(11);
  const said: Record<string, { before: string; after: string }> = {};
  while (weekOf(s)) {
    const { stage } = weekOf(s)!;
    const ours = ourFixture(s);
    const before = ours ? stakes(s, ours) : '';
    for (const f of toPlay(s)) {
      const first = f.teams.includes(US) ? (f.teams[0] === US) === (stage !== loseAt) : f.teams[0] < f.teams[1];
      record(s, f, first ? [9, 4] : [4, 9]);
    }
    if (fixtures(s).length) said[stage] = { before, after: verdict(s) };
    nextWeek(s);
  }
  for (const line of Object.values(said).flatMap((x) => [x.before, x.after])) expect(line).not.toMatch(/undefined|\{/);
  return said;
}

describe('what a match means', () => {
  it('follows a season all the way to the Cup', () => {
    const said = season('never');
    expect(said.preseason.before).toContain('does not count');
    expect(said.round1.before).toContain('top two');
    expect(said.round2.before).toBe('You are 1st in League 5, in line for the Cup.');
    expect(said.round5.after).toBe('You finish 1st. Into the Cup!');
    expect(said.last16).toEqual({ before: 'Win to reach the quarter-finals.', after: 'You are through to the quarter-finals!' });
    expect(said.final).toEqual({ before: 'Win, and the Cup is yours.', after: 'You have won the Cup!' });
  });
  it('explains the second chance after losing in the last 16', () => {
    const said = season('last16');
    expect(said.last16.after).toContain('second chance');
    expect(said.final.after).toBe('You have won the Second chance!');
  });
  it('says when we are out, and that the week was free afterwards', () => {
    const said = season('semiFinal');
    expect(said.semiFinal.after).toBe('You are out in the semi-finals.');
    expect(said.final.after).toBe('You had no match this week.');
  });
});
