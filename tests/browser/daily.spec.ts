import { expect, test, type Page } from '@playwright/test';
import { backsUp } from './backups';
import { findMisfits } from './misfits';

declare const window: Window & { softball: any; makePerson: any; stand: any };
test.use({ viewport: { width: 640, height: 360 }, permissions: ['clipboard-read', 'clipboard-write'] });
test.afterEach(backsUp);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const book = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('softball.daily') ?? 'null')?.data ?? null);

async function open(page: Page, when: string) {
  await page.clock.setFixedTime(new Date(when));
  await page.goto('/?debug');
  await page.evaluate(() => ['batting', 'fielding', 'aiming'].forEach((k) => localStorage.setItem(`softball.seen.${k}`, '{"version":3,"data":true}')));
}
/** Plays by thumb until something is true, or it is over. */
async function play(page: Page, until = 'false') {
  await page.waitForFunction(() => window.softball.match() && !document.querySelector('.screen'));
  await page.addScriptTag({ path: 'tests/browser/person.js' });
  await page.evaluate((until) => {
    window.stand = window.makePerson({ seed: 5, paintEvery: 100000 });
    const enough = new Function('m', `return ${until}`);
    window.stand.playFor(600, () => !!document.querySelector('.daily') || enough(window.softball.match()));
  }, until);
}

test('one go counts, it can be put down and picked up, and then it is only practice until tomorrow', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, '2026-12-29T20:00:00Z');
  await button(page, 'Daily challenge, New').tap();
  await expect(page.locator('.daily .task')).toHaveText(/\.$/);
  expect(await page.evaluate(findMisfits)).toEqual([]);
  const task = await page.locator('.daily .task').innerText();
  await button(page, "I'm ready").tap();
  await play(page, 'm.state.log.length === 1');
  const before = await book(page);
  expect(before).toMatchObject({ day: '2026-12-29', result: null, streak: 1 });
  expect(before.match.log).toHaveLength(1);

  // Closed part way, it is neither lost nor started again
  await open(page, '2026-12-29T21:00:00Z');
  await button(page, 'Daily challenge, Carry on').tap();
  await expect(page.locator('.daily .task')).toHaveText(task);
  await button(page, 'Carry on').tap();
  await page.waitForFunction(() => window.softball.match() && !document.querySelector('.screen'));
  expect(await page.evaluate(() => window.softball.match().state.log.length)).toBe(1);
  await play(page);
  await expect(page.locator('.daily h1')).toHaveText(/^(Done it|Not today)$/);
  const after = await book(page);
  expect(after.match).toBe(null);
  await expect(page.locator('.marks i')).toHaveCount(after.result.went.length);
  await expect(button(page, "I'm ready")).toHaveCount(0);
  expect(await page.evaluate(findMisfits)).toEqual([]);

  // Practising changes nothing
  await button(page, 'Practise it').tap();
  await play(page);
  await expect(page.locator('.daily')).toContainText(/practice/i);
  expect(await book(page)).toEqual(after);

  await expect(async () => {
    await button(page, 'Share').tap();
    await expect(page.getByText('Copied. Paste it anywhere.')).toBeVisible({ timeout: 500 });
  }).toPass();
  const words = await page.evaluate(() => navigator.clipboard.readText());
  expect(words).toContain('LCSL 27/28 daily challenge, 29 December');
  expect(words).toContain('https://kitobailev.github.io/softball-sim/');
  expect(words).not.toContain(task);

  await button(page, 'Home').tap();
  await expect(button(page, 'Daily challenge, Done')).toBeVisible();
  expect(await page.evaluate(findMisfits)).toEqual([]);
  // Midnight in London
  await open(page, '2026-12-30T00:00:01Z');
  await button(page, 'Daily challenge, New').tap();
  await expect(page.locator('.daily .task')).not.toHaveText(task);
  await expect(page.locator('.daily .streak')).toHaveText('1 day in a row so far');
});

test('a phone shares it from its own menu', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(navigator, { share: async (data: unknown) => void ((window as any).shared = data) });
  });
  await open(page, '2026-12-29T20:00:00Z');
  await page.evaluate(() => {
    const D = window.softball.parts.daily;
    const daily = D.dailyFor('2026-12-29');
    localStorage.setItem('softball.daily', JSON.stringify({ version: 14, data: { day: daily.day, daily, match: null, result: { did: true, went: [true, false, true] }, streak: 3, best: 3, days: 3, did: 1 } }));
  });
  await open(page, '2026-12-29T20:01:00Z');
  await button(page, 'Daily challenge, Done').tap();
  await button(page, 'Share').tap();
  expect(await page.evaluate(() => (window as any).shared)).toEqual({ text: 'LCSL 27/28 daily challenge, 29 December\nDone it \u2705\u274C\u2705\n3 days in a row\nhttps://kitobailev.github.io/softball-sim/' });
});

test('another team has the same one, with its own players', async ({ page }) => {
  const task = async (team: string) => {
    await page.evaluate((t) => localStorage.setItem('softball.team', JSON.stringify({ version: 14, data: t })), team);
    await open(page, '2026-12-28T20:00:00Z');
    await button(page, /^Daily challenge/).tap();
    return page.locator('.daily .ways').innerText();
  };
  await open(page, '2026-12-28T20:00:00Z');
  expect(await task('the-crabs')).toBe(await task('basemakers'));
});
