import { expect, test, type Page } from '@playwright/test';
import text from '../../data/text.json' with { type: 'json' };

// The phone keeps no copy here, so that a missing signal can be tried out.
test.use({ serviceWorkers: 'block' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('the game opens without the report writer, and says so if a report cannot be fetched', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  await page.route(/assets\/report-/, (route) => route.abort());
  await page.goto('/?debug');
  await expect(page.locator('.home')).toBeVisible();
  expect(asked.filter((url) => /assets\/report-/.test(url))).toEqual([]);

  await page.evaluate(() => {
    const { parts: P } = (window as any).softball;
    const m = P.Match.create(P.team.ourSquad('basemakers'), P.team.opposition(P.matchTuning.opponents[0]), 5, { user: 0, venue: 'hyde-park' }).simulate();
    localStorage.setItem('softball.match.over', JSON.stringify({ version: 14, data: { story: { match: m.snapshot() }, sung: false } }));
  });
  await page.reload();
  await button(page, 'Match report').tap();
  await expect(page.locator('.warn')).toHaveText(text.noReport);
  await expect(button(page, 'Match report')).toBeVisible();

  await page.unroute(/assets\/report-/);
  await button(page, 'Match report').tap();
  await expect(page.locator('.paper h1')).toBeVisible();
  await button(page, 'Done').tap();
  await expect(button(page, 'Match report')).toBeVisible();
});
