import { expect, test, type Page } from '@playwright/test';
import { findMisfits } from './misfits';

declare const window: Window & { softball: any; pictures: string[] };
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // Every change to the small picture, in order. The same one again, as when the phone has been turned, is not a change.
  await page.addInitScript(() => {
    window.pictures = [];
    const put = CanvasRenderingContext2D.prototype.putImageData;
    CanvasRenderingContext2D.prototype.putImageData = function (this: CanvasRenderingContext2D, ...a: any) {
      put.apply(this, a);
      if ((this.canvas as HTMLCanvasElement).className !== 'waiting') return;
      const now = (this.canvas as HTMLCanvasElement).toDataURL();
      if (now !== window.pictures.at(-1)) window.pictures.push(now);
    };
  });
});
test.afterEach(() => expect(errors).toEqual([]));
const count = (page: Page) => page.evaluate(() => window.pictures.length);
async function home(page: Page, width = 640, height = 360) {
  await page.setViewportSize({ width, height });
  await page.clock.install();
  await page.goto('/?debug');
  await expect(page.locator('.waiting')).toBeVisible();
  await page.clock.runFor(100);
}

test('Will looks at his watch now and then, and stands still in between', async ({ page }, info) => {
  await home(page);
  const still = await page.evaluate(() => window.pictures.at(-1));
  const waits: number[] = [];
  let quiet = 0;
  for (let glances = 0; glances < 6; ) {
    const before = await count(page);
    await page.clock.runFor(250);
    const moved = (await count(page)) > before;
    if (moved && quiet > 3000) {
      waits.push(quiet);
      if (!glances++) {
        await page.clock.runFor(900);
        expect(await page.evaluate(() => window.pictures.at(-1))).not.toBe(still);
        await page.screenshot({ path: info.outputPath('mid-glance.png') });
      }
    }
    quiet = moved ? 0 : quiet + 250;
  }
  for (const w of waits) {
    expect(w).toBeGreaterThan(7000);
    expect(w).toBeLessThan(15_500);
  }
  expect(new Set(waits).size).toBeGreaterThan(2);
  await page.clock.runFor(6000);
  expect(await page.evaluate(() => window.pictures.at(-1))).toBe(still);
});

test('nothing moves with less movement, or while the screen is hidden, upright or somewhere else', async ({ page }) => {
  await home(page);
  const nothing = async (why: string) => {
    await page.clock.runFor(300);
    const before = await count(page);
    const tall = () => page.evaluate(() => document.querySelector<HTMLCanvasElement>('.waiting')?.height);
    const was = await tall();
    await page.clock.runFor(40_000);
    expect({ pictures: await count(page), tall: await tall() }, why).toEqual({ pictures: before, tall: was });
  };
  const hidden = (is: boolean) => page.evaluate((v) => {
    Object.defineProperty(document, 'hidden', { value: v, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, is);
  await hidden(true);
  await nothing('hidden');
  await hidden(false);
  const before = await count(page);
  await page.clock.runFor(20_000);
  expect(await count(page)).toBeGreaterThan(before + 20);
  const size = () => page.evaluate(() => document.querySelector<HTMLCanvasElement>('.waiting')!.height);
  const across = await size();
  await page.setViewportSize({ width: 360, height: 640 });
  await expect.poll(size).not.toBe(across);
  await nothing('upright');
  await page.setViewportSize({ width: 640, height: 360 });
  // The page hears about being turned a moment later, and draws the same thing at its new size.
  await expect.poll(size).toBe(across);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await nothing('less movement');
  const turned = await count(page);
  await page.evaluate(() => dispatchEvent(new Event('stagechange')));
  expect(await count(page)).toBe(turned);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await nothing('another screen');
});

test('Will and the bag are clear of everything else, on any phone and with a match to carry on', async ({ page }, info) => {
  await page.clock.install();
  for (const [width, height] of [[568, 320], [640, 360], [667, 331], [844, 390], [915, 412], [932, 430], [1024, 768]]) for (const resume of [null, 'Basemakers 12, The Queen Elizabeth Wanderers 14']) {
    await page.setViewportSize({ width, height });
    await page.goto('/?debug');
    await page.evaluate((resume) => {
      const { app, parts: P } = window.softball;
      const no = () => {};
      app.open(P.screens.homeScreen({ resume, onResume: no, onMatch: no, onSeason: no, onCareer: no, onPractice: no, onSettings: no, daily: { state: 'halfway', onOpen: no }, secret: { bases: P.squad.legendRules.secretCode.bases, onBase: () => true } }));
    }, resume);
    await page.clock.runFor(500);
    const over = await page.evaluate(() => {
      const box = (el: Element) => el.getBoundingClientRect();
      const [will, bag] = [box(document.querySelector('.waiting')!), box(document.querySelector('[data-base="home"]')!)];
      const out: string[] = [];
      const hit = (a: DOMRect, r: DOMRect) => r.left < a.right - 1 && r.right > a.left + 1 && r.top < a.bottom && r.bottom > a.top;
      for (const el of document.querySelectorAll<HTMLElement>('.home :is(button, .card, h1, .title p)')) for (const [what, a] of [['Will', will], ['bag', bag]] as const) if (hit(a, box(el))) out.push(`${what} under ${el.className} ${el.innerText}`);
      const pic = box(document.querySelector('.backdrop')!);
      if (will.bottom > pic.bottom + 1) out.push('off the bottom');
      return out;
    });
    expect(over, `${width}x${height} ${resume}`).toEqual([]);
    expect(await page.evaluate(findMisfits), `${width}x${height}`).toEqual([]);
    await page.screenshot({ path: info.outputPath(`home-${width}${resume ? '-resume' : ''}.png`) });
  }
});

test('Will and the bag are clear of the panels in a season too', async ({ page }) => {
  await page.clock.install();
  for (const [width, height] of [[568, 320], [640, 360], [844, 390], [932, 430], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/?debug');
    await page.getByRole('button', { name: 'Season', exact: true }).click();
    await page.clock.runFor(500);
    expect(await page.evaluate(() => {
      const a = document.querySelector('.hub .waiting')!.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>('.hub :is(button, .card)')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top;
      }).map((el) => el.innerText);
    }), `${width}x${height}`).toEqual([]);
  }
});

test('Will is there in how he has been set to look, and only for the Basemakers', async ({ page }) => {
  await home(page);
  const usual = await page.evaluate(() => window.pictures.at(-1));
  await page.evaluate(() => localStorage.setItem('softball.looks', JSON.stringify({ version: 14, data: { will: { skin: 'dark', hair: 'black', style: 'long', accessories: ['glasses'], height: 0.95 } } })));
  await page.reload();
  await page.clock.runFor(100);
  expect(await page.evaluate(() => window.pictures.at(-1))).not.toBe(usual);
  await page.evaluate(() => localStorage.setItem('softball.team', JSON.stringify({ version: 14, data: 'the-crabs' })));
  await page.reload();
  await expect(page.locator('.title')).toContainText('The Crabs');
  await expect(page.locator('.waiting')).toHaveCount(0);
});
