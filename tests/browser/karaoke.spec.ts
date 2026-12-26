import { expect, test, type Page } from '@playwright/test';
import { findMisfits } from './misfits';
import { backsUp } from './backups';

test.afterEach(backsUp);

declare const window: Window & { person: any; softball: any; singer: any; sung: any; left: any };
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
});
test.afterEach(() => expect(errors).toEqual([]));
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const onStage = (page: Page) => page.evaluate(() => {
  const { play, turn } = window.softball.parts.karaokeScreens.onStage;
  return { now: play.now(), running: play.running, silent: play.silent, score: turn.score, result: turn.result.id, late: turn.late, judged: turn.judged.size, riffs: turn.riffs.map((r: number[]) => r.length) };
});

/** At the microphone after a match at Hyde Park, with a song chosen. */
async function choosing(page: Page, o: { song?: string; mascot?: boolean } = {}) {
  await page.goto('/?debug');
  await expect(page.getByRole('heading', { name: 'LCSL 27/28' })).toBeVisible();
  await page.mouse.click(4, 4);
  await page.addScriptTag({ path: 'tests/browser/singer.js' });
  await choose(page, o);
}
async function choose(page: Page, o: { song?: string; mascot?: boolean } = {}) {
  await page.evaluate(({ song = 'second-verse', mascot }) => {
    const { parts: P, app } = window.softball;
    const squad = P.team.ourSquad('basemakers');
    const match = P.Match.create(squad, P.team.opposition(P.matchTuning.opponents[0]), 5, { user: 0, venue: 'hyde-park' }).simulate();
    P.pubTonight.comeFrom('hyde-park', match.state);
    const singers = P.pubTonight.whoIsOut().ours.ids.map((id: string) => ({ id, name: squad.players[id].name }));
    singers[mascot ? 'unshift' : 'push']({ id: P.tavern.MASCOT, name: 'Arty' });
    window.sung = window.left = undefined;
    app.open(P.karaokeScreens.karaokeScreen({ singers, song, pub: 'Tattersalls Tavern', open: (el: HTMLElement) => app.open(el), onBack: () => (window.left = true), onSung: (place: number) => (window.sung = place), onDone: () => {} }));
  }, o);
  await expect(page.locator('.tavern[data-ready]')).toBeVisible({ timeout: 60_000 });
}
async function sing(page: Page) {
  await button(page, 'Sing').tap();
  await expect.poll(() => page.evaluate(() => !!window.softball.parts.karaokeScreens.onStage?.play.running), { timeout: 20_000 }).toBe(true);
}
const perform = (page: Page, player: object) => page.evaluate((p) => window.singer(p), player);
const finished = (page: Page) => expect.poll(() => page.evaluate(() => window.sung), { timeout: 100_000 }).not.toBeUndefined();

const PLAYERS = {
  good: { player: { wild: 0.06 }, at: [0.85, 1.001] },
  average: { player: { wild: 0.22, miss: 0.15 }, at: [0.4, 0.88] },
  poor: { player: { wild: 0.4, miss: 0.6, improv: 1 }, at: [0, 0.4] },
} as const;
for (const [name, { player, at }] of Object.entries(PLAYERS)) for (const way of ['with sound', 'with the music off', 'on a slow phone'] as const) test(`${name} player, ${way}`, async ({ page }) => {
  test.setTimeout(240_000);
  // Each takes as long as the song. GitHub does one of each kind, as every one of them is run here before it gets that far.
  test.skip(!!process.env.CI && !['good on a slow phone', 'average with the music off', 'poor with sound'].includes(`${name} ${way}`));
  await choosing(page, { song: way === 'with sound' ? 'extension-lead' : 'second-verse' });
  if (way === 'with the music off') await page.evaluate(() => {
    localStorage.setItem('softball.settings', JSON.stringify({ version: 14, data: { effects: false, music: false } }));
  }).then(() => page.reload()).then(() => page.addScriptTag({ path: 'tests/browser/singer.js' })).then(() => choose(page));
  if (way === 'on a slow phone') await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await sing(page);
  expect((await onStage(page)).silent).toBe(way === 'with the music off');
  await perform(page, player);
  await finished(page);
  const { score, result } = await onStage(page);
  console.log(name, way, score.toFixed(2), result);
  expect(score).toBeGreaterThanOrEqual(at[0]);
  expect(score).toBeLessThan(at[1]);
  await expect(page.locator('.karaoke .gain')).toContainText('Vibes');
  expect(await page.evaluate(findMisfits)).toEqual([]);
});

