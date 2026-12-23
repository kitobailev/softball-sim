import { describe, expect, it } from 'vitest';
import calendar from '../data/calendar.json';
import events from '../data/events.json';
import general from '../data/general.json';
import home from '../data/basemakers-reports.json';
import career from '../data/career.json';
import medals from '../data/medals.json';
import pub from '../data/pub.json';
import quiz from '../data/quiz.json';
import reports from '../data/reports.json';
import text from '../data/text.json';
import { beforeMatch, eventBy, EVENTS, outcomeOf } from '../src/sim/events';
import { matchFacts } from '../src/sim/facts';
import { Match } from '../src/sim/match';
import { opposition, ourSquad } from '../src/sim/team';
import { dayOf } from '../src/ui/seasonWords';

/** Everything in some data that a player might read. Notes and sources are for us. */
function words(data: unknown, key = ''): string[] {
  if (key === 'note' || key === 'basis') return [];
  if (typeof data === 'string') return [data];
  if (data && typeof data === 'object') return Object.entries(data).flatMap(([k, v]) => words(v, Array.isArray(data) ? key : k));
  return [];
}
const { note: _, ...summer } = calendar;
const DATED = /\b(19|20)\d\d\b|\bEngland\b|Croatia|Ghana|World Cup|\bEuros?\b|Olympic|Jubilee weekend|(Mon|Tues|Wednes|Thurs)day \d/;

describe('nothing says which year it is', () => {
  it('in anything a player can read', () => {
    const { title: __, ...rest } = text;
    for (const w of [summer, events.events, general, home, career, medals, pub, quiz, reports, rest].flatMap((d) => words(d))) expect(w).not.toMatch(DATED);
  });
  it('in when a week is', () => {
    expect(dayOf('round1')).toBe('Mid-May');
    expect(dayOf('round3')).toBe('Early June');
    expect(dayOf('final')).toBe('Early August');
  });
  it('and a strike can come in any week, not always the same one', () => {
    const when = new Set<string>();
    for (let seed = 0; seed < 600; seed++) for (const stage of ['round1', 'round2', 'round3', 'round4', 'round5']) if (beforeMatch(seed * 7919, { stage, competition: 'league', seen: [] })?.id === 'tube-strike') when.add(stage);
    expect(when.size).toBe(5);
  });
});
describe('a match saved when that event had its old name', () => {
  const old = { event: 'england-match', choice: 'stay', outcome: 0, inning: 0, at: 0 };
  it('still loads, plays and can be written about', () => {
    const m = Match.create(ourSquad('basemakers'), opposition('the-crabs'), 5, { user: 0, before: [old] });
    m.simulate();
    const again = new Match(JSON.parse(JSON.stringify(m.snapshot())));
    expect(outcomeOf(again.state.events[0]).say).toBeTruthy();
    expect(matchFacts(again.state)).toMatchObject({ match: { 'event-big-match': true } });
  });
  it('does not come round again under its new one', () => {
    expect(eventBy('england-match')).toBe(EVENTS.find((e) => e.id === 'big-match'));
    for (let seed = 0; seed < 400; seed++) expect(beforeMatch(seed * 7919, { stage: 'round5', competition: 'league', seen: ['england-match'] })?.id).not.toBe('big-match');
  });
});
