import { beforeAll, describe, expect, it } from 'vitest';
import squad from '../data/basemakers.json';
import reports from '../data/reports.json';
import text from '../data/text.json';
import { matchFacts, ordinal, ourSide } from '../src/sim/facts';
import type { MatchState } from '../src/sim/match';
import { fill, formOf, illustrated, lineNames, sentencesOf, writeReport, type Recent } from '../src/sim/report';
import { FORMATS, unlockedBy, type Block, type Report } from '../src/sim/reportStyles';
import { arcOf, runsOf } from '../src/sim/story';
import { AFTER, choosePictures } from '../src/sim/shots';
import { stageShot } from '../src/ui/art/staging';
import { EVENTS } from '../src/sim/events';
import { isOver, newSeason, nextWeek, ourFixture, record, simulateFixture, toPlay, type Fixture } from '../src/sim/season';
import { DEFAULT_TEAM as US } from '../src/sim/edition';
import { madeMatch, SCORES } from './madeMatches';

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
/** One of every sort of match, whichever side bats first. */
const made = () => Object.entries(SCORES).flatMap(([name, [ours, theirs]], i) => (['us', 'them'] as const).flatMap((first) => [0, 1, 2, 5].map((shift) => {
  const theyNeedNot = first === 'us' ? theirs.slice(0, -1).reduce((a, b) => a + b, 0) > ours.reduce((a, b) => a + b, 0) : false;
  const weNeedNot = first === 'them' ? ours.slice(0, -1).reduce((a, b) => a + b, 0) > theirs.reduce((a, b) => a + b, 0) : false;
  const { match, fixture } = played[(i * 5 + shift) % 40];
  return { name, fixture, match: madeMatch(match, weNeedNot ? ours.slice(0, -1) : ours, theyNeedNot ? theirs.slice(0, -1) : theirs, { first, shift, stranded: shift % 3 }) };
})));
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
    case 'picture': return [b.caption];
    case 'score': return [];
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
  it('says once and twice', () => expect(fill('{n#time#times}, {m#time#times}, {k#time#times}', { n: 1, m: 2, k: 3 })).toBe('Once, twice, three times'));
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
    for (const [i, { match, fixture }] of [...played, ...made()].entries()) for (const { id } of FORMATS) {
      const r = writeReport(match, id, { fixture: i % 3 ? fixture : undefined });
      const said = all(r);
      expect(said.length, id).toBeGreaterThanOrEqual(5);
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
      // Once round the bases is always 260 feet.
      const running = [0, 0];
      const scores = s.log.map((e) => (running[e.half] += e.runs.length));
      const known = new Set(JSON.stringify([match, innings, moments, arcOf(s), scores, 260]).match(/\d+/g));
      const jokes = new Set([...lineNames(US).map((x) => x.line), JSON.stringify(reports.moments), ...reports.lengths.map((l) => `${l.feet}`)].flatMap((line) => line.replace(/\{[^}]*\}/g, '').match(/\d+/g) ?? []));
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
  it('hardly ever say the same thing twice in ten reports, and see a running joke through', () => {
    const recent: Recent = {};
    const sentences = played.slice(0, 90).map(({ match, fixture }, i) => writeReport(match, FORMATS[i % FORMATS.length].id, { fixture, recent }).blocks.flatMap((b) => (b.kind === 'text' ? sentencesOf(b.text) : [])).filter((x) => x.split(' ').length > 3));
    const again = sentences.flatMap((said, i) => (i < 20 ? [] : said.filter((x) => sentences.slice(i - 10, i).some((before) => before.includes(x)))));
    expect(again.length / sentences.slice(20).flat().length).toBeLessThan(0.04);
    expect(new Set(played.slice(0, 40).map(({ match, fixture }) => all(writeReport(match, 'dispatch', { fixture }))[0])).size).toBeGreaterThan(15);

    // Whichever joke is started, its second and third parts are there too
    const jokes = lineNames(US).filter((x) => x.id.startsWith('thread.'));
    const parts = new Set(jokes.map((x) => x.id.split('#')[0]));
    for (const id of parts) for (const n of [1, 2, 3]) expect([...parts]).toContain(id.replace(/\d$/, `${n}`));
  });
  it('fill in only the ways of saying something that are true', () => {
    const line = '{who} <hit it {feet} feet|ran> <twice|once>.';
    expect(fill(line, { who: 'Tom' }, (able) => able.at(-1)!)).toBe('Tom ran once.');
    expect(fill(line, { who: 'Tom', feet: 90 })).toBe('Tom hit it 90 feet twice.');
    expect(fill("{team}'s bat", { team: "Charlie's Angels" })).toBe("Charlie's Angels' bat");
  });
  it('make no jokes about drinks', () => {
    // {snack} can be beer. Only lines written for drinks, or that would be true of anything, may name it then.
    for (const { id, line } of lineNames(US)) if (line.includes('{snack}') && !line.includes('snack-') && !/^(record|email\.list)#/.test(id)) throw new Error(`${id} ${line}`);
  });
  it('never repeat a line inside one report, apart from a chorus', () => {
    for (const { match, fixture } of played.slice(0, 60)) for (const { id } of FORMATS) {
      const long = all(writeReport(match, id, { fixture })).filter((x) => x.length > 40 && id !== 'adventure');
      // A song sings its chorus twice
      expect(new Set(long).size, id).toBe(long.length - (id === 'song' ? 1 : 0));
    }
  });
  it('are the same every time for the same match', () => {
    const { match, fixture } = played[3];
    expect(writeReport(match, 'dispatch', { fixture })).toEqual(writeReport(match, 'dispatch', { fixture }));
  });
  it('can use every line we have written', () => {
    const recent: Recent = {};
    // The plain ones are only for when there is nothing else left to say, and an encore needs a turn at the karaoke. See karaoke.test.ts.
    const wanted = lineNames(US).filter(({ id }) => !id.includes('.spare#') && !id.startsWith('karaoke.encore#'));
    const unused = () => wanted.filter(({ id }) => !(id in recent)).map((x) => `${x.id} ${x.line}`);
    const usual = [...played, ...played.slice(0, 20).map(patient), ...played.slice(0, 20).map(early), ...EVENTS.map(eventful), ...['gummy-bears', 'beer-lemonade'].flatMap((snack) => played.slice(0, 20).map(({ match, fixture }) => ({ match: { ...match, snack }, fixture })))];
    const league = (n: number, result: 'won' | 'lost') => Array.from({ length: n }, () => ({ competition: 'league' as const, result }));
    const draws = made().filter(drawn);
    const rounds = [
      () => {
        for (const { match, fixture } of usual) for (const { id } of FORMATS) writeReport(match, id, { fixture, recent });
      },
      () => {
        for (const [n, { match, fixture: drawn }] of made().entries()) {
          // Every round of the league, whatever these seasons happened to have
          const fixture = drawn.competition === 'league' ? { ...drawn, stage: `round${1 + (n % 5)}` } : drawn;
          const round = fixture.competition === 'league' ? Number(fixture.stage.slice(5)) - 1 : 0;
          for (const { id } of FORMATS) for (const form of [league(round, 'won'), league(round, 'lost'), [...league(round, 'won').slice(1), ...league(Math.min(round, 1), 'lost')]]) writeReport(match, id, { fixture, recent, form });
          for (const id of ['magazine', 'review']) writeReport(match, id, { recent });
        }
      },
      () => {
        for (const base of played.slice(0, 11)) for (const { match } of draws) for (const id of ['dispatch', 'epic-email', 'magazine', 'review']) writeReport({ ...match, venue: base.match.venue, ground: base.match.ground }, id, { fixture: base.fixture, recent });
      },
    ];
    // Rare lines need several goes. Stop as soon as there is nothing left to find.
    for (let n = 0; n < 5 && unused().length; n++) for (const write of rounds) if (unused().length) write();
    expect(unused()).toEqual([]);
  }, 240_000);
  it('know the ground at every park, and only quote people happy to appear', () => {
    for (const { match } of played) expect(text.reportGround).toHaveProperty(match.ground);
    expect(squad.players.find((p) => p.id === 'dan')?.agreedToAppear).toBe(true);
  });
});

