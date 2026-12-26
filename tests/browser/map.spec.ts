import { expect, test, type Page } from '@playwright/test';
import { findMisfits } from './misfits';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const open = async (page: Page, link = '/?debug') => {
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto(link);
  await expect(button(page, 'Play a match')).toBeVisible();
};
/** Opens the season at its first match. */
async function atFirstMatch(page: Page) {
  await page.evaluate(() => {
    const { parts: P } = (window as any).softball;
    const s = P.season.newSeason(1);
    while (P.season.weekOf(s).stage === 'draw' || !P.season.ourFixture(s)) s.week++;
    (window as any).set = s;
  });
  await page.evaluate(() => localStorage.setItem('softball.season', JSON.stringify({ version: 14, data: (window as any).set })));
  await page.reload();
  await button(page, 'Season').tap();
  await expect(button(page, 'Map')).toBeVisible();
}

test('the season has a map of where we go, with tonight in order and a line about each place', async ({ page }) => {
  await open(page);
  await atFirstMatch(page);
  await button(page, 'Map').tap();
  await expect(page.locator('.map-paper[data-ready]')).toBeVisible({ timeout: 30_000 });
  // By number as well as by colour
  await expect(page.locator('.pin.tonight')).toHaveText(['1The office', "2Regent's Park", '3Sheephaven Bay']);
  await expect(page.locator('.pin')).toHaveCount(6);
  expect(await page.evaluate(findMisfits)).toEqual([]);
  const said = new Set<string>();
  for (const pin of await page.locator('.pin').all()) {
    await pin.tap();
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
    said.add(await page.locator('.strip p').innerText());
    expect(await page.evaluate(findMisfits)).toEqual([]);
  }
  expect(said.size).toBe(6);
  await button(page, 'Back').tap();
  await expect(button(page, 'Map')).toBeVisible();
});

test('the way to a season match goes by itself, or with one tap', async ({ page }) => {
  await open(page);
  await atFirstMatch(page);
  for (const tapped of [false, true]) {
    await button(page, 'Play').tap();
    for (let i = 0; i < 6 && !(await page.locator('.ready').count()); i++) {
      await page.locator('.screen .choice, .screen .go').first().tap();
      await page.waitForTimeout(150);
    }
    await page.locator('.ready .go').last().tap();
    await expect(page.locator('.journey')).toContainText("Off to Regent's Park");
    await expect(page.locator('.journey .walker')).toBeVisible();
    expect(await page.evaluate(findMisfits)).toEqual([]);
    const began = Date.now();
    if (tapped) await page.touchscreen.tap(320, 250);
    await expect(button(page, 'To the toss')).toBeVisible({ timeout: 8000 });
    if (tapped) expect(Date.now() - began).toBeLessThan(1500);
    await page.reload();
    await button(page, 'Season').tap();
  }
});

test('a one-off match shows the way to each park once, and never again', async ({ page }) => {
  await open(page);
  for (const [park, shown] of [["Regent's Park", 1], ["Regent's Park", 0], ['Hyde Park', 1], ["Regent's Park", 0]] as const) {
    await button(page, 'Play a match').tap();
    await button(page, 'To the toss').tap();
    await page.getByRole('radio', { name: park }).tap();
    await button(page, 'Heads').tap();
    await page.locator('.toss .go').first().tap();
    if (shown) {
      await expect(page.locator('.journey')).toBeVisible();
      await page.locator('.journey .over').tap();
    }
    await expect(page.locator('.hud')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.journey')).toHaveCount(0);
    // Straight back to a home screen with no match waiting
    await page.evaluate(() => localStorage.removeItem('softball.match'));
    await page.reload();
  }
});

test('with less movement the whole way is there at once, and nothing moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const spots = await page.evaluate(async () => {
    const { app, parts: P } = (window as any).softball;
    app.open(P.map.journeyScreen({ park: 'finsbury-park', to: 'park', onDone: () => ((window as any).there = true) }));
    const where = () => { const r = document.querySelector('.walker')!.getBoundingClientRect(); return [r.x, r.y]; };
    const seen = [];
    for (let i = 0; i < 4; i++) { seen.push(JSON.stringify(where())); await new Promise((r) => setTimeout(r, 250)); }
    return { seen: new Set(seen).size, drawing: document.querySelectorAll('.trail.drawing').length, dots: document.querySelectorAll('.trail i').length };
  });
  expect(spots).toMatchObject({ seen: 1, drawing: 0 });
  expect(spots.dots).toBeGreaterThan(4);
  await expect.poll(() => page.evaluate(() => (window as any).there), { timeout: 8000 }).toBe(true);
});

test('another team has the parks on its map, and nobody setting off from our office', async ({ page }) => {
  await open(page);
  await page.evaluate(() => localStorage.setItem('softball.team', JSON.stringify({ version: 14, data: 'the-crabs' })));
  await page.reload();
  await expect(button(page, 'Play a match')).toBeVisible();
  const made = await page.evaluate(() => {
    const { app, parts: P } = (window as any).softball;
    const way = P.map.journeyScreen({ park: 'hyde-park', to: 'park', onDone() {} });
    app.open(P.map.mapScreen({ day: '06-08', park: 'hyde-park', onBack() {} }));
    return way === null;
  });
  expect(made).toBe(true);
  await expect(page.locator('.pin')).toHaveText(["Regent's Park", 'TonightHyde Park', 'Finsbury Park']);
  await expect(page.locator('.trail i')).toHaveCount(0);
});
