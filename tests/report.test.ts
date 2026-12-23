import { beforeAll, describe, expect, it } from 'vitest';
import squad from '../data/basemakers.json';
import reports from '../data/reports.json';
import text from '../data/text.json';
import { matchFacts, ordinal, ourSide } from '../src/sim/facts';
import type { MatchState } from '../src/sim/match';
import { fill, FORMATS, lineNames, unlockedBy, writeReport, type Block, type Recent, type Report } from '../src/sim/report';
import { EVENTS } from '../src/sim/events';
import { isOver, newSeason, nextWeek, ourFixture, record, simulateFixture, toPlay, type Fixture } from '../src/sim/season';
import { DEFAULT_TEAM as US } from '../src/sim/edition';

/** Our matches from several seasons. Everyone else's scores are made up, which is quicker. */
const played: { match: MatchState; fixture: Fixture }[] = [];
const total = (m: MatchState, side: 0 | 1) => m.line[side].reduce((a, b) => a + b, 0);
const drawn = ({ match }: (typeof played)[number]) => total(match, 0) === total(match, 1);
// Slow when everything else is running too, so it has a minute.
beforeAll(() => {
  const plan = ['friendly', 'league', 'finals'].flatMap((difficulty) => [1, 2, 3, 4, 5, 6].map((seed) => ({ difficulty, seed })));
  // Draws are rare, so carry on until there is one to write about.
  for (let seed = 7; seed <= 30; seed++) plan.push({ difficulty: 'league', seed });
  for (const [i, { difficulty, seed }] of plan.entries()) {
    if (i >= 18 && played.some(drawn)) break;
    const s = newSeason(seed, seed);
    while (!isOver(s)) {
      const ours = ourFixture(s);
      if (ours) played.push({ fixture: ours, match: simulateFixture(s, ours, { difficulty }).state });
      for (const f of toPlay(s)) record(s, f, f.teams[0] < f.teams[1] ? [9, 4] : [4, 9]);
      nextWeek(s);
    }
  }
}, 60_000);
/** The computer rarely walks the same person twice, but someone patient with their thumb can. */
const patient = ({ match, fixture }: (typeof played)[number]) => {
  const copy = structuredClone(match);
  const quiet = copy.log.filter((e) => e.half === ourSide(copy) && !e.runs.length && !e.outs.length);
  const twice = quiet.find((e) => quiet.filter((x) => x.batter === e.batter).length > 1);
  for (const e of quiet) if (e.batter === twice?.batter) Object.assign(e, { result: 'walk', fielder: undefined, feet: undefined });
  return { match: copy, fixture };
};
/** Every event, whether or not it came up in these seasons. */
const eventful = (e: (typeof EVENTS)[number], i: number) => ({ fixture: played[i].fixture, match: { ...played[i].match, events: [{ event: e.id, choice: e.choices[0].id, outcome: 0, inning: e.phase === 'preMatch' ? 0 : 2, at: 5 }] } });
/** The computer never ends an innings early. The captain can. */
const early = ({ match, fixture }: (typeof played)[number]) => ({ fixture, match: { ...match, endedEarly: [{ inning: 2, half: ourSide(match) }] } });
const words = (b: Block): string[] => {
  switch (b.kind) {
    case 'list': return b.items;
    case 'rows': return b.rows.flat();
    case 'talk': return b.lines.map((l) => l.text);
    case 'panel': return [b.shout, b.caption];
    case 'adventure': return [b.intro, b.end, ...b.people.flatMap((p) => [p.scene, ...p.choices.flatMap((c) => [c.label, c.text])])];
    default: return [b.text];
  }
};
const all = (r: Report) => [r.title, ...r.blocks.flatMap(words)];

describe('filling in a line', () => {
  it('refuses to mention anything that did not happen', () => {
    expect(fill('{beamerBy} hit one.', {})).toBeNull();
    expect(fill('[won] Yes.', { lost: true })).toBeNull();
    expect(fill('[!won] No.', { won: true })).toBeNull();
    expect(fill('[won !close] {mvp} and {catches#catch#catches}.', { won: true, mvp: 'Tom', catches: 1 })).toBe('Tom and one catch.');
    expect(fill('{catches#catch#catches}', { catches: 12 })).toBe('12 catches');
  });
  it('starts sentences with a capital', () => expect(fill('{n#hit#hits}. {n#run#runs}.', { n: 2 })).toBe('Two hits. Two runs.'));
});

describe('facts', () => {
  it('agree with a plain recount of the log', () => {
    expect(played.length).toBeGreaterThan(100);
    for (const { match: s, fixture } of played) {
      const us = ourSide(s);
      expect(s.teams[us].id).toBe(US);
      const { match: f, innings, moments } = matchFacts(s, fixture);
      const name = (id: string) => (s.teams[0].players[id] ?? s.teams[1].players[id]).name;
      const runs = [0, 0];
      let beamers = 0, catches = 0, drops = 0, doubles = 0;
      const nights: Record<string, { hits: number; runs: number }> = {};
      for (const e of s.log) {
        runs[e.half] += e.runs.length;
        if (e.half === us) {
          if (e.result === 'homeRun') beamers++;
          const mine = (nights[name(e.batter)] ??= { hits: 0, runs: 0 });
          if (['single', 'double', 'triple', 'homeRun'].includes(e.result)) mine.hits++;
          mine.runs += e.runs.length;
        } else {
          if (e.result === 'caught' && e.fielder) catches++;
          if (e.result === 'error' && e.fielder) drops++;
          if (e.outs.length > 1) doubles++;
        }
      }
      expect([f.ourScore, f.theirScore]).toEqual([runs[us], runs[1 - us]]);
      expect([!!f.won, !!f.lost, !!f.drew]).toEqual([runs[us] > runs[1 - us], runs[us] < runs[1 - us], runs[0] === runs[1]]);
      expect([f.beamerCount ?? 0, f.catches ?? 0, f.drops ?? 0, f.doubles ?? 0]).toEqual([beamers, catches, drops, doubles]);
      expect([f.mvpHits ?? 0, f.mvpRuns ?? 0]).toEqual([nights[f.mvp as string]?.hits ?? 0, nights[f.mvp as string]?.runs ?? 0]);
      innings.forEach((i, n) => expect([i.facts.us, i.facts.them]).toEqual([s.line[us][n] ?? 0, s.line[1 - us][n] ?? 0]));
      if (f.bestNth) expect(s.line[us][innings.findIndex((i) => ordinal(i.number) === f.bestNth)]).toBe(f.bestRuns);
      for (const m of moments) {
        const e = s.log[m.at];
        expect(name((e.half === us ? e.batter : e.result === 'strikeout' ? e.pitcher : e.fielder)!)).toBe(m.who);
        expect(Object.values(s.teams[us].players).map((p) => p.name)).toContain(m.who);
      }
    }
  });
});