it('never says that anyone scored on a catch, as nobody can', () => {
  for (const { match } of played) expect(match.log.filter((e) => e.result === 'caught' && (e.runs.length || e.outs.length > 1))).toEqual([]);
});

describe('the story of a match', () => {
  const prose = ({ blocks }: Report) => blocks.flatMap((b) => (b.kind === 'text' ? [b.text] : []));
  const told = (format: string) => [...played, ...made()].map(({ match, fixture }) => ({ match, arc: arcOf(match), report: writeReport(match, format, { fixture }) }));
  it('leaves out no innings that mattered', () => {
    for (const format of ['dispatch', 'innings']) for (const { match, arc, report } of told(format)) {
      const text = prose(report).join(' ').toLowerCase();
      for (const h of arc.halves.filter((h) => h.runs >= 5)) expect(text.includes(`${h.facts.rw}`) || text.includes(`${h.after[0]}-${h.after[1]}`) || text.includes(`${h.after[1]}-${h.after[0]}`) || text.includes(`${h.facts.by}`) || (h.after[0] === h.after[1] && /\blevel\b/.test(text)), `${format} ${match.line.join(' | ')} ${runsOf(h.runs)}: ${text}`).toBe(true);
    }
  });
  it('goes in order', () => {
    const nths = Array.from({ length: 12 }, (_, i) => ordinal(i + 1));
    for (const { report } of told('dispatch')) {
      // Between the opening and the awards, no innings is mentioned after a later one.
      const body = prose(report).slice(1).join(' ');
      const order = [...body.matchAll(new RegExp(`\\b(?:the|in) (${nths.join('|')})\\b(?! (?:out|base|league)|-)`, 'g'))].map((m) => nths.indexOf(m[1]));
      expect(order, body).toEqual([...order].sort((a, b) => a - b));
    }
    for (const { report } of told('epic-email')) {
      const shots = report.blocks.flatMap((b) => (b.kind === 'picture' ? [b.shot.at] : [])).slice(1);
      expect(shots).toEqual([...shots].sort((a, b) => a - b));
    }
  });
  it('never gives a score that one hit could not have led to', () => {
    for (const { report } of told('epic-email')) for (const text of prose(report)) {
      const m = text.match(/We were ([^,.]+), with (?:(?!Then).)*?we were ([^,.]+)\./);
      if (!m) continue;
      const gap = (x: string) => { const [, a, b, way] = x.match(/(\d+)-(\d+)(?: (up|down))?/)!; return way === 'down' ? Number(b) - Number(a) : Number(a) - Number(b); };
      expect(gap(m[2]) - gap(m[1]), text).toBeLessThanOrEqual(4);
    }
  });
  it('only ever says that a team is up or down, never the score', () => {
    for (const id of ['dispatch', 'innings', 'epic-email', 'magazine']) for (const { report } of told(id)) {
      for (const line of sentencesOf(prose(report).join(' ')).filter((x) => !x.includes(' went from '))) expect(line).not.toMatch(/\b(?:[Ii]t (?:is|was|stays|stayed)|(?:made|makes?|leaves?|left) it|at|to|only|\. Still) \d+-\d+ (?:up|down)\b/);
    }
  });
  it('does not give the same score twice running', () => {
    for (const { report, arc } of told('dispatch')) for (const text of prose(report)) {
      const sentences = sentencesOf(text);
      for (const lead of new Set(arc.halves.map((h) => `${h.facts.lead}`))) sentences.forEach((x, i) => {
        if (i && x.includes(`still ${lead}`)) expect(sentences[i - 1].includes(` ${lead}`), text).toBe(false);
      });
    }
  });
  it('says a or an as it should', () => expect([fill('A {n}-4 win', { n: 8 }), fill('a {n}-9 loss', { n: 11 }), fill('a {n}-1 win', { n: 10 })]).toEqual(['An 8-4 win', 'An 11-9 loss', 'A 10-1 win']));
  it('does not keep starting the same way', () => {
    for (const format of ['dispatch', 'epic-email', 'innings']) {
      let runs = 0, all = 0;
      for (const { report } of told(format)) {
        const starts = prose(report).flatMap(sentencesOf).map((s) => s.split(' ').slice(0, 2).join(' '));
        all += starts.length;
        runs += starts.filter((s, i) => i > 0 && s === starts[i - 1]).length;
        const most = Math.max(...starts.map((s) => starts.filter((x) => x === s).length));
        expect(most, `${format}: ${starts.join(' / ')}`).toBeLessThanOrEqual(5);
      }
      expect(runs / all, format).toBeLessThan(0.03);
    }
  });
  it('makes it plain what a big play did', () => {
    // A play named halfway through a sentence is hard to follow if the sentence then carries on about it.
    const carriesOn = Object.values(reports.lines).flat().filter((line) => /[^\]] \{mainN\}(?![,.])|\{mainN\},? (among|included|in there)/.test(line));
    expect(carriesOn).toEqual([]);
    // Their runners have no names, so they have to be called runners.
    const theirs = played.flatMap(({ match }) => arcOf(match).halves.filter((h) => !h.ours).flatMap((h) => h.plays.flatMap((p) => (p.facts.in ? [p.facts.in] : []))));
    expect(new Set(theirs)).toEqual(new Set(['a runner', 'two runners', 'three runners'].filter((x) => theirs.includes(x))));
    expect(theirs).toContain('a runner');
  });
  it('sounds like the result', () => {
    const glad = /\bwe won\b|\bwin over\b|enjoying themselves|never looked back|only one side dancing|so we are still perfect/i;
    const sad = /\bwe lost\b|beat us|chins up|got away from us for good|long faces/i;
    for (const format of ['dispatch', 'epic-email', 'magazine', 'song', 'comic', 'review']) for (const { match, report } of told(format)) {
      const text = all(report).join(' ');
      const { won, lost } = matchFacts(match).match;
      if (!won) expect(text, format).not.toMatch(glad);
      if (!lost) expect(text, format).not.toMatch(sad);
    }
  });
  it('says what it means for the season only when it knows', () => {
    const season = played.slice(0, played.findIndex((x, i) => i > 0 && x.fixture.competition === 'friendly'));
    const i = season.findIndex((x) => x.fixture.stage === 'round3');
    const text = (form?: ReturnType<typeof formOf>) => all(writeReport(season[i].match, 'dispatch', { fixture: season[i].fixture, form })).join(' ');
    const wins = [...formOf(season.slice(0, i + 1))].filter((x) => x.competition === 'league' && x.result === 'won').length;
    expect(formOf(season.slice(0, i)).filter((x) => x.competition === 'league')).toHaveLength(2);
    expect(text(formOf(season.slice(0, i)))).toMatch(wins ? /win/ : /./);
    expect(text()).not.toMatch(/three wins|two wins|one win/);
  });
});

