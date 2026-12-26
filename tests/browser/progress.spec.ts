import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { findMisfits } from './misfits';

declare const window: Window & { softball: any };
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
test.use({ permissions: ['clipboard-read', 'clipboard-write'], viewport: { width: 640, height: 360 } });

const saved = (page: Page) => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k !== 'softball.undo').sort()));
const title = (page: Page) => expect(button(page, 'Season')).toBeVisible();
/** Has played matches, and has a season, a career and everything that goes with them. */
async function played(page: Page, matches: number, more = true) {
  await page.goto('/?debug');
  await title(page);
  await page.evaluate(({ matches, more }) => {
    const P = window.softball.parts;
    const put = (k: string, data: unknown) => localStorage.setItem(`softball.${k}`, JSON.stringify({ version: 14, data }));
    put('seen.matches', matches);
    if (!more) return;
    const match = P.Match.create(P.team.ourSquad('basemakers'), P.team.opposition(P.matchTuning.opponents[0]), 5, { user: 0, venue: 'hyde-park' }).simulate();
    put('season', P.season.newSeason(3));
    put('season.album', [{ fixture: { stage: 'round1', competition: 'league', slot: 0, game: 0, teams: ['basemakers', 'the-crabs'] }, match: match.state }]);
    put('looks', { will: { hair: 'bald' } });
  }, { matches, more });
}

test('a backup saved as a file brings everything back on another phone, once they have seen what is in it', async ({ page, browser }, info) => {
  await played(page, 1);
  await page.reload();
  await button(page, 'Settings').tap();
  expect(await page.evaluate(findMisfits)).toEqual([]);
  await button(page, 'Back up').tap();
  expect(await page.evaluate(findMisfits)).toEqual([]);
  const saving = page.waitForEvent('download');
  await expect(async () => {
    await button(page, 'Save a backup').tap();
    await expect(page.locator('.said')).toContainText('Saved', { timeout: 500 });
  }).toPass();
  const file = await saving;
  expect(file.suggestedFilename()).toMatch(/^lcsl-27-28-backup-\d{4}-\d\d-\d\d\.txt$/);
  const words = readFileSync(await file.path(), 'utf8');
  expect(words).toContain('To use it, open the game');
  const before = await saved(page);

  const other = await browser.newPage({ viewport: { width: 640, height: 360 }, hasTouch: true, isMobile: true });
  await other.goto('/?debug');
  await title(other);
  await button(other, 'Season').tap();
  await expect(button(other, 'See the draw')).toBeVisible();
  const theirs = await saved(other);
  await other.reload();
  await button(other, 'Settings').tap();
  await button(other, 'Back up').tap();
  // One that has been changed is turned away, and nothing happens
  const bad = info.outputPath('bad.txt');
  writeFileSync(bad, words.replace(/.(?=\s*$)/, '!'));
  await other.locator('input[type=file]').setInputFiles(bad);
  await expect(other.locator('.said')).toContainText('damaged');
  writeFileSync(bad, 'A shopping list');
  await other.locator('input[type=file]').setInputFiles(bad);
  await expect(other.locator('.said')).toContainText('not a backup');
  expect(await saved(other)).toEqual(theirs);
  // They look, and think better of it
  const good = info.outputPath('good.txt');
  writeFileSync(good, words);
  await other.locator('input[type=file]').setInputFiles(good);
  await expect(other.locator('.holds')).toHaveCount(2);
  await expect(other.locator('.holds').first()).toContainText('1 match');
  expect(await other.evaluate(findMisfits)).toEqual([]);
  await button(other, 'Leave it').tap();
  expect(await saved(other)).toEqual(theirs);
  await other.locator('input[type=file]').setInputFiles(good);
  await button(other, 'Bring it back').tap();
  await title(other);
  await expect.poll(() => saved(other)).toEqual(before);
  await button(other, 'Settings').tap();
  await button(other, 'Back up').tap();
  await button(other, 'Undo last').tap();
  await title(other);
  await expect.poll(() => saved(other)).toEqual(theirs);
  await other.close();
});

test('the home screen is suggested once, after the second match, and not to anyone already there', async ({ page }) => {
  await played(page, 1, false);
  await page.reload();
  await title(page);
  await played(page, 2, false);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Keep it on your home screen' })).toBeVisible();
  await expect(page.locator('.steps')).toContainText('three dots');
  expect(await page.evaluate(findMisfits)).toEqual([]);
  await button(page, 'Got it').tap();
  await title(page);
  await page.reload();
  await title(page);
  // The browser will do it for them, if it has said so
  await page.evaluate(() => {
    const e = Object.assign(new Event('beforeinstallprompt'), { prompt: async () => ((window as any).asked = true, { outcome: 'accepted' }) });
    dispatchEvent(e);
  });
  await button(page, 'Settings').tap();
  await button(page, 'Back up').tap();
  await button(page, 'Home screen').tap();
  await button(page, 'Add it').tap();
  expect(await page.evaluate(() => (window as any).asked)).toBe(true);
});

test('the browser is asked to keep what is saved, once there is something worth keeping', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).asks = 0;
    navigator.storage.persisted = async () => false;
    navigator.storage.persist = async () => !!++(window as any).asks;
  });
  await page.goto('/');
  await title(page);
  expect(await page.evaluate(() => (window as any).asks)).toBe(0);
  await played(page, 1, false);
  await page.reload();
  await title(page);
  await expect.poll(() => page.evaluate(() => (window as any).asks)).toBe(1);
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: IPHONE });
  test('progress is copied before going to the home screen, and pasted the first time it opens there', async ({ page, browser }) => {
    await played(page, 2);
    await page.reload();
    await expect(page.locator('.steps li')).toHaveCount(4);
    expect(await page.evaluate(findMisfits)).toEqual([]);
    await expect(async () => {
      await button(page, 'Copy progress').tap();
      await expect(page.getByText('Copied.', { exact: false })).toBeVisible({ timeout: 500 });
    }).toPass();
    expect(await page.evaluate(findMisfits)).toEqual([]);
    const code = await page.evaluate(() => navigator.clipboard.readText());
    await button(page, 'Got it').tap();
    await title(page);
    const before = await saved(page);

    const home = await browser.newPage({ userAgent: IPHONE, viewport: { width: 640, height: 360 }, hasTouch: true, isMobile: true });
    await home.addInitScript((code) => {
      Object.defineProperty(navigator, 'standalone', { value: true });
      navigator.clipboard.readText = async () => {
        if ((window as any).shy) throw new Error('No');
        return code;
      };
    }, code);
    await home.goto('/?debug');
    await expect(home.getByRole('heading', { name: 'Played this in Safari?' })).toBeVisible();
    expect(await home.evaluate(findMisfits)).toEqual([]);
    // A phone that will not hand it over gives them somewhere to paste it
    await home.evaluate(() => ((window as any).shy = true));
    await button(home, 'Paste progress').tap();
    await home.locator('textarea').fill(code);
    expect(await home.evaluate(findMisfits)).toEqual([]);
    await button(home, 'Use this').tap();
    await expect(home.locator('.holds')).toHaveCount(1);
    await expect(home.getByText('nothing to lose', { exact: false })).toBeVisible();
    await button(home, 'Bring it back').tap();
    await title(home);
    await expect.poll(() => saved(home)).toEqual(before);
    await home.close();
  });
  test('someone new to it can start fresh, and is not asked again', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await page.goto('/');
    await button(page, 'Start fresh').tap();
    await title(page);
    await page.reload();
    await title(page);
  });
});