describe('reports', () => {
  it('can be written in every format for any match, with nothing left blank', () => {
    for (const [i, { match, fixture }] of played.entries()) for (const { id } of FORMATS) {
      const r = writeReport(match, id, { fixture: i % 3 ? fixture : undefined });
      const said = all(r);
      expect(said.length, id).toBeGreaterThan(5);
      for (const line of said) expect(line, id).not.toMatch(/undefined|null|NaN|[{}[\]#]|(?<!\.)\.\.(?!\.)| {2}|—/);
      if (id === 'comic') expect(r.blocks).toHaveLength(4);
      const [game] = r.blocks;
      if (game.kind === 'adventure') {
        expect(game.people.length).toBeGreaterThan(0);
        for (const p of game.people) expect(p.choices.map((c) => c.ending).sort()).toEqual(['back', 'bad', 'true']);
      }
    }
  });
  it('only use numbers from the match', () => {
    for (const { match: s, fixture } of played) {
      const { match, innings, moments } = matchFacts(s, fixture);
      const known = new Set(JSON.stringify([match, innings, moments]).match(/\d+/g));
      const jokes = new Set([...lineNames(US).map((x) => x.line), JSON.stringify(reports.moments)].flatMap((line) => line.replace(/\{[^}]*\}/g, '').match(/\d+/g) ?? []));
      for (const { id } of FORMATS) for (const line of all(writeReport(s, id, { fixture })).filter((x) => x !== s.teams[1 - ourSide(s)].name)) for (const n of line.match(/\d+/g) ?? []) expect(known.has(n) || jokes.has(n), `${id}: ${line}`).toBe(true);
    }
  });
  it('read differently ten times in a row', () => {
    // Whichever format is picked, no line comes back within the next match or two unless there is nothing else true to say.
    for (const { id } of FORMATS.filter((f) => !['comic', 'adventure', 'song'].includes(f.id))) {
      const recent: Recent = {};
      const ten = played.slice(0, 10).map(({ match, fixture }) => all(writeReport(match, id, { fixture, recent })));
      expect(new Set(ten.map((r) => r.join())).size).toBe(10);
      ten.slice(1).forEach((r, i) => {
        const same = r.filter((line) => line.length > 40 && ten[i].includes(line));
        expect(same.length / r.length, `${id}: ${same.join(' / ')}`).toBeLessThan(0.15);
      });
    }
  });
  it('never repeat a line inside one report, apart from a chorus', () => {
    for (const { match, fixture } of played.slice(0, 60)) for (const { id } of FORMATS) {
      const long = all(writeReport(match, id, { fixture })).filter((x) => x.length > 40 && !x.startsWith('So it') && id !== 'adventure');
      expect(new Set(long).size, id).toBe(long.length);
    }
  });
  it('are the same every time for the same match', () => {
    const { match, fixture } = played[3];
    expect(writeReport(match, 'dispatch', { fixture })).toEqual(writeReport(match, 'dispatch', { fixture }));
  });
  it('can use every line we have written', () => {
    const recent: Recent = {};
    for (let n = 0; n < 5; n++) for (const { match, fixture } of [...played, ...played.slice(0, 20).map(patient), ...played.slice(0, 20).map(early), ...EVENTS.map(eventful)]) for (const { id } of FORMATS) writeReport(match, id, { fixture, recent });
    const level = played.filter(drawn);
    for (let n = 0; n < 12; n++) for (const { match, fixture } of level) for (const { id } of FORMATS) writeReport(match, id, { fixture, recent });
    // The letters are answered in order, so the replies are not picked for themselves.
    const unused = lineNames(US).filter(({ id }) => !(id in recent) && !id.startsWith('magazine.reply')).map((x) => `${x.id} ${x.line}`);
    expect(unused).toEqual([]);
  });
  it('know the ground at every park, and only quote people happy to appear', () => {
    for (const { match } of played) expect(text.reportGround).toHaveProperty(match.ground);
    expect(squad.players.find((p) => p.id === 'dan')?.agreedToAppear).toBe(true);
  });
});

it('formats open up through the season', () => {
  expect(unlockedBy(0, [])).toEqual(['dispatch']);
  expect(unlockedBy(4, ['round3'])).toEqual(['dispatch', 'innings', 'review', 'epic-email']);
  expect(unlockedBy(7, ['last16'])).toContain('magazine');
  expect(unlockedBy(10, ['last16', 'quarterFinal', 'semiFinal', 'final'])).toHaveLength(FORMATS.length);
});