test('taps are judged by when the screen was touched, on the clock the sound keeps', async ({ page }) => {
  await choosing(page);
  await sing(page);
  // Followed for a while, the song keeps the same time as the sound that is playing
  const drift = await page.evaluate(async () => {
    const { play } = window.softball.parts.karaokeScreens.onStage;
    const { ctx } = window.softball.audio.sound.microphone;
    const gap = () => ctx.currentTime - (ctx.outputLatency || 0) - play.now();
    await new Promise((r) => setTimeout(r, 600));
    const first = gap();
    let worst = 0;
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 60));
      worst = Math.max(worst, Math.abs(gap() - first));
    }
    return worst;
  });
  expect(drift).toBeLessThan(0.1);
});

test('space is as good as a thumb', async ({ page }) => {
  await choosing(page);
  await sing(page);
  const at = await page.evaluate(() => window.softball.parts.karaokeScreens.onStage.turn.cues[0].at);
  await page.waitForFunction((t) => window.softball.parts.karaokeScreens.onStage.play.now() >= t - 0.02, at);
  await page.keyboard.press('Space');
  await expect(page.locator('.said')).toHaveText(/OK|Good|Excellent|Perfect!/);
  expect((await onStage(page)).judged).toBe(1);
});

test('stopping, switching away or turning the phone holds the song, and it carries on from the bar before', async ({ page }) => {
  await choosing(page);
  await sing(page);
  await perform(page, {});
  const until = (t: number) => page.waitForFunction((x) => window.softball.parts.karaokeScreens.onStage.play.now() >= x, t);
  const held = async () => {
    await expect(page.getByRole('heading', { name: 'Hold that note' })).toBeVisible();
    const { now, running } = await onStage(page);
    expect(running).toBe(false);
    await page.waitForTimeout(400);
    expect((await onStage(page)).now).toBe(now);
    await expect(page.locator('.hint')).toBeHidden();
    expect(await page.evaluate(findMisfits)).toEqual([]);
    await button(page, 'Carry on').tap();
    await expect.poll(async () => (await onStage(page)).running).toBe(true);
    const again = (await onStage(page)).now;
    expect(again).toBeLessThan(now);
    expect(again).toBeGreaterThan(now - 4.2);
  };
  await until(6);
  await button(page, 'Pause').tap();
  await held();
  await until(7);
  // A call coming in, as the page sees it
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await held();
  await until(7.5);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  await page.setViewportSize({ width: 844, height: 390 });
  await held();
  // The sound taken away with nothing said about it
  await until(8);
  await page.evaluate(() => window.softball.audio.sound.microphone.ctx.suspend());
  await expect(page.getByRole('heading', { name: 'Hold that note' })).toBeVisible();
  await button(page, 'Leave it for now').tap();
  expect(await page.evaluate(() => [window.left, window.sung])).toEqual([true, undefined]);
});

test('with less movement, the notes still come but the pub keeps still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await choosing(page);
  await sing(page);
  const seen = await page.evaluate(async () => {
    const [pub, lane] = ['.tavern', '.lane'].map((s) => document.querySelector<HTMLCanvasElement>(s)!);
    // Once the first note has come into sight
    while (window.softball.parts.karaokeScreens.onStage.play.now() < 2) await new Promise((r) => setTimeout(r, 50));
    const all = [new Set<string>(), new Set<string>()];
    for (let i = 0; i < 12; i++) {
      all[0].add(pub.toDataURL());
      all[1].add(lane.toDataURL());
      await new Promise((r) => setTimeout(r, 120));
    }
    return all.map((s) => s.size);
  });
  expect(seen[0]).toBe(1);
  expect(seen[1]).toBeGreaterThan(8);
});

