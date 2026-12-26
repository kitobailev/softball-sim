// Checks that everything in data/ is consistent. Run: node tools/validate-data.mjs
import { readFileSync } from 'node:fs';
const load = (n) => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url), 'utf8'));
const [rules, teams, squad, skills, venues, calendar, events, history, reports, vibes] =
  ['rules', 'teams', 'basemakers', 'skills', 'venues', 'calendar', 'events', 'history', 'report-formats', 'vibes'].map(load);
const errors = [];
const check = (ok, msg) => { if (!ok) errors.push(msg); };
const unique = (list, what) => check(new Set(list).size === list.length, `Duplicate ${what}`);

// Teams
const teamIds = teams.teams.map((t) => t.id);
unique(teamIds, 'team id');
check(teams.teams.length === rules.season.leagues * rules.season.teamsPerLeague, 'Wrong number of teams');
for (let l = 1; l <= rules.season.leagues; l++) {
  const finishes = teams.teams.filter((t) => t.league === l).map((t) => t.record2026.finish).sort();
  check(finishes.join() === '1,2,3,4,5,6', `League ${l} finishes are wrong`);
}
let scored = 0, conceded = 0;
for (const t of teams.teams) {
  const r = t.record2026;
  scored += r.runsFor; conceded += r.runsAgainst;
  check(r.won + r.drawn + r.lost === r.played, `${t.name}: results do not add up`);
  check(r.points === r.won * rules.season.points.win + r.drawn * rules.season.points.draw, `${t.name}: points are wrong`);
  check(t.strength >= 1 && t.strength <= 10, `${t.name}: strength out of range`);
}
check(scored === conceded, 'Runs scored and conceded do not match');

// Players
const skillIds = skills.skills.map((s) => s.id);
const playerIds = squad.players.map((p) => p.id);
const everyone = [...squad.players, ...squad.legends];
unique(everyone.map((p) => p.id), 'player or legend id');
for (const p of everyone) {
  check(Object.keys(p.skills).sort().join() === [...skillIds].sort().join(), `${p.name}: skill list is wrong`);
  const v = Object.values(p.skills);
  if (p.ignoresSkillTotal) check(v.every((n) => n === skills.max), `${p.name}: should have the maximum in every skill`);
  check(p.ignoresSkillTotal || v.reduce((a, b) => a + b, 0) === skills.startingTotal, `${p.name}: skills must total ${skills.startingTotal}`);
  check(p.ignoresSkillTotal || v.every((n) => Number.isInteger(n) && n >= skills.startingMin && n <= skills.startingMax), `${p.name}: a skill is outside ${skills.startingMin}-${skills.startingMax}`);
  check(p.positions.every((x) => x in rules.positions), `${p.name}: unknown position`);
  check(p.trait?.name && p.trait?.effect, `${p.name}: trait is incomplete`);
}
check(squad.legends.some((l) => l.id === squad.legendRules.secretCode.legend), 'Secret code points to an unknown legend');
for (const l of squad.legends) check(l.unlock in squad.legendRules.unlocks, `${l.name}: unknown unlock`);
for (const [name, lineup] of [['Default', squad.defaultLineup], ['Cup final', squad.cupFinal2026Lineup]]) {
const { fielding, batting } = lineup;
check(Object.keys(fielding).sort().join() === Object.keys(rules.positions).sort().join(), `${name} line-up does not fill every position`);
check([...Object.values(fielding)].sort().join() === [...batting].sort().join(), `Fielders and batters differ in the ${name} line-up`);
batting.forEach((id) => check(playerIds.includes(id), `Unknown player in line-up: ${id}`));
for (const s of lineup.plannedSubstitutions ?? []) check(playerIds.includes(s.on) && !batting.includes(s.on) && fielding[s.position] === s.off, `${name} line-up has a bad substitution`);
}

// Knockouts: every first and second place appears once, and the real 2026 Cup run fits the bracket
const seeds = rules.knockouts.cupLast16.flat();
unique(seeds, 'Cup seed');
check(seeds.length === 16 && seeds.every((s) => /^[1-8]-[12]$/.test(s)), 'Cup bracket is wrong');
const byId = Object.fromEntries(teams.teams.map((t) => [t.id, t]));
const slot = (id) => seeds.indexOf(`${byId[id].league}-${byId[id].record2026.finish}`);
const me = slot('basemakers');
['last16', 'quarterFinal', 'semiFinal', 'final'].forEach((stage, i) => {
  const opp = slot(history.results2026.find((r) => r.stage === stage).opponent);
  check(opp >= 0 && me >> (i + 1) === opp >> (i + 1) && me >> i !== opp >> i, `Bracket does not fit the real ${stage}`);
});

