import { expect, test, type Page } from '@playwright/test';

declare const window: Window & { person: any; softball: any };

/** Every test fails if the page reports an error, whatever else it checks. */
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
});
test.afterEach(() => expect(errors).toEqual([]));

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function open(page: Page) {
  await page.goto('/?debug');
  await expect(page.getByRole('heading', { name: 'Basemakers Softball' })).toBeVisible();
  await page.addScriptTag({ path: 'tests/browser/person.js' });
}
async function startMatch(page: Page) {
  await open(page);
  await button(page, 'Play a match').tap();
  await button(page, 'To the toss').tap();
  await button(page, 'Heads').tap();
  await page.locator('.toss .go').first().tap();
}
const state = (page: Page) => page.evaluate(() => window.softball.match().snapshot());

test('a whole match can be played with the thumb controls', async ({ page }) => {
  await startMatch(page);
  const seconds = await page.evaluate(() => window.person.playFor(2400, window.person.finished));
  await expect(page.locator('.summary h1')).toHaveText(/You win!|A draw|Beaten this time/);
  expect(seconds).toBeLessThan(1000);

  const { seen, score } = await page.evaluate(() => ({ seen: window.person.seen, score: window.person.score() }));
  await expect(page.locator('.line .total')).toHaveText(score.map(String));
  for (const thing of ['swing', 'pitch', 'throw', 'send: safe']) expect(seen[thing], thing).toBeGreaterThan(0);

  await button(page, 'Home').tap();
  await expect(button(page, 'Carry on')).toHaveCount(0);
});

test('a match can be closed and carried on later', async ({ page }) => {
  await startMatch(page);
  await page.evaluate(() => window.person.playFor(100));
  await page.evaluate(() => window.person.playFor(60, () => window.softball.scene.phase === 'ready'));
  const before = await state(page);
  expect(before.log.length).toBeGreaterThan(3);

  await open(page);
  await button(page, 'Carry on').tap();
  expect(await state(page)).toEqual(before);
});

test('pausing stops the game, and carrying on restarts it', async ({ page }) => {
  await startMatch(page);
  for (const name of ['Play ball', 'Got it']) if (await button(page, name).isVisible()) await button(page, name).tap();
  await button(page, 'Pause').tap();
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  const clock = () => page.evaluate(() => window.softball.scene.clock);
  const stopped = await clock();
  await page.waitForTimeout(400);
  expect(await clock()).toBe(stopped);
  await button(page, 'Carry on').tap();
  await expect.poll(clock).not.toBe(stopped);
});

test('the line-up can be changed, and is remembered', async ({ page }) => {
  await open(page);
  await button(page, 'Play a match').tap();
  await page.locator('.list').first().getByRole('button', { name: 'Keith' }).tap();
  await expect(page.locator('.roster .card')).toContainText('Pitcher');
  await expect(page.locator('.roster .skills li')).toHaveCount(7);
  await page.locator('.bench').getByRole('button', { name: 'Will', exact: false }).first().tap();
  await expect(page.locator('.list').first()).toContainText('Will');
  await expect(page.locator('.bench')).toContainText('Keith');
  await button(page, 'To the toss').tap();
  await open(page);
  await button(page, 'Play a match').tap();
  await expect(page.locator('.bench')).toContainText('Keith');
});

test('batting practice runs in real time with real touches', async ({ page }) => {
  await open(page);
  await button(page, 'Batting practice').tap();
  await expect(page.locator('.skills.titled li')).toHaveCount(4);
  await button(page, 'Bat').tap();
  await button(page, 'Play ball').tap();
  // Swing at everything until the at bat is over.
  await expect(async () => {
    if (await page.locator('.main').isVisible()) await page.locator('.main').tap({ timeout: 500 }).catch(() => {});
    await expect(button(page, 'Go again')).toBeVisible({ timeout: 700 });
  }).toPass({ timeout: 45_000 });
});

test('nothing runs off the side of the screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await startMatch(page);
  const wide = () => page.evaluate(() => {
    const edge = document.getElementById('stage')!.getBoundingClientRect().right + 1;
    return [...document.querySelectorAll('#ui *')].filter((el) => el.getBoundingClientRect().right > edge && !el.closest('[hidden]')).map((el) => el.className);
  });
  expect(await wide()).toEqual([]);
  // Watch every button through half a match for text that does not fit.
  const clipped = await page.evaluate(() => {
    const found = new Set<string>();
    window.person.playFor(200, () => {
      for (const b of document.querySelectorAll<HTMLElement>('.controls button')) {
        if (b.offsetParent && (b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1)) found.add(b.innerText);
      }
      return window.person.finished();
    });
    return [...found];
  });
  expect(clipped).toEqual([]);
  expect(await wide()).toEqual([]);
});