test('nothing covers the speakers or the singer at any point, on any phone', async ({ page }, info) => {
  test.setTimeout(240_000);
  await choosing(page, { mascot: true });
  const clear = async (what: string) => {
    expect(await page.evaluate(() => {
      const { parts: P, stage } = window.softball;
      const pub = document.querySelector('.tavern')!.getBoundingClientRect();
      const u = pub.width / stage.width;
      const { speakers, singer } = P.tavern.speakerSpots(stage);
      return [...speakers, singer].flatMap((a) => [...document.querySelectorAll<HTMLElement>('.screen :is(button, .card, .lane, .hint, .said, .singer, h1)')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width && r.left < pub.left + (a.left + a.width) * u && r.right > pub.left + a.left * u && r.top < pub.top + (a.top + a.height) * u && r.bottom > pub.top + a.top * u;
      }).map((el) => `${el.className} ${el.innerText}`));
    }), what).toEqual([]);
    expect(await page.evaluate(findMisfits), what).toEqual([]);
  };
  for (const [width, height] of [[640, 360], [667, 331], [667, 375], [780, 360], [844, 390], [932, 430], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await choose(page, { mascot: true });
    await clear(`choosing at ${width}x${height}`);
    await sing(page);
    // The longest things that are ever said
    await page.evaluate(() => {
      const { karaoke, rating } = window.softball.parts.text;
      const [said, hint] = ['.said', '.hint'].map((s) => document.querySelector<HTMLElement>(s)!);
      window.softball.parts.karaokeScreens.onStage.play.stop();
      window.softball.parts.karaokeScreens.onStage.play.from = 0;
      said.hidden = hint.hidden = false;
      Object.defineProperty(said, 'hidden', { value: false, writable: true });
      said.className = 'said excellent';
      said.textContent = rating.excellent;
      hint.textContent = `${karaoke.yours} ${karaoke.yoursHow}`;
    });
    await clear(`singing at ${width}x${height}`);
    await page.screenshot({ path: info.outputPath(`singing-${width}.png`) });
    await page.evaluate(() => {
      const { app, parts: P } = window.softball;
      for (let i = 0; i < 4; i++) app.open(P.karaokeScreens.sungScreen({ mic: { el: document.querySelector('.tavern') }, sheet: P.karaoke.sheetOf('slow-walk') }, i));
    });
    await clear(`afterwards at ${width}x${height}`);
  }
});

test('after a league match, tapping the speakers starts a turn, and it counts once', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?debug');
  await page.addScriptTag({ path: 'tests/browser/person.js' });
  await page.addScriptTag({ path: 'tests/browser/singer.js' });
  for (const name of ['Season', 'See the draw', 'Skip', 'Start the season']) await button(page, name).tap();
  const store = (key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(`softball.${k}`) ?? 'null')?.data, key);
  // Past the friendly, which is at Regent's Park
  await button(page, 'Simulate').tap();
  while (!(await store('season')).results.some((r: any) => r.stage === 'round1' && r.teams.includes('basemakers'))) {
    if (await button(page, 'Play').isVisible()) {
      await button(page, 'Play').tap();
      if (await page.locator('.event').count()) for (const _ of [1, 2]) await page.locator('.event .go').tap();
      await button(page, 'Line-up').tap();
      await button(page, 'To the toss').tap();
      await button(page, 'Heads').tap();
      await page.locator('.toss .go').first().tap();
      await expect(page.locator('.hud')).toBeVisible({ timeout: 15_000 });
      await page.evaluate(() => window.person.playFor(2400, () => !!document.querySelector('.photo')));
    } else await page.locator('.screen .go').first().tap();
    await page.waitForTimeout(150);
  }
  await button(page, 'How it went').tap();
  const before = (await store('season')).vibes;
  // Straight to the speakers from the result, once anyone who has turned up has said hello
  await expect(button(page, 'To the pub')).toBeVisible();
  await page.locator('.summary .to-mic').tap();
  if (await page.locator('.legend').count()) await button(page, 'Carry on').tap();
  await expect(page.locator('.choose')).toBeVisible();
  await button(page, 'Back').tap();
  await expect(page.locator('.pub-inside .cell')).toHaveCount(4);
  // Inside there are no speakers to tap, but one of the four things to do goes back out to them
  await expect(page.locator('.backdrop')).toHaveAttribute('aria-label', 'Inside The Tattersalls Tavern');
  await expect(page.locator('.to-mic')).toHaveCount(0);
  await page.locator('.cell', { hasText: 'Karaoke' }).tap();
  // Only people who played, and Arty
  const played = Object.values((await store('season.album')).at(-1).match.teams.find((t: any) => t.id === 'basemakers').players).map((p: any) => p.name);
  const first = await page.locator('.singer b').innerText();
  expect(played).toContain(first);
  await button(page, 'The one before').tap();
  await expect(page.locator('.singer b')).toHaveText('Arty');
  await button(page, 'The next one').tap();
  await expect(page.locator('.singer b')).toHaveText(first);
  await sing(page);
  await perform(page, { wild: 0.04 });
  await expect(page.getByRole('heading', { name: 'What a night!' })).toBeVisible({ timeout: 90_000 });
  // Safe before anything else is pressed
  const s = await store('season');
  expect(s.evening).toMatchObject({ karaoke: 0 });
  expect(s.vibes).toBe(Math.min(100, before + 6));
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }));
  const picture = page.waitForEvent('download');
  await button(page, 'Share').tap();
  expect((await picture).suggestedFilename()).toBe('lcsl-27-28-karaoke.png');
  await button(page, 'Carry on').tap();
  await expect(page.locator('.cell', { hasText: 'Karaoke' })).toBeDisabled();
  await expect(page.locator('.to-mic')).toHaveCount(0);
  expect(await page.evaluate(findMisfits)).toEqual([]);
  const { match, reports } = (await store('season.album')).at(-1);
  expect(match.sang).toBeTruthy();
  for (const r of Object.values(reports) as any[]) expect(r.blocks.at(-1).text).toMatch(/^P\.S\./);
});