// Everything else
const stages = calendar.weeks.map((w) => w.stage);
for (const s of [...rules.knockouts.rounds, 'round1', 'round5']) check(stages.includes(s), `Calendar has no ${s}`);
check(calendar.weeks.every((w, i, a) => i === 0 || a[i - 1].day < w.day), 'Calendar is out of order');
const draw = load('draw');
check(draw.worth.place.length === rules.season.teamsPerLeague && draw.worth.place.every((x, i, a) => i === 0 || a[i - 1] > x), 'Every league place needs a worth, best first');
check(['cup', 'plate', 'shield', 'bluestepCup'].every((c) => draw.worth.win[c] > 0), 'Every competition needs a worth for a win');
check(draw.lastSeasonShare > 0.5 && draw.lastSeasonShare < 1, 'The draw should go mostly on last season');
check(rules.season.tieBreakers.at(-1) === 'lots', 'The last tie-breaker must always give an answer');
check(calendar.groundShiftDays.min <= calendar.groundShiftDays.max, 'The weather range is the wrong way round');
const quiz = load('quiz');
unique(quiz.questions.map((q) => q.ask), 'quiz question');
for (const q of quiz.questions) {
  check(q.answers.length === 3 && new Set(q.answers).size === 3, `Needs three different answers: ${q.ask}`);
  if (!q.rule) continue;
  const [part, key, want] = q.rule;
  const now = (rules[part] ?? rules.season[part])[key];
  const same = want && typeof want === 'object' ? Object.entries(want).every(([k, v]) => now[k] === v) : now === want;
  check(same, `The rules no longer say so: ${q.ask}`);
}
const book = load('rulebook');
const written = book.sections.flatMap((s) => s.rules);
unique(written.map((r) => r.n), 'rule number');
for (const r of written) {
  check(book.pages.some((p) => p.id === r.page), `Rule ${r.n} does not say which page it is from`);
  for (const [fact, path] of Object.entries(r.from ?? {})) check(r.facts?.[fact] === path.reduce((at, key) => at?.[key], rules), `Rule ${r.n} and rules.json disagree about ${fact}`);
}
check(!JSON.stringify([book, load('rule-questions')]).includes('\u2014'), 'There is an em dash in the rule book');
const asks = load('rule-questions').questions;
unique(asks.map((q) => q.id), 'rule question');
for (const q of asks) {
  const rule = written.find((r) => r.n === q.rule);
  check(rule?.facts?.[q.fact] === q.is, `The rule book does not back up the answer to ${q.id}`);
  check(q.answers.length === 3 && new Set(q.answers).size === 3, `Needs three different answers: ${q.id}`);
  check(!q.play || [1, 2, 3].includes(q.level), `How hard is ${q.id}?`);
}
for (const s of book.sections) check(asks.filter((q) => s.rules.some((r) => r.n === q.rule)).length >= 4, `Not enough questions about ${s.name}`);
const umpires = load('appeals').calls;
check(!JSON.stringify(umpires).includes('\u2014'), 'There is an em dash in the appeals');
unique(umpires.map((c) => c.id), 'umpire call');
for (const c of umpires) {
  check(written.find((r) => r.n === c.rule)?.facts?.[c.fact] === c.is, `The rule book does not back up the call ${c.id}`);
  check(c.reasons.length === 3 && new Set(c.reasons).size === 3, `Needs three different reasons: ${c.id}`);
  check(c.when === 'leadOff' || (c.mistake ? c.wrong && c.wrong !== c.right : !c.wrong), `Is ${c.id} a mistake or not?`);
}
for (const mistake of [true, false]) for (const when of ['weBat', 'theyBat']) check(umpires.some((c) => c.mistake === mistake && c.when === when), `No umpire call for ${when}`);
const ladder = load('career');
check(ladder.calls.ask.length === ladder.rungs.length && ladder.calls.level.length === ladder.rungs.length, 'Every rung needs a number of calls and a level');
const prep = load('prep');
for (const [part, list] of Object.entries(prep.options)) {
  unique(list.map((x) => x.id), `${part} id`);
  check(list.filter((x) => x.usual).length === 1, `${part} needs one usual choice`);
  check(list.every((x) => part === 'costume' || Object.keys(x.effects).length), `Every choice of ${part} must change something`);
}
for (const t of prep.options.tunes) check(load('sound').tunes[t.id], `There is no tune called ${t.id}`);
unique(events.events.map((e) => e.id), 'event id');
for (const e of events.events) {
  check(e.choices.filter((c) => c.usual).length === 1, `${e.name} needs one usual choice`);
  for (const c of e.choices) {
    check(!c.usual || !(c.leagueOnly || c.outcomes.some((o) => o.effects.walkover)), `${e.name}: the usual choice must always be possible`);
    check(c.outcomes.length && Math.abs(c.outcomes.reduce((sum, o) => sum + (o.chance ?? 1), 0) - 1) < 1e-9, `${e.name}: the chances of ${c.id} do not add up to 1`);
    check(c.outcomes.every((o) => Object.keys(o.effects).length), `${e.name}: ${c.id} changes nothing`);
  }
  for (const format of ['dispatch', 'innings', 'email']) check(load('reports').lines[`${format}.${e.phase === 'preMatch' ? 'before' : 'event'}`].some((l) => l.startsWith(`[event-${e.id}]`)), `${format} has nothing to say about ${e.name}`);
}
unique(reports.formats.map((f) => f.id), 'report format id');
unique(venues.venues.map((v) => v.id), 'venue id');
const lines = load('reports');
const pools = Object.keys(lines.lines);
for (const f of reports.formats) {
  const used = JSON.stringify(lines.formats[f.id] ?? '').match(/"[a-z]+\.[a-z0-9.]+"/g) ?? [];
  check(lines.formats[f.id], `${f.name} has no parts in reports.json`);
  for (const u of used) check(pools.includes(JSON.parse(u)), `${f.name} uses lines that do not exist: ${u}`);
  check(reports.unlocks[f.unlock], `${f.name} does not say when it opens`);
  check(f.style?.paper && f.style.ink && f.style.accent && reports.fonts[f.style.face], `${f.name} has no style`);
}
check(!JSON.stringify([lines, load('text')]).includes('\u2014'), 'There is an em dash in the game text');
for (const [type, m] of Object.entries(lines.moments)) check(m.choices.map((c) => c[2]).sort().join() === 'back,bad,true', `The ${type} adventure needs one true, one bad and one going back`);
check(vibes.start >= vibes.min && vibes.start <= vibes.max, 'Vibes start is out of range');
for (const r of history.results2026) check(teamIds.includes(r.opponent), `Unknown opponent: ${r.opponent}`);
for (const m of history.leagueMvps) check(everyone.some((p) => p.id === m.player), `Unknown league MVP: ${m.player}`);
for (const m of history.mvps2026) check(playerIds.includes(m.player), `Unknown MVP: ${m.player}`);
for (const [id, runs] of Object.entries(history.cupFinal2026ByInnings)) {
  const f = history.results2026.find((r) => r.stage === 'final');
  check(runs.reduce((a, b) => a + b, 0) === (id === 'basemakers' ? f.for : f.against), `Final innings do not add up for ${id}`);
}
const hex = JSON.stringify([venues, squad.kit]).match(/"#[^"]*"/g) ?? [];
check(hex.every((c) => /^"#[0-9A-F]{6}"$/.test(c)), 'A colour is not a valid hex code');