describe('pictures in a report', () => {
  it('show what happened, with whoever did it, and come in the right place', () => {
    for (const { match, fixture } of played) {
      const us = ourSide(match);
      const shots = choosePictures(match, arcOf(match));
      expect(shots.length).toBeGreaterThanOrEqual(2);
      expect(shots.length).toBeLessThanOrEqual(3);
      const name = (id: string) => (match.teams[0].players[id] ?? match.teams[1].players[id]).name;
      for (const shot of shots.filter((x) => x.at < AFTER)) {
        const e = match.log[shot.at];
        const who = shot.type === 'strikeout' ? e.pitcher : ['catch', 'double'].includes(shot.type) ? e.fielder! : e.batter;
        expect(name(who)).toBe(shot.facts.who);
        expect(e.half === us).toBe(shot.type === 'hit');
        const scene = stageShot(match, shot);
        expect(scene.venue).toBe(match.venue);
        expect(scene.people.length).toBeGreaterThan(1);
        for (const p of scene.people) for (const v of [p.x, p.y, p.pose.face]) expect(Number.isFinite(v)).toBe(true);
      }
      const { blocks } = writeReport(match, 'dispatch', { fixture });
      expect(blocks.slice(0, 2).map((b) => b.kind)).toEqual(['picture', 'score']);
      const pictures = blocks.flatMap((b) => (b.kind === 'picture' ? [b] : []));
      expect(pictures).toHaveLength(shots.length);
      for (const { caption } of pictures) expect(caption.length).toBeGreaterThan(5);
    }
  });
  it('lift the cup only when we have won one', () => {
    for (const { match, fixture } of played) {
      const cup = writeReport(match, 'dispatch', { fixture }).blocks.some((b) => b.kind === 'picture' && b.shot.type === 'cup');
      expect(cup).toBe(fixture.stage === 'final' && !!matchFacts(match, fixture).match.won);
    }
  });
  it('are added to reports written before there were any, without changing a word', () => {
    const { match } = played[2];
    const old: Report = { format: 'dispatch', title: 'An old one', blocks: [{ kind: 'text', text: 'One.' }, { kind: 'heading', text: 'Two' }, { kind: 'list', items: ['Three'] }, { kind: 'talk', lines: [{ who: 'q', text: 'Four?' }] }] };
    const now = illustrated(old, match);
    expect(now.blocks.filter((b) => b.kind !== 'picture' && b.kind !== 'score')).toEqual(old.blocks);
    expect(now.blocks.filter((b) => b.kind === 'picture').length).toBeGreaterThanOrEqual(2);
    expect(illustrated(now, match)).toBe(now);
    const comic: Report = { format: 'comic', title: 'x', blocks: [{ kind: 'panel', moment: 'end', shout: '', caption: 'y' }] };
    expect(illustrated(comic, match)).toBe(comic);
  });
});

it('formats open up through the season', () => {
  expect(unlockedBy(0, [])).toEqual(['dispatch']);
  expect(unlockedBy(4, ['round3'])).toEqual(['dispatch', 'innings', 'review', 'epic-email']);
  expect(unlockedBy(7, ['last16'])).toContain('magazine');
  expect(unlockedBy(10, ['last16', 'quarterFinal', 'semiFinal', 'final'])).toHaveLength(FORMATS.length);
});