test('a good tap keeps the singer on the note, and a missed one lets it wander', async ({ page }) => {
  await page.goto('/?debug');
  const cents = await page.evaluate(async () => {
    const { Singalong, karaoke } = window.softball.parts;
    const real = karaoke.sheetOf('second-verse');
    // One long A, with nothing else playing
    const note = { step: 0, at: 0, time: 2, pitch: 'A4', cue: 'hold', syllable: 'la' };
    const sheet = { ...real, notes: [note], gaps: [], chorus: 99, bars: [{ chord: 'D', band: 'end', part: 'verse' }] };
    const sung = async (what: 'tapped' | 'missed') => {
      const ctx = new OfflineAudioContext(1, 44100, 44100);
      const turn = new karaoke.Turn(sheet);
      const play = Object.assign(new Singalong(sheet, turn), { mic: { ctx, to: ctx.destination }, bus: ctx.destination });
      sheet.bars[0].band = 'count';
      play.play(0, 0);
      if (what === 'tapped') play.settle(note);
      const wave = (await ctx.startRendering()).getChannelData(0);
      // How long each wave is just after the point where a missed one starts to go
      const from = Math.round(0.4 * 44100);
      let best = [0, 0];
      for (let lag = 80; lag < 125; lag += 0.25) {
        let sum = 0;
        for (let i = 0; i < 1600; i++) {
          const at = from + i + lag;
          const low = Math.floor(at);
          sum += wave[from + i] * (wave[low] + (wave[low + 1] - wave[low]) * (at - low));
        }
        if (sum > best[0]) best = [sum, lag];
      }
      return 1200 * Math.log2(44100 / best[1] / 440);
    };
    return { tapped: await sung('tapped'), missed: await sung('missed') };
  });
  console.log(cents);
  expect(Math.abs(cents.tapped)).toBeLessThan(25);
  expect(cents.missed).toBeLessThan(-70);
});

/** Plays a one-off match, from the title to the pub afterwards. */
async function oneOff(page: Page, park: string) {
  await button(page, 'Play a match').tap();
  await button(page, 'To the toss').tap();
  await page.getByRole('radio', { name: park }).tap();
  await button(page, 'Heads').tap();
  await page.locator('.toss .go').first().tap();
  await expect(page.locator('.hud')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => window.person.playFor(2400, () => !!document.querySelector('.summary')));
  await expect(page.locator('.summary')).toBeVisible();
}
const over = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('softball.match.over') ?? 'null')?.data);
const helpers = async (page: Page) => {
  for (const path of ['person', 'singer']) await page.addScriptTag({ path: `tests/browser/${path}.js` });
};