// At bat tuning
const atBat = load('at-bat');
const match = load('match');
const names = load('names');
check(match.opponents.length > 1 && match.opponents.every((id) => teamIds.includes(id)), 'Unknown opponent in match.json');
unique(match.alignments.map((a) => a.id), 'alignment id');
for (const a of match.alignments) {
  check(Object.keys(a.positions).sort().join() === Object.keys(rules.positions).sort().join(), `${a.name} alignment does not place all ten fielders`);
  for (const [pos, [x, y]] of Object.entries(a.positions)) check(pos === 'C' || Math.abs(x) <= y, `${a.name} alignment has ${pos} in foul ground`);
}
unique(match.difficulties.map((d) => d.id), 'difficulty id');
for (const d of match.difficulties) check(['batting', 'fielding'].every((k) => Number.isFinite(d.simulatedBoost?.[k])), `${d.name} has no strength for simulated matches`);
for (const r of rules.knockouts.rounds) check(match.opponentSkillTotal.laterRounds[r] >= 0, `No strength is set for ${r}`);
for (const id of [match.defaultDifficulty, match.firstDifficulty, match.stepUp.from, match.stepUp.to]) check(match.difficulties.some((d) => d.id === id), `Unknown difficulty: ${id}`);
for (const n of names.first) check(!everyone.some((p) => p.name.split(' ')[0] === n), `Made-up player shares a Basemaker's name: ${n}`);
const venue = venues.venues.find((v) => v.id === atBat.venue);
check(venue?.groundStages?.some((g) => g.id === atBat.groundStage), 'At bat uses an unknown venue or ground stage');
for (const v of venues.venues.filter((v) => v.use?.includes('quiz'))) check(load('rooms').rooms.some((r) => r.id === v.room), `${v.name} has no room to go into`);
for (const v of venues.venues.filter((v) => v.map)) check(v.about && v.map.x > 0 && v.map.x < 320 && v.map.y > 29 && v.map.y < 170, `${v.name} is off the map, or has nothing said about it`);
for (const v of venues.venues.filter((v) => v.type === 'match')) check(v.map?.size?.length === 2, `${v.name} is not on the map`);
for (const v of venues.venues.filter((v) => v.type === 'match')) check(v.art && v.groundStages?.every((g) => g.groundBallSpeed > 0 && g.bare >= 0 && g.bare <= 1), `${v.name} needs art and a ground`);
const FEATURES = readFileSync(new URL('../src/ui/art/parks.ts', import.meta.url), 'utf8');
for (const v of venues.venues.filter((v) => v.type === 'match' && v.art)) {
  check(v.art.belt > 0 && v.art.trees?.length > 0 && v.art.trees.every((t) => t.height > 0 && t.width > 0 && t.at >= -0.1 && t.at <= 1.1), `${v.name} has a tree that cannot be drawn`);
  for (const f of v.art.features) check(new RegExp(`^  ${f.type}: \\['(back|mid|front|frame)'`, 'm').test(FEATURES), `${v.name} has a feature that cannot be drawn: ${f.type}`);
}
const looks = load('looks');
for (const p of everyone) if (p.look) {
  check(!p.look.skin || looks.skin[p.look.skin], `${p.name} has an unknown skin colour`);
  check(!p.look.hair || looks.hair[p.look.hair], `${p.name} has an unknown hair colour`);
  check(p.look.accessories.every((a) => looks.accessories.includes(a)), `${p.name} has an accessory that cannot be drawn yet`);
  check(!p.look.style || looks.styles.includes(p.look.style), `${p.name} has an unknown hair style`);
}
for (const p of everyone) for (const what of p.look?.always ?? []) check(what in looks.always && what !== 'note', `${p.name} always has something on that cannot be drawn: ${what}`);
// Keith's rule: Will always wears jorts, and nobody else ever does.
const jorts = everyone.filter((p) => JSON.stringify([p.look?.always, p.look?.accessories]).includes('jorts')).map((p) => p.id);
check([...new Set(jorts)].join() === 'will' && squad.players.find((p) => p.id === 'will').look.always?.includes('jorts'), `Only Will has jorts, always: ${jorts.join(', ') || 'nobody'}`);
const outside = everyone.find((p) => p.id === squad.waiting.who);
check(outside?.agreedToAppear === true, 'Whoever is outside the office has to be happy to appear');
unique(atBat.pitchers.map((p) => p.id), 'pitcher id');
check(atBat.pitchers.every((p) => p.pitching >= 1 && p.pitching <= skills.max), 'A pitcher is outside the skill range');

const { meter } = atBat.pitch;
const arc = load('rules').pitch.arcFeet;
check(meter.gold.from.every((ft) => ft - meter.forgive > arc.min) && meter.gold.to.every((ft) => ft + meter.forgive < arc.max), 'The gold band must stay inside the legal arc, or a pitch let go in it could be a ball');
check(meter.gold.from.every((ft, i) => ft < meter.gold.to[i]), 'The gold band is upside down');
check(meter.aim.limit > atBat.strikeZone.halfWidth, 'A pitch must be able to go off the plate');

if (errors.length) { console.error(`${errors.length} problem(s):\n- ${errors.join('\n- ')}`); process.exit(1); }
const waiting = everyone.filter((p) => p.agreedToAppear === null).length;
console.log(`Data is consistent: ${teamIds.length} teams, ${playerIds.length} players, ${squad.legends.length} legends. Still to ask about appearing: ${waiting}.`);
