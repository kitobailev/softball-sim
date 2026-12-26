// Plays the daily challenge with the stand-ins that play whole matches, through the real game with the graphics running.
// node tools/daily.mjs rate [goes]        every situation in the pool, over different days
// node tools/daily.mjs days [days] [goes] what each of the next days is really like
import { availableParallelism } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const [mode = 'days', a, b] = process.argv.slice(2);
const PLAYERS = {
  poor: { timing: 0.42, aim: 1.1, chase: 0.6, catching: 0.8, release: 0.4 },
  average: { timing: 0.3, aim: 0.7, chase: 0.3, catching: 0.5, release: 0.2 },
  good: { timing: 0.18, aim: 0.4, chase: 0.1, catching: 0.25, release: 0.1 },
};
const only = process.env.PLAYERS?.split(',') ?? Object.keys(PLAYERS);
const pool = JSON.parse(readFileSync('data/daily.json', 'utf8')).situations;
const days = Number(mode === 'rate' ? 0 : a ?? 300);
const goes = Number(mode === 'rate' ? a ?? 12 : b ?? 4);
const jobs = [];
if (mode === 'rate') pool.forEach((_, at) => { for (let go = 0; go < goes; go++) for (const player of only) jobs.push({ at, go, player }); });
else for (let at = 0; at < days; at++) for (let go = 0; go < goes; go++) for (const player of only) jobs.push({ at, go, player });
const server = await preview({ preview: { port: 4197 }, logLevel: 'silent' });
const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'msedge' });
const results = [];
const fresh = async () => {
  const page = await (await browser.newContext({ viewport: { width: 640, height: 360 }, isMobile: true, hasTouch: true })).newPage();
  page.on('pageerror', (e) => console.error('Page error:', e.message));
  await page.addInitScript(() => { for (const k of ['batting', 'fielding', 'aiming']) localStorage.setItem(`softball.seen.${k}`, '{"version":3,"data":true}'); });
  await page.goto(`${server.resolvedUrls.local[0]}?debug`);
  await page.waitForFunction(() => window.softball?.parts && document.querySelector('.home'));
  await page.addScriptTag({ path: 'tests/browser/person.js' });
  return page;
};
await Promise.all(Array.from({ length: Number(process.env.WORKERS ?? Math.max(1, availableParallelism() - 1)) }, async () => {
  let page = await fresh();
  let done = 0;
  for (let job; (job = jobs.shift()); ) {
    // A page that has played for a long time takes a lot of memory
    if (++done % 80 === 0) {
      await page.context().close();
      page = await fresh();
    }
    const out = await page.evaluate(async ({ job, mode, how, us }) => {
      const { daily: D, team } = window.softball.parts;
      const { situations } = window.softball.parts.dailyData;
      const day = new Date(Date.UTC(2027, 0, 1 + (mode === 'rate' ? job.go * 7 + job.at : job.at))).toISOString().slice(0, 10);
      const d = D.dailyFor(day);
      if (mode === 'rate') d.situation = situations[job.at];
      const ending = await new Promise((done) => {
        window.over = false;
        window.softball.playDaily(d, D.dailyMatch(d, team.ourSquad(us)), (m) => { window.over = m; });
        const wait = () => (window.softball.match()?.state.line[1].length && !document.querySelector('.screen') && window.softball.scene.phase !== 'none' ? done() : setTimeout(wait, 30));
        setTimeout(wait, 30);
      }).then(() => {
        const person = window.makePerson({ ...how, seed: 1 + job.go * 977 + job.at * 31, paintEvery: 100000 });
        const t = person.playFor(900, () => window.over);
        return { t, did: D.settled(d, window.over), batters: window.over.state.log.length };
      });
      return { ...ending, day, situation: d.situation };
    }, { job, mode, how: PLAYERS[job.player], us: process.env.TEAM ?? 'basemakers' });
    results.push({ ...job, ...out });
  }
}));
await browser.close();
await server.close();
writeFileSync(process.env.OUT ?? 'daily-results.json', JSON.stringify(results));
const pct = (l) => Math.round((100 * l.filter((r) => r.did).length) / (l.length || 1));
for (const kind of ['win', 'hold', 'outs']) for (const p of only) {
  const l = results.filter((r) => r.situation.kind === kind && r.player === p);
  const t = l.map((r) => r.t).sort((x, y) => x - y);
  console.log(kind.padEnd(5), p.padEnd(8), `${pct(l)}%`.padEnd(5), `middle ${t[t.length >> 1]?.toFixed(0)}s, nine in ten under ${t[Math.floor(t.length * 0.9)]?.toFixed(0)}s, longest ${t.at(-1)?.toFixed(0)}s`);
}
