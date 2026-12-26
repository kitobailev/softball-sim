import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import text from '../../data/text.json' with { type: 'json' };

const SITE = 'https://kitobailev.github.io/softball-sim/';

test('a chat app that reads the link finds a title, a line about it and a picture', async ({ request }) => {
  // As it comes, before anything has run
  const page = await (await request.get('/')).text();
  const said = (name: string) => new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`).exec(page)?.[1];
  for (const card of ['og', 'twitter']) {
    expect(said(`${card}:title`)).toBe('LCSL 27/28: Basemakers Edition');
    expect(said(`${card}:description`)).toBe(text.site.about);
    expect(said(`${card}:image`)).toBe(`${SITE}preview.jpg`);
  }
  expect(said('og:url')).toBe(SITE);
  expect(said('twitter:card')).toBe('summary_large_image');
  expect(said('robots')).toBe('noindex');
  // Some only read the start of a page
  expect(page.indexOf('og:image')).toBeLessThan(2000);
  const picture = await request.get('/preview.jpg');
  expect(picture.headers()['content-type']).toBe('image/jpeg');
  const jpg = await picture.body();
  expect(jpg.length).toBeLessThan(300_000);
  // The size is in the frame header
  let at = 2;
  while (![0xc0, 0xc2].includes(jpg[at + 1])) at += 2 + jpg.readUInt16BE(at + 2);
  expect([jpg.readUInt16BE(at + 7), jpg.readUInt16BE(at + 5)]).toEqual([1200, 630]);
  // Nobody's phone has to keep a copy to play with no signal
  expect(readFileSync('dist/offline.js', 'utf8')).not.toContain('preview.jpg');
});

/** Shares a small picture on a made-up phone, and says what its share menu was given. */
const shared = (page: Page, phone: { takes: 'everything' | 'pictures' | 'nothing'; does?: string }) =>
  page.evaluate(async ({ takes, does }) => {
    const given: { files: string[]; title?: string; text?: string; url?: string }[] = [];
    const put = (name: string, value: unknown) => Object.defineProperty(navigator, name, { value, configurable: true });
    put('canShare', (d: ShareData) => takes === 'everything' || (takes === 'pictures' && !d.text && !d.title && !d.url));
    put('share', async (d: ShareData) => {
      given.push({ ...d, files: d.files!.map((f) => `${f.name} ${f.type}`) });
      if (does) throw new DOMException('', does);
    });
    let saved = '';
    HTMLAnchorElement.prototype.click = function () { saved = this.download; };
    const print = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
    print.getContext('2d')!.fillRect(0, 0, 320, 180);
    const result = await (window as any).softball.parts.reportImage.sharePicture(print, 'We won 9-8');
    return { result, given, saved };
  }, phone);
const PICTURE = 'lcsl-27-28-team-photo.png';
const files = [`${PICTURE} image/png`];

test('the link goes with a shared picture where it can, and the picture is never put at risk for it', async ({ page }) => {
  await page.goto('/?debug');
  await expect(page.locator('.home')).toBeVisible();
  expect(await shared(page, { takes: 'everything' })).toEqual({ result: 'shared', given: [{ files, title: 'We won 9-8', text: `We won 9-8\n${SITE}` }], saved: '' });
  // Will not take words as well
  expect(await shared(page, { takes: 'pictures' })).toEqual({ result: 'shared', given: [{ files }], saved: '' });
  // Cannot share, says it can and then does not, and somebody changing their mind
  expect(await shared(page, { takes: 'nothing' })).toEqual({ result: 'saved', given: [], saved: PICTURE });
  expect(await shared(page, { takes: 'everything', does: 'NotAllowedError' })).toMatchObject({ result: 'saved', saved: PICTURE });
  expect(await shared(page, { takes: 'everything', does: 'AbortError' })).toMatchObject({ result: 'cancelled', saved: '' });
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });
  test('the picture goes by itself, as some apps drop it if there are words', async ({ page }) => {
    await page.goto('/?debug');
    await expect(page.locator('.home')).toBeVisible();
    expect((await shared(page, { takes: 'everything' })).given).toEqual([{ files }]);
  });
});
