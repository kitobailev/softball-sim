import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { extname } from 'node:path';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const INDEX = /index-([\w-]+)\.js/g;

/** The built game on a site of its own, where a newer version can be put up. As on GitHub, the old files are then gone, and browsers may keep the page for ten minutes. */
async function site() {
  const s = { newer: false, server: null as unknown as Server, url: '', pages: 0 };
  s.server = createServer(async (req, res) => {
    const path = new URL(req.url!, 'http://x').pathname;
    const name = path === '/' ? 'index.html' : path.slice(1);
    try {
      const asked = /assets\/index-[\w-]+\.js/.test(name);
      if (asked && name.includes('NEWER') !== s.newer) throw new Error('gone');
      let body: string | Buffer = await readFile(`dist/${name.replace('NEWER', '')}`);
      if (s.newer && (name === 'index.html' || name === 'offline.js')) body = body.toString().replace(INDEX, 'index-$1NEWER.js').replace(/softball-[0-9a-f]{12}/, 'softball-000000000002');
      if (s.newer && asked) body = `window.isNewer = true;\n${body}`;
      if (name === 'index.html') s.pages++;
      res.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => s.server.listen(0, r));
  s.url = `http://localhost:${(s.server.address() as { port: number }).port}/?debug`;
  return s;
}
const isNewer = (page: Page) => page.evaluate(() => !!(window as any).isNewer).catch(() => false);
const title = (page: Page) => page.getByRole('heading', { name: 'LCSL 27/28' });
/** Opens it, and waits until there is a copy on the phone. */
async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(title(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 30_000 }).toBe(true);
}
/** Away for a while, then back to the front. */
const comeBack = (page: Page) => page.evaluate(() => {
  const then = Date.now;
  Date.now = () => then() + 3_600_000;
  document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
});

test('left on the title screen, it brings in a newer version when it comes back to the front, once', async ({ page, context }) => {
  test.slow();
  const s = await site();
  await open(page, s.url);
  expect(await isNewer(page)).toBe(false);
  const before = s.pages;
  await comeBack(page);
  await page.waitForTimeout(500);
  expect(s.pages, 'nothing new, so nothing happens').toBe(before);
  s.newer = true;
  await comeBack(page);
  await expect.poll(() => isNewer(page), { timeout: 20_000 }).toBe(true);
  await expect(title(page)).toBeVisible();
  let loads = 0;
  page.on('load', () => loads++);
  await comeBack(page);
  await page.waitForTimeout(1500);
  expect(loads).toBe(0);
  // And it is the new one that opens with no signal.
  s.server.closeAllConnections();
  s.server.close();
  await context.setOffline(true);
  await page.reload();
  await expect(title(page)).toBeVisible();
  expect(await isNewer(page)).toBe(true);
});
test('never swaps in the middle of a match, and the match is still there afterwards', async ({ page }) => {
  test.slow();
  const s = await site();
  await open(page, s.url);
  const button = (name: string) => page.getByRole('button', { name }).first();
  await button('Play a match').tap();
  await button('To the toss').tap();
  await button('Heads').tap();
  await page.locator('.toss .go').first().tap();
  await expect(page.locator('.hud')).toBeVisible({ timeout: 15_000 });
  let loads = 0;
  page.on('load', () => loads++);
  s.newer = true;
  const files = await page.evaluate(async () => (await (await caches.open((await caches.keys())[0])).keys()).map((r) => r.url).filter((u) => u.includes('Worker')));
  await comeBack(page);
  await expect.poll(() => page.evaluate(() => caches.has('softball-000000000002')), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(1500);
  expect([loads, await isNewer(page)]).toEqual([0, false]);
  // Everything the old version still needs is to hand, though the site no longer has it.
  expect(files.length).toBeGreaterThan(0);
  expect(await page.evaluate((files) => Promise.all(files.map((f) => fetch(f).then((r) => r.ok))), files)).toEqual(files.map(() => true));
  await page.evaluate(() => {
    const { app, scene } = (window as any).softball;
    app.close();
    scene.paused = false;
    app.pause();
  });
  const saved = await page.evaluate(() => localStorage.getItem('softball.match'));
  expect(saved).toBeTruthy();
  await page.locator('.paused button').last().tap();
  await expect.poll(() => isNewer(page), { timeout: 20_000 }).toBe(true);
  await expect(title(page)).toBeVisible();
  await page.waitForLoadState('load');
  await expect.poll(() => loads).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem('softball.match'))).toBe(saved);
  await expect(page.locator('.home button').first()).toBeVisible();
  s.server.closeAllConnections();
  s.server.close();
});
test('Settings says which version it is', async ({ page }) => {
  await page.goto('/?debug');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(page.locator('.settings .version')).toHaveText(/^Version: \d+ \w+ \d{4}, \d\d:\d\d \([0-9a-f]{7,}\)$/);
});