test('a one-off match at Hyde Park has one turn, and closing the game part way loses nothing', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?debug');
  await helpers(page);
  await oneOff(page, 'Hyde Park');
  const words = await page.locator('.final').innerText();
  // Two ways to start, and the main button is still the way on
  await expect(button(page, 'Karaoke')).toBeVisible();
  await page.locator('.to-mic').tap();
  const played = Object.values((await over(page)).story.match.teams.find((t: any) => t.id === 'basemakers').players).map((p: any) => p.name);
  expect(played).toContain(await page.locator('.singer b').innerText());
  await button(page, 'Back').tap();
  await expect(page.locator('.final')).toHaveText(words, { useInnerText: true });
  await expect(page.locator('.summary .go')).toHaveText('Play again');
  expect(await page.evaluate(findMisfits)).toEqual([]);
  // The numbers are a tap away, and so is the way back
  await button(page, 'The numbers').tap();
  await expect(page.locator('.result .line')).toBeVisible();
  await expect(page.locator('.result .facts')).toContainText('Fair play');
  expect(await page.evaluate(findMisfits)).toEqual([]);
  await button(page, 'Back').tap();
  await button(page, 'Match report').tap();
  const report = await page.locator('.paper').innerText();
  await button(page, 'Done').tap();
  await button(page, 'Karaoke').tap();
  await sing(page);
  await page.waitForFunction(() => window.softball.parts.karaokeScreens.onStage.play.now() > 4);

  // Closed in the middle of the song
  await page.reload();
  await helpers(page);
  await expect(page.locator('.final')).toHaveText(words, { useInnerText: true });
  await button(page, 'Karaoke').tap();
  await sing(page);
  await perform(page, { wild: 0.04 });
  await expect(page.getByRole('heading', { name: 'What a night!' })).toBeVisible({ timeout: 90_000 });
  // There is no season for any Vibes to go into
  expect(await page.locator('.karaoke').innerText()).not.toMatch(/vibes/i);
  await expect(button(page, 'Share')).toBeVisible();
  expect(await page.evaluate(findMisfits)).toEqual([]);
  // Closed again, straight after it
  await page.reload();
  await expect(page.locator('.summary .go')).toHaveText('Play again');
  await expect(button(page, 'Karaoke')).toHaveCount(0);
  await expect(button(page, 'Home')).toBeVisible();
  await button(page, 'Match report').tap();
  const after = await page.locator('.paper').innerText();
  expect(after).toMatch(/P\.S\./);
  expect(after.replace(/\s+/g, ' ')).toContain(report.trim().split('\n')[0].trim());
  await button(page, 'Done').tap();
  await button(page, 'Home').tap();
  await expect(button(page, 'Play a match')).toBeVisible();
  expect(await over(page)).toBeUndefined();
  await page.reload();
  await expect(button(page, 'Play a match')).toBeVisible();
});

test('a turn after a one-off match comes back to the result, and Play again leaves it behind', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/?debug');
  await helpers(page);
  await oneOff(page, 'Hyde Park');
  await button(page, 'Karaoke').tap();
  await sing(page);
  await perform(page, { miss: 0.92, improv: 0 });
  await expect(page.getByRole('heading', { name: 'Everybody joined in' })).toBeVisible({ timeout: 90_000 });
  await button(page, 'Carry on').tap();
  for (const name of ['Match report', 'Home', 'Play again']) await expect(button(page, name)).toBeVisible();
  await expect(button(page, 'Karaoke')).toHaveCount(0);
  // Only a good one is written about
  expect((await over(page)).story.match.sang).toBeUndefined();
  await button(page, 'Play again').tap();
  await expect(button(page, 'To the toss')).toBeVisible();
  expect(await over(page)).toBeUndefined();
});

test('one-off matches anywhere else, and other teams, have no karaoke', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/?debug');
  await helpers(page);
  for (const park of ["Regent's Park", 'Finsbury Park']) {
    await oneOff(page, park);
    await expect(page.locator('.backdrop')).toHaveAttribute('aria-label', 'The Sheephaven Bay');
    await expect(page.locator('.to-mic')).toHaveCount(0);
    await expect(button(page, 'Karaoke')).toHaveCount(0);
    await button(page, 'Home').tap();
  }
  await page.evaluate(() => localStorage.setItem('softball.team', JSON.stringify({ version: 14, data: 'the-crabs' })));
  await page.reload();
  await helpers(page);
  await oneOff(page, 'Hyde Park');
  await expect(button(page, 'Karaoke')).toHaveCount(0);
});
