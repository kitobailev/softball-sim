// Plays whole matches by hand, or as near as a script can: the real game in a real browser, through the buttons a thumb would use.
// Prints how it goes for a weak, a middling and a strong player on every level.
//   npm run played                         12 matches each
//   npm run played -- 24                   more of them
//   npm run played -- 24 league middling   only that row
//   npm run played -- 24 league all match.fielding.reaction=0.5   try out a change to data/match.json (match.) or data/at-bat.json (bat.), or how someone plays (person.)
//   npm run played -- 24 league all every   fielding every batter by hand, not only the key moments
import { chromium } from '@playwright/test';
import { availableParallelism } from 'node:os';
import { preview } from 'vite';

/** Spreads, end to end: seconds of timing, feet of aim, share of bad pitches swung at, seconds of timing for a catch, and seconds of letting go of a pitch. edges and tempts are the shares of pitches aimed near the edge of the plate, and just off it with two strikes. */
const PLAYERS = {
  weak: { timing: 0.5, aim: 1.2, chase: 0.4, catching: 0.7, release: 0.5, edges: 0, tempts: 0 },
  middling: { timing: 0.4, aim: 0.95, chase: 0.35, catching: 0.6, release: 0.36, edges: 0.3, tempts: 0.15 },
  strong: { timing: 0.3, aim: 0.7, chase: 0.3, catching: 0.5, release: 0.24, edges: 0.5, tempts: 0.4 },
  // Better than the script used in the tests. Only played if asked for.
  sharp: { timing: 0.16, aim: 0.5, chase: 0.15, catching: 0.3, release: 0.16, edges: 0.6, tempts: 0.5 },
};
const LEVELS = ['friendly', 'league', 'finals'];
const args = process.argv.slice(2).filter((a) => a !== 'every');
const every = process.argv.includes('every');
const changes = args.filter((a) => a.includes('=')).map((a) => a.split('='));
const [count = '12', level = 'all', who = 'all'] = args.filter((a) => !a.includes('='));
const n = Number(count);
const levels = level === 'all' ? LEVELS : level.split(',');
const players = who === 'all' ? ['weak', 'middling', 'strong'] : who.split(',');

const jobs = levels.flatMap((l) => players.flatMap((p) => Array.from({ length: n }, (_, i) => ({ level: l, player: p, seed: 1000 + i * 77 }))));
const server = await preview({ preview: { port: 4199 }, logLevel: 'silent' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'msedge' });
const results = [];
await Promise.all(
  Array.from({ length: Math.max(2, availableParallelism() - 1) }, async () => {
    const page = await (await browser.newContext({ viewport: { width: 640, height: 360 }, isMobile: true, hasTouch: true })).newPage();
    page.on('pageerror', (e) => console.error('Page error:', e.message));
    await page.addInitScript((everyBatter) => {
      localStorage.setItem('softball.settings', JSON.stringify({ version: 9, data: { everyBatter } }));
      for (const k of ['batting', 'fielding', 'aiming']) localStorage.setItem(`softball.seen.${k}`, '{"version":3,"data":true}');
    }, every);
    await page.goto(`${url}?debug`);
    await page.waitForFunction(() => window.softball?.parts && document.querySelector('.home'));
    for (let job; (job = jobs.shift()); ) {
      // The same steps a one-off match takes, but with a known seed, so a row can be played again.
      await page.evaluate(({ job, changes }) => {
        const { parts: P } = window.softball;
        for (const [path, value] of changes) {
          if (path.startsWith('person.')) continue;
          const keys = path.split('.');
          const last = keys.pop();
          keys.reduce((o, k) => o[k], { match: P.matchTuning, bat: P.tuning })[last] = JSON.parse(value);
        }
        const boost = P.matchTuning.difficulties.find((d) => d.id === job.level).opponentBoost;
        const [us, them] = [P.team.ourSquad('basemakers'), P.team.opposition(P.matchTuning.opponents[0], boost)];
        const user = job.seed % 2;
        const m = P.Match.create(user ? them : us, user ? us : them, job.seed * 7919, { user, difficulty: job.level });
        window.softball.play(m);
      }, { job, changes });
      await page.addScriptTag({ content: `window.personIs = ${JSON.stringify({ ...PLAYERS[job.player], ...Object.fromEntries(changes.filter(([k]) => k.startsWith('person.')).map(([k, v]) => [k.slice(7), JSON.parse(v)])), seed: job.seed, paintEvery: 100000 })}` });
      await page.addScriptTag({ path: 'tests/browser/person.js' });
      // It takes a moment to walk to the park.
      await page.waitForFunction(() => window.softball.match()?.state.log.length === 0 && !document.querySelector('.screen'));
      results.push({ ...job, ...(await page.evaluate(() => {
        const { person, softball } = window;
        const m = softball.match();
        const u = m.state.user;
        const t = person.playFor(3600, person.finished);
        return { minutes: t / 60, mvp: (([id]) => ({ name: m.state.teams[u].players[id].name, pitched: m.state.log.some((e) => e.pitcher === id) }))(softball.parts.facts.mostUseful(m.state, u)), us: m.score[u], them: m.score[1 - u], log: m.state.log.map((e) => ({ ours: e.half === u, result: e.result, rating: e.rating, runs: e.runs.length })), innings: m.state.inning };
      })) });
    }
  }),
);
await browser.close();
await server.close();

const mean = (list, f) => list.reduce((sum, x) => sum + f(x), 0) / (list.length || 1);
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const pct = (x) => `${Math.round(100 * x)}%`;
console.log('level     player    runs         won   minutes (range)    our at bats: walk  K  caught  out  error  1B  2B  3B  HR | ratings of hits: ok good excellent perfect');
const mvps = {};
for (const { mvp } of results) mvps[mvp.name] = (mvps[mvp.name] ?? 0) + 1;
console.log(`MVP was the pitcher ${pct(mean(results, (r) => +r.mvp.pitched))} of the time.`, Object.entries(mvps).sort((a, b) => b[1] - a[1]).map(([name, n]) => `${name} ${pct(n / results.length)}`).join(', '));
for (const l of levels) for (const p of players) {
  const rows = results.filter((r) => r.level === l && r.player === p);
  const ours = rows.flatMap((r) => r.log.filter((e) => e.ours));
  const share = (...kinds) => pct(mean(ours, (e) => kinds.includes(e.result))).padStart(4);
  const rated = ours.filter((e) => e.rating);
  const won = mean(rows, (r) => (r.us > r.them ? 1 : r.us === r.them ? 0.5 : 0));
  const min = rows.map((r) => r.minutes);
  console.log(
    `${l.padEnd(9)} ${p.padEnd(9)} ${mean(rows, (r) => r.us).toFixed(1).padStart(4)} - ${mean(rows, (r) => r.them).toFixed(1).padEnd(5)} ${pct(won).padStart(4)}  ${middle(min).toFixed(1)} (${Math.min(...min).toFixed(1)} to ${Math.max(...min).toFixed(1)})`.padEnd(62),
    share('walk'), share('strikeout'), share('caught'), share('forceOut', 'runOut', 'fieldersChoice'), share('error'), share('single'), share('double'), share('triple'), share('homeRun'), ' |',
    ...['ok', 'good', 'excellent', 'perfect'].map((r) => pct(mean(rated, (e) => e.rating === r)).padStart(4)),
  );
}
