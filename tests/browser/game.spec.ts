import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { findMisfits as misfits } from './misfits';
import { backsUp } from './backups';

test.afterEach(backsUp);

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
  await expect(page.getByRole('heading', { name: 'LCSL 27/28' })).toBeVisible();
  await expect(page.getByText('Basemakers Edition')).toBeVisible();
  await expect(page).toHaveTitle('LCSL 27/28');
  const app = await page.evaluate(() => fetch('manifest.webmanifest').then((r) => r.json()));
  expect(app).toMatchObject({ name: 'LCSL 27/28: Basemakers Edition', short_name: 'LCSL 27/28', start_url: './' });
  await page.addScriptTag({ path: 'tests/browser/person.js' });
}
async function startMatch(page: Page) {
  await open(page);
  // Someone who has played before, so nobody waits to be taught
  await page.evaluate(() => {
    const { version } = JSON.parse(localStorage.getItem('softball.settings') ?? 'null') ?? { version: 13 };
    for (const key of ['batting', 'fielding', 'aiming']) localStorage.setItem(`softball.seen.${key}`, JSON.stringify({ version, data: true }));
  });
  await button(page, 'Play a match').tap();
  await button(page, 'To the toss').tap();
  await button(page, 'Heads').tap();
  await page.locator('.toss .go').first().tap();
  await atThePark(page);
}
/** Takes the usual answer to everything before a match. */
async function settle(page: Page) {
  if (await page.locator('.event').count()) {
    await page.locator('.event .go').tap();
    await page.locator('.event .go').tap();
  }
  await button(page, 'Line-up').tap();
}
/** The park is painted in the background, so wait for it. */
// Painting a park is real work, and slow when several browsers share a computer.
const atThePark = (page: Page) => expect(page.locator('.hud')).toBeVisible({ timeout: 15_000 });
const state = (page: Page) => page.evaluate(() => window.softball.match().snapshot());

const store = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(`softball.${k}`) ?? 'null')?.data, key);
/**
 * The saved match is as it was left, apart from the workings of an at bat that had only just begun, which starts again.
 * Once it reopens, the other side may bat on straight away, so after that only the past is compared.
 */
async function carriesOn(page: Page, key: string, before: { log: unknown[]; keyMomentsUsed: number; rng: number; aimedAt?: number[] }) {
  const { keyMomentsUsed, rng, aimedAt = [], ...left } = before;
  const saved = await store(page, key);
  expect(saved).toMatchObject(left);
  // Nothing aimed yet is the same as no list
  expect(saved.aimedAt ?? []).toEqual(aimedAt);
  await button(page, 'Carry on').tap();
  await atThePark(page);
  expect((await state(page)).log.slice(0, before.log.length)).toEqual(before.log);
}

test('a whole match can be played with the thumb controls', async ({ page }) => {
  await startMatch(page);
  const seconds = await page.evaluate(() => window.person.playFor(2400, window.person.finished));
  await expect(page.locator('.summary h1')).toHaveText(/You win!|A draw|Beaten this time/);
  expect(seconds).toBeLessThan(1000);

  const { seen, score } = await page.evaluate(() => ({ seen: window.person.seen, score: window.person.score() }));
  await expect(page.locator('.final dd')).toHaveText(score.map(String));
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
  await carriesOn(page, 'match', before);
});

test('pausing stops the game, and carrying on restarts it', async ({ page }) => {
  await startMatch(page);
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

for (const what of ['Batting', 'Catching']) test(`getting ready: choices are kept, and ${what.toLowerCase()} training takes about 20 seconds`, async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await open(page);
  await button(page, 'Season').tap();
  await button(page, 'See the draw').tap();
  await button(page, 'Skip').tap();
  await button(page, 'Start the season').tap();
  await button(page, 'Play').tap();
  if (await page.locator('.event').count()) for (const _ of [1, 2]) await page.locator('.event .go').tap();
  const cell = (name: string) => page.locator('.cell', { hasText: name });
  await cell('Snacks').tap();
  await cell('Costume').tap();
  await cell('Positions').tap();
  await expect(cell('Costume')).toContainText('Loud shirts');
  expect(await findMisfits(page)).toEqual([]);
  await cell('Training').tap();
  expect(await findMisfits(page)).toEqual([]);
  await cell(what).tap();
  await atThePark(page);
  const { seconds } = await page.evaluate(() => {
    const seconds = window.person.playFor(60, () => !!document.querySelector('.screen'));
    return { seconds };
  });
  expect(seconds).toBeGreaterThan(8);
  expect(seconds).toBeLessThan(32);
  await expect(page.locator('.event')).toContainText(/training|session/);
  expect(await findMisfits(page)).toEqual([]);
  await button(page, 'Carry on').tap();
  await expect(cell('Training')).toContainText(what);
  await button(page, 'Line-up').tap();
  await button(page, 'To the toss').tap();
  await button(page, 'Heads').tap();
  await page.locator('.toss .go').first().tap();
  await atThePark(page);
  expect(await page.evaluate(() => window.softball.match().state)).toMatchObject({ costume: 'loud', field: 'deep' });
  // The line-up kept for next time still has everyone in it.
  expect(await store(page, 'lineup')).toBeUndefined();
});

test('batting practice runs in real time with real touches', async ({ page }) => {
  await open(page);
  await button(page, 'Practice').tap();
  await expect(page.locator('.skills.titled li')).toHaveCount(4);
  await button(page, 'Bat').tap();
  await atThePark(page);
  // Swing at everything until the at bat is over.
  await expect(async () => {
    if (await page.locator('.main').isVisible()) await page.locator('.main').tap({ timeout: 500 }).catch(() => {});
    await expect(button(page, 'Go again')).toBeVisible({ timeout: 700 });
  }).toPass({ timeout: 45_000 });
  expect(await findMisfits(page)).toEqual([]);
});

// Struck perfectly, then badly, by setting the aim and the moment of the tap.
for (const calm of [false, true]) test(`a swing is rated beside the ball${calm ? ', with less movement' : ''}`, async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  if (calm) await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await button(page, 'Practice').tap();
  await button(page, 'Bat').tap();
  await atThePark(page);
  const swing = (late: number, low: number) => page.evaluate(([late, low]) => {
    const { scene, game } = window.softball;
    game.loop.sleep();
    let now = performance.now();
    const step = () => game.step((now += 16), 16);
    // A foul has the next pitch waiting already.
    scene.timers = [];
    scene.nextPitch();
    while (scene.phase !== 'flight') step();
    scene.aim = { x: scene.pitch.x, h: scene.pitch.h - low };
    scene.pitch.strike = true;
    scene.tapTime = scene.pitch.duration - 0.05 + late;
    while (scene.phase === 'flight') step();
    const el = document.querySelector('.rating')!.getBoundingClientRect();
    const button = document.querySelector('.main')!.getBoundingClientRect();
    return { text: document.querySelector('.rating')!.textContent, frozen: scene.freeze > 0, clear: !button.width || el.right < button.left || el.bottom < button.top, inside: el.left > 0 && el.right < innerWidth && el.bottom < innerHeight && el.width > 0 };
  }, [late, low]);
  const fine = { clear: true, inside: true };
  // The pitch may be a bad one, so throw until there is a strike.
  await page.evaluate(() => {
    const { atBat } = window.softball.scene.view;
    const next = atBat.nextPitch.bind(atBat);
    atBat.nextPitch = () => { let p; do p = next(); while (!p.strike); return p; };
    const respond = atBat.respond.bind(atBat);
    atBat.respond = (a: unknown) => { const o = respond(a); atBat.count = { balls: 0, strikes: 0 }; atBat.result = null; return o; };
  });
  expect(await swing(0, 0)).toEqual({ text: 'Perfect!', frozen: !calm, ...fine });
  expect(await swing(-0.12, 0)).toMatchObject({ text: expect.stringMatching(/^(OK|Good)A bit early$/), ...fine });
  expect(await swing(0, 0.8)).toMatchObject({ text: expect.stringMatching(/^(OK|Good)Aim higher$/), ...fine });
});

/** Anything outside the screen, or with words that do not fit its box. */
const findMisfits = (page: Page) => page.evaluate(misfits);

// A small phone, a phone with browser bars showing, and a long thin one.
for (const [width, height] of [[640, 360], [667, 331], [915, 412]]) {
  test(`everything fits at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const misfits = () => findMisfits(page);
    await open(page);
    expect(await misfits(), 'home').toEqual([]);
    await button(page, 'Settings').tap();
    expect(await misfits(), 'settings').toEqual([]);
    await button(page, 'Done').tap();
    await button(page, 'Practice').tap();
    expect(await misfits(), 'practice').toEqual([]);
    await button(page, 'Back').tap();
    await button(page, 'Play a match').tap();
    await page.locator('.person').first().tap();
    expect(await misfits(), 'line-up').toEqual([]);
    // Everyone on the bench is in view, and no name is cut short
    expect(await page.locator('.bench').evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    expect(await page.locator('.person').evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent))).toEqual([]);
    await button(page, 'To the toss').tap();
    expect(await misfits(), 'toss').toEqual([]);
    await button(page, 'Heads').tap();
    expect(await misfits(), 'toss result').toEqual([]);
    await page.locator('.toss .go').first().tap();
    await atThePark(page);
    // Look at each new screen and set of buttons through a whole match.
    const found: string[] = [];
    for (let i = 0; i < 90 && !(await page.evaluate(() => window.person.finished())); i++) {
      found.push(...(await misfits()));
      await page.evaluate(() => {
        const what = () => document.querySelector('.screen')?.className + [...document.querySelectorAll<HTMLElement>('.controls button')].filter((b) => b.offsetParent).map((b) => b.innerText).join();
        const before = what();
        let t = 0;
        window.person.playFor(60, () => ++t > 60 && what() !== before);
      });
    }
    await page.evaluate(() => window.person.playFor(2400, window.person.finished));
    found.push(...(await misfits()));
    expect([...new Set(found)]).toEqual([]);
  });
}

test('live play runs at a steady speed, moves smoothly, and never hurries a decision', async ({ page }) => {
  await startMatch(page);
  const found = await page.evaluate(() => {
    const { scene } = window.softball;
    const seen = { jump: 0, whileChoosing: 0, step: 0, fielded: 0 };
    type Frame = { play: unknown; pace: number; choosing: boolean; spots: Record<string, { x: number; y: number }> };
    const frames: Frame[] = [];
    window.person.playFor(2400, () => {
      const last = frames.pop();
      if (scene.phase !== 'play' || scene.view.auto) return window.person.finished();
      const play = scene.play;
      const now = { play, pace: scene.pace.now, choosing: !!document.querySelector('.choices:not([hidden])'), spots: Object.fromEntries(Object.entries(scene.motion.fielders as Record<string, { x: number; y: number }>).map(([k, m]) => [k, { x: m.x, y: m.y }])) };
      if (last && last.play === play) {
        const change = Math.abs(now.pace - last.pace);
        seen.jump = Math.max(seen.jump, change);
        // The one exception is a catch in slow motion, which eases too.
        if (last.choosing && now.choosing && !play.slow) seen.whileChoosing = Math.max(seen.whileChoosing, change);
        for (const [k, m] of Object.entries(now.spots)) seen.step = Math.max(seen.step, Math.hypot(m.x - last.spots[k].x, m.y - last.spots[k].y));
      } else if (scene.view.role === 'pitch') seen.fielded++;
      frames.push(now);
      return window.person.finished();
    });
    return seen;
  });
  // Only that there was something to measure. How many come our way is down to chance.
  expect(found.fielded).toBeGreaterThan(2);
  expect(found.jump).toBeLessThan(0.05);
  expect(found.whileChoosing).toBe(0);
  // Nobody moves further in a frame than a sprint would take them.
  expect(found.step).toBeLessThan(1.6);
});

test('holding the phone upright pauses and asks you to turn it', async ({ page }) => {
  await startMatch(page);
  await page.setViewportSize({ width: 390, height: 750 });
  await expect(page.getByText('Turn your phone sideways')).toBeVisible();
  expect(await page.evaluate(() => window.softball.scene.paused)).toBe(true);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.getByText('Turn your phone sideways')).toBeHidden();
  await button(page, 'Carry on').tap();
  // The picture is redrawn to fill the turned screen.
  const gap = await page.evaluate(() => innerWidth - document.getElementById('stage')!.clientWidth);
  expect(gap).toBeLessThan(8);
});

/** Changes team the way a person would, from the home screen. */
async function changeTeam(page: Page, name: string | RegExp, say = 'Play as them') {
  await button(page, 'Settings').tap();
  await button(page, 'Change team').tap();
  const team = page.locator('.change-team').getByRole('button', { name });
  for (const group of await page.locator('.team-groups button').allInnerTexts()) {
    if (await team.isVisible()) break;
    await page.getByRole('radio', { name: group, exact: true }).tap();
  }
  await team.tap();
  const opened = page.waitForEvent('load');
  await button(page, say).tap();
  await opened;
  await expect(page.getByRole('heading', { name: 'LCSL 27/28' })).toBeVisible();
}

test('someone new lands in the Basemakers Edition, with no mention of any other team', async ({ page }) => {
  await open(page);
  await expect(page.locator('.title')).toHaveText('LCSL 27/28Basemakers Edition');
  expect(await page.locator('.home button').allInnerTexts()).toEqual(expect.arrayContaining(['Play a match', 'Season', 'Settings']));
  expect(await page.locator('.home').innerText()).not.toMatch(/team|play as/i);
  await expect(page.locator('.home .backdrop')).toHaveAttribute('aria-label', /office/);
  await button(page, 'Play a match').tap();
  await expect(page.locator('.roster')).toContainText('Keith');
  // There is no changing team in the middle of a match.
  await button(page, 'To the toss').tap();
  await button(page, 'Heads').tap();
  await page.locator('.toss .go').first().tap();
  await atThePark(page);
  await button(page, 'Pause').tap();
  await button(page, 'Settings').tap();
  await expect(button(page, 'Change team')).toHaveCount(0);
});

test('a Basemakers season is just as it was after a spell with another team', async ({ page }) => {
  const saved = JSON.parse(readFileSync('tests/saves/version10.json', 'utf8'));
  await page.goto('/?debug');
  await page.evaluate((all) => { for (const [k, v] of Object.entries(all)) localStorage.setItem(`softball.${k}`, JSON.stringify(v)); }, saved);
  await page.goto('/?debug');
  const hub = async () => {
    await button(page, 'Season').tap();
    await expect(button(page, 'Carry on')).toBeVisible();
    const words = await page.locator('.hub').innerText();
    await page.getByRole('button', { name: /^Home/ }).tap();
    return words;
  };
  const before = await hub();
  await changeTeam(page, 'The Crabs');
  await expect(page.getByText('Basemakers Edition')).toHaveCount(0);
  await button(page, 'Season').tap();
  await button(page, 'See the draw').tap();
  await button(page, 'Skip').tap();
  await button(page, 'Start the season').tap();
  const theirs = await store(page, 'team.the-crabs.season');
  expect([theirs.us, theirs.week]).toEqual(['the-crabs', 1]);
  await page.goto('/?debug');
  await changeTeam(page, /^Basemakers/, 'Carry on as them');
  await expect(page.getByText('Basemakers Edition')).toBeVisible();
  for (const key of ['season', 'season.album', 'season.match', 'career', 'lineup', 'legends', 'looks']) expect(await store(page, key), key).toEqual(saved[key].data);
  expect(await hub()).toBe(before);
  await changeTeam(page, 'The Crabs', 'Carry on as them');
  expect(await store(page, 'team.the-crabs.season')).toEqual(theirs);
});

test('a whole season with another team never shows anything that belongs to the Basemakers', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?debug&team=rowntrees-fruit-pistols');
  await button(page, 'Yes').tap();
  await expect(page.locator('.title')).toContainText("Rowntree's Fruit Pistols");
  const said = await page.evaluate(async () => {
    const all: string[] = [];
    const names = (el: Element) => [...el.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label'));
    const note = () => {
      const ui = document.getElementById('ui')!;
      const words = [ui.innerText, ...names(ui)].join('\n');
      if (all.at(-1) !== words) all.push(words);
    };
    const find = (...labels: string[]) => [...document.querySelectorAll<HTMLButtonElement>('.screen button')].find((b) => labels.includes(b.innerText.split('\n')[0]));
    const wait = () => new Promise((done) => setTimeout(done, 40));
    note();
    find('Settings')!.click(); note(); find('Your players')!.click(); note(); find('Done')!.click(); find('Done')!.click();
    find('Career')!.click(); note(); find('Back', 'Home')?.click();
    find('Season')!.click();
    let read = 0;
    for (let i = 0; i < 1500 && !document.querySelector('.ending'); i++) {
      note();
      // The first few matches are read about in every style there is.
      if (document.querySelector('.summary') && read < 3) {
        read++;
        find('Match report')!.click();
        while (!document.querySelector('.paper')) await new Promise((r) => setTimeout(r, 20));
        note();
        for (let n = 0; ; n++) {
          find('Style')!.click(); note();
          const styles = document.querySelectorAll<HTMLButtonElement>('.styles button:not(:disabled)');
          if (n >= styles.length) { find('Back')!.click(); break; }
          styles[n].click(); note();
        }
        find('Done', 'Back')?.click();
        await wait();
      }
      (find('Simulate') ?? find('Skip') ?? document.querySelector<HTMLElement>('.screen .go'))?.click();
      await wait();
    }
    note();
    return all;
  });
  await expect(page.locator('.ending')).toBeVisible();
  expect(said.length).toBeGreaterThan(30);
  const people = JSON.parse(readFileSync('data/basemakers.json', 'utf8'));
  const names = [...people.players, ...people.legends].map((p: { name: string }) => p.name).filter((n: string) => n !== 'Will').join('|');
  for (const text of said) {
    expect(text).not.toMatch(/\bArty\b|\bcats?\b|Basemakers Edition|A Basemaker\b|Up the Basemakers|Dear Basemakers|Sheephaven|Mornington|sideways|the office/i);
    // Unless it is the Basemakers they are playing
    if (!text.includes('Basemakers')) expect(text).not.toMatch(new RegExp(`\\b(${names})\\b`));
  }
});

test('a made-up team can have names and colours of its own, and a name is only ever a name', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?debug&team=parkinsons-peacocks');
  await button(page, 'Yes').tap();
  await expect(page.locator('.title')).toContainText("Parkinson's Peacocks");
  expect(await findMisfits(page)).toEqual([]);
  await button(page, 'Settings').tap();
  await button(page, 'Your players').tap();
  const name = page.getByLabel('First name');
  const first = await name.inputValue();
  await button(page, 'Next player').tap();
  await name.fill(first);
  await name.press('Enter');
  await expect(page.locator('.looks .problem')).toContainText('already have one');
  await name.fill('<img src=x onerror=alert(1)>');
  await name.press('Enter');
  const typed = await name.inputValue();
  expect(typed).toMatch(/^[a-z ]{1,10}$/);
  expect(await findMisfits(page)).toEqual([]);
  await page.getByRole('radio', { name: 'Team kit' }).tap();
  await page.getByRole('radiogroup', { name: 'Shirt' }).getByRole('radio', { name: 'Purple' }).tap();
  await page.getByRole('radio', { name: 'Pinstripe' }).tap();
  expect(await findMisfits(page)).toEqual([]);
  await page.goto('/?debug');
  await expect(page.locator('.title')).toContainText("Parkinson's Peacocks");
  expect(await page.evaluate(() => window.softball.parts.edition.kitOf('parkinsons-peacocks').body)).toBe('#6B4A96');
  await button(page, 'Play a match').tap();
  await expect(page.locator('.list').first()).toContainText(typed);
  await expect(page.locator('img')).toHaveCount(0);
  // The Basemakers are real people in their real kit, so theirs stay as they are.
  await page.goto('/?debug&team=basemakers');
  await button(page, 'Yes').tap();
  await expect(page.locator('.title')).toContainText('Basemakers Edition');
  await button(page, 'Settings').tap();
  await button(page, 'How we look').tap();
  await expect(name).toHaveCount(1);
  await expect(name).toBeHidden();
  await expect(page.getByRole('radio', { name: 'Team kit' })).toHaveCount(0);
});

test('anyone else who plays the Basemakers meets them as they are', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?debug&team=the-crabs');
  await button(page, 'Yes').tap();
  await expect(page.locator('.title')).toContainText('The Crabs');
  await page.evaluate(async () => {
    const { parts, scene, play } = window.softball;
    await scene.setPark('regents-park', 'grass');
    document.querySelector('.screen')?.remove();
    play(parts.Match.create(parts.team.opposition('basemakers'), parts.team.ourSquad('the-crabs'), 4, { user: 1, venue: 'regents-park' }));
  });
  await atThePark(page);
  const names = JSON.parse(readFileSync('data/basemakers.json', 'utf8')).players.map((p: { name: string }) => p.name);
  const { teams } = await state(page);
  expect(teams[0].batting).toHaveLength(10);
  for (const p of Object.values<{ name: string }>(teams[0].players)) expect(names).toContain(p.name);
  await expect(page.locator('.hud')).toContainText(teams[0].players[teams[0].batting[0]].name);
});

test('turning the phone on the way to the park still gets there', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await open(page);
  await button(page, 'Play a match').tap();
  await button(page, 'To the toss').tap();
  await button(page, 'Heads').tap();
  // Somewhere that is not painted yet, so there is a wait
  // They have been to every park before, so there is no map on the way
  await page.evaluate(() => localStorage.setItem('softball.seen.parks', JSON.stringify({ version: 14, data: window.softball.parts.outings.PARKS })));
  await page.evaluate(() => void window.softball.scene.setPark('regents-park', 'grass'));
  await page.locator('.toss .go').first().tap();
  await expect(page.locator('.walk')).toBeVisible();
  await page.setViewportSize({ width: 700, height: 360 });
  await atThePark(page);
});
test('turning the phone while the map is up still gets there', async ({ page }) => {
  await open(page);
  await button(page, 'Play a match').tap();
  await button(page, 'To the toss').tap();
  await button(page, 'Heads').tap();
  await page.locator('.toss .go').first().tap();
  await expect(page.locator('.journey')).toBeVisible();
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(400);
  await page.setViewportSize({ width: 700, height: 360 });
  await atThePark(page);
  await expect(page.locator('.journey')).toHaveCount(0);
});

test('a link for a team asks first, and only once', async ({ page }) => {
  await page.goto('/?debug&team=the-crabs');
  await expect(page.getByRole('heading', { name: 'Play as The Crabs?' })).toBeVisible();
  await button(page, 'Basemakers Edition').tap();
  await expect(page.locator('.title')).toContainText('Basemakers Edition');
  expect(page.url()).not.toContain('team');
  await page.goto('/?debug&team=the-crabs');
  const opened = page.waitForEvent('load');
  await button(page, 'Yes').tap();
  await opened;
  await expect(page.locator('.title')).toContainText('The Crabs');
  // Someone who has a team is asked too, and a link for the one they have asks nothing.
  await page.goto('/?debug&team=basemakers');
  await button(page, 'Stay with The Crabs').tap();
  await expect(page.locator('.title')).toContainText('The Crabs');
  for (const team of ['the-crabs', 'nobody', '']) {
    await page.goto(`/?debug&team=${team}`);
    await expect(button(page, 'Play a match')).toBeVisible();
    await expect(page.locator('.title')).toContainText('The Crabs');
  }
});

test('another team can be chosen in Settings, and played from the title to the match report', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?debug');
  await changeTeam(page, 'DT Underdogs');
  await expect(page.getByRole('heading', { name: 'LCSL 27/28' })).toBeVisible();
  await expect(page.getByText('Basemakers Edition')).toHaveCount(0);
  // The secret code is the Basemakers' own.
  await expect(page.locator('[data-base]')).toHaveCount(0);
  await page.addScriptTag({ path: 'tests/browser/person.js' });
  const seen: string[] = [];
  const look = async () => seen.push(await page.locator('#ui').innerText());
  await button(page, 'Season').tap();
  await look();
  await button(page, 'See the draw').tap();
  await button(page, 'Skip').tap();
  await button(page, 'Start the season').tap();
  await look();
  await button(page, 'Play').tap();
  await look();
  await settle(page);
  await button(page, 'To the toss').tap();
  await button(page, 'Heads').tap();
  await page.locator('.toss .go').first().tap();
  await atThePark(page);
  expect((await state(page)).teams.map((t: { id: string }) => t.id)).toContain('dt-underdogs');
  await page.evaluate(() => window.person.playFor(2400, window.person.finished));
  await look();
  const match = (await store(page, 'team.dt-underdogs.season.album'))[0].match;
  expect(match.teams[match.user].id).toBe('dt-underdogs');
  await button(page, 'Match report').tap();
  await look();
  await button(page, 'Done').tap();
  await button(page, 'To the pub').tap();
  // Their pub is as it was, and they go straight in.
  await expect(page.locator('.arrive')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Home Plate' })).toBeVisible();
  await look();
  await page.locator('.cell', { hasText: 'Pass on a tip' }).tap();
  await look();
  await button(page, 'Pass it on').tap();
  await button(page, 'Head home').tap();
  await look();
  const season = await store(page, 'team.dt-underdogs.season');
  expect(season.us).toBe('dt-underdogs');
  expect(season.results[0].teams).toContain('dt-underdogs');
  // The Basemakers are still a team in the league, so their name alone is fine.
  for (const text of seen) expect(text).not.toMatch(/Basemakers Edition|A Basemaker\b|Up the Basemakers|\bArty\b|Sheephaven|Keith|Zoe C/);
  expect(await findMisfits(page)).toEqual([]);
});

test('the picture survives being repainted while it is on screen', async ({ page }) => {
  await startMatch(page);
  // Draw a frame straight after each piece arrives, which is what a slow phone does.
  await page.evaluate(() => {
    const { scene, game } = window.softball;
    const add = scene.addTexture.bind(scene);
    window.person.painted = 0;
    scene.addTexture = (...a: unknown[]) => {
      add(...a);
      if (String(a[0]).startsWith('park-')) window.person.painted++;
      game.step(performance.now(), 16);
    };
  });
  await page.setViewportSize({ width: 740, height: 360 });
  await expect.poll(() => page.evaluate(() => window.person.painted), { timeout: 30_000 }).toBe(3);
});

test('one thumb can aim while the other holds the button', async ({ page }) => {
  await open(page);
  await button(page, 'Practice').tap();
  await button(page, 'Bat').tap();
  await atThePark(page);
  const moved = await page.evaluate(() => {
    const { scene, game } = window.softball;
    game.loop.sleep();
    const send = (el: Element, type: string, pointerId: number, x: number) => el.dispatchEvent(new PointerEvent(type, { pointerId, bubbles: true, clientX: x, clientY: 200 }));
    const field = document.getElementById('field')!;
    send(field, 'pointerdown', 1, 100);
    send(document.querySelector('.main')!, 'pointerdown', 2, 700);
    const before = scene.aim.x;
    send(field, 'pointermove', 1, 115);
    return { bunting: scene.bunting, by: scene.aim.x - before };
  });
  expect(moved.bunting).toBe(true);
  expect(moved.by).toBeGreaterThan(0.2);
});


test('a season match can be played, left and carried on, and counts in the table', async ({ page }) => {
  await open(page);
  await button(page, 'Season').tap();
  await button(page, 'See the draw').tap();
  await button(page, 'Skip').tap();
  await button(page, 'Start the season').tap();
  await button(page, 'Simulate').tap();
  await button(page, 'Carry on').tap();
  // Someone may walk in after a win.
  if (await page.locator('.legend').count()) await button(page, 'Carry on').tap();
  await button(page, 'Next').tap();
  await expect(page.getByRole('heading', { name: 'Round 1' })).toBeVisible();
  await button(page, 'Play').tap();
  await settle(page);
  await button(page, 'To the toss').tap();
  await expect(page.getByText('Hyde Park')).toBeVisible();
  await button(page, 'Heads').tap();
  await page.locator('.toss .go').first().tap();
  await atThePark(page);
  await page.evaluate(() => window.person.playFor(60));
  await page.evaluate(() => window.person.playFor(60, () => window.softball.scene.phase === 'ready'));
  const before = await state(page);

  await open(page);
  await expect(button(page, 'Carry on')).toHaveCount(0);
  await button(page, 'Season').tap();
  await carriesOn(page, 'season.match', before);
  await page.evaluate(() => window.person.playFor(2400, window.person.finished));
  const score = await page.evaluate(() => window.person.score());
  await button(page, 'Head home').tap();
  if (await page.locator('.legend').count()) await button(page, 'Carry on').tap();
  await expect(page.locator('.results .league .us')).toContainText('Basemakers');
  const ours = (await store(page, 'season')).results.find((r: { stage: string; teams: string[] }) => r.stage === 'round1' && r.teams.includes('basemakers'));
  expect([...ours.score].sort()).toEqual([...score].sort());
  expect(await store(page, 'season.album')).toHaveLength(2);
  expect(await store(page, 'season.match')).toBeUndefined();
});

test('a season can be ended early: the album stays, nothing counts, and another can be started', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await open(page);
  await button(page, 'Season').tap();
  await button(page, 'See the draw').tap();
  await button(page, 'Skip').tap();
  await button(page, 'Start the season').tap();
  await button(page, 'Simulate').tap();
  await button(page, 'Carry on').tap();
  if (await page.locator('.legend').count()) await button(page, 'Carry on').tap();
  // There is a way home from the results too, and it picks up from there.
  await page.getByRole('button', { name: 'Home' }).tap();
  await button(page, 'Season').tap();
  await button(page, 'Next').tap();
  await expect(page.getByRole('button', { name: 'Home' })).toContainText('Saved');
  const was = await store(page, 'season');
  const legends = await store(page, 'legends');

  await button(page, 'End season').tap();
  await expect(page.locator('.quit')).toContainText('The album and match reports');
  expect(await findMisfits(page)).toEqual([]);
  await button(page, 'Keep playing').tap();
  expect(await store(page, 'season')).toEqual(was);
  await button(page, 'End season').tap();
  await button(page, 'End season').tap();
  await expect(button(page, 'Play a match')).toBeVisible();
  for (const key of ['season', 'season.match', 'season.medals', 'season.honours']) expect(await store(page, key), key).toBeUndefined();
  expect(await store(page, 'legends')).toEqual(legends);

  await open(page);
  await button(page, 'Season').tap();
  await expect(button(page, 'See the draw')).toBeVisible();
  // It was never finished, so this is still the first.
  expect((await store(page, 'season')).number).toBe(1);
  await button(page, 'Album').tap();
  await expect(page.locator('.album .choice')).toHaveCount(1);
  await page.locator('.album .choice').tap();
  await button(page, 'Match report').tap();
  await expect(page.locator('.paper')).toBeVisible();
});

test('outside the pub, going home is the same as leaving it', async ({ page }) => {
  await open(page);
  await button(page, 'Season').tap();
  await button(page, 'See the draw').tap();
  await button(page, 'Skip').tap();
  await button(page, 'Start the season').tap();
  await button(page, 'Play').tap();
  await settle(page);
  await button(page, 'To the toss').tap();
  await button(page, 'Heads').tap();
  await page.locator('.toss .go').first().tap();
  await atThePark(page);
  await page.evaluate(() => window.person.playFor(2400, window.person.finished));
  await button(page, 'To the pub').tap();
  if (await page.locator('.legend').count()) await button(page, 'Carry on').tap();
  await button(page, 'Go home').tap();
  await expect(page.locator('.results')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.arrive')).toHaveCount(0);
});

test('after a match: the photo, a tip, the quiz and chicken all count towards the next one', async ({ page }) => {
  // A whole match and an evening out
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 640, height: 360 });
  await open(page);
  await button(page, 'Season').tap();
  await button(page, 'See the draw').tap();
  await button(page, 'Skip').tap();
  await button(page, 'Start the season').tap();
  await button(page, 'Play').tap();
  await settle(page);
  await button(page, 'To the toss').tap();
  await button(page, 'Heads').tap();
  await page.locator('.toss .go').first().tap();
  await atThePark(page);
  await page.evaluate(() => window.person.playFor(2400, () => !!document.querySelector('.photo')));
  await expect(page.locator('.photo[data-ready]')).toBeVisible({ timeout: 20_000 });
  expect(await findMisfits(page)).toEqual([]);
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }));
  const picture = page.waitForEvent('download');
  await button(page, 'Share').tap();
  expect((await picture).suggestedFilename()).toBe('lcsl-27-28-team-photo.png');
  await button(page, 'How it went').tap();
  await button(page, 'To the pub').tap();
  // Winning the first match brings someone back. So can a double play, or five outs at first, win or lose.
  const won = (await store(page, 'season')).results[0];
  const ours = won.teams.indexOf('basemakers');
  const { earned, met } = await store(page, 'legends');
  if (won.score[ours] > won.score[1 - ours]) expect([...earned, ...met]).toContain('andy');
  await expect(page.locator('.legend')).toHaveCount(met.length ? 1 : 0);
  if (await page.locator('.legend').count()) {
    await expect(page.locator('.legend')).toContainText('is back');
    expect(await findMisfits(page)).toEqual([]);
    await button(page, 'Carry on').tap();
  }
  // Outside first, just this once.
  await expect(page.locator('.arrive')).toContainText('LCSL 27/28');
  await expect(page.locator('.arrive .title p')).toHaveText('Sheephaven Bay');
  await expect(page.locator('.arrive .backdrop')).toHaveAttribute('aria-label', 'The Sheephaven Bay');
  expect(await findMisfits(page)).toEqual([]);
  await button(page, 'Go in').tap();
  const before = (await store(page, 'season')).vibes;
  const cell = (name: string) => page.locator('.cell', { hasText: name });

  await cell('Pass on a tip').tap();
  await page.getByRole('radiogroup', { name: 'Who for' }).getByRole('radio').nth(1).tap();
  const who = await page.getByRole('radiogroup', { name: 'Who for' }).getByRole('radio').nth(1).innerText();
  await button(page, 'Pass it on').tap();
  await expect(cell('Pass on a tip')).toBeDisabled();

  await cell('Quiz').tap();
  // General knowledge or the rules, for the same Vibes. Every rules answer says why.
  await expect(page.locator('.asking')).toContainText('General knowledge, or the rules?');
  expect(await findMisfits(page)).toEqual([]);
  await button(page, 'The rules').tap();
  for (let i = 0; i < 3; i++) {
    await page.locator('.answers .choice').first().tap();
    await page.locator('.answers .go').tap();
  }
  await expect(cell('Quiz')).toBeDisabled();

  // Clucking whenever it is our turn wins.
  await cell('Chicken').tap();
  await button(page, 'Start').tap();
  await page.evaluate(() => {
    const timer = setInterval(() => {
      const seat = document.querySelector('.seat.on[data-seat="0"]');
      if (!document.querySelector('.chicken')) clearInterval(timer);
      else if (seat && !seat.lastElementChild!.textContent) document.querySelector<HTMLElement>('.chicken .go')!.click();
    }, 20);
  });
  await expect(button(page, 'Carry on')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.say')).toContainText('Winner!');
  await button(page, 'Carry on').tap();
  const season = await store(page, 'season');
  expect(season.evening).toMatchObject({ tip: true, chicken: 1 });
  expect(season.vibes).toBe(Math.min(100, before + season.evening.quiz * 2 + 6));

  await button(page, 'Head home').tap();
  await expect(page.locator('.results')).toBeVisible({ timeout: 30_000 });
  await page.locator('.results .go').tap();
  await button(page, 'Play').tap();
  if (await page.locator('.event').count()) for (const _ of [1, 2]) await page.locator('.event .go').tap();
  await expect(page.locator('.tip')).toContainText(who.trim());

  // The album has the photo, with the report behind it.
  await button(page, 'Back').tap();
  await button(page, 'Album').tap();
  await page.locator('.album button').first().tap();
  await expect(page.locator('.photo')).toBeVisible();
  await button(page, 'Match report').tap();
  await button(page, 'Done').tap();
  await expect(page.locator('.photo')).toBeVisible();
});
test('the way in to the secret code cannot be seen, and is easy to tap', async ({ page }) => {
  // Nothing in the picture moves, so any change would come from the way in
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, height] of [[568, 320], [640, 360], [844, 390], [915, 412], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await open(page);
    const spots = page.locator('[data-base]');
    await expect(spots).toHaveCount(4);
    // Big enough for a thumb, and nothing over any part of them
    const tight = await spots.evaluateAll((all) => all.flatMap((el) => {
      const r = el.getBoundingClientRect();
      const blocked = [0.05, 0.5, 0.95].flatMap((x) => [0.05, 0.5, 0.95].map((y) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y))).filter((e) => e !== el);
      return Math.min(r.width, r.height) < 44 || blocked.length ? [`${(el as HTMLElement).dataset.base} ${Math.round(r.width)}x${Math.round(r.height)}, ${blocked.map((e) => e?.className)}`] : [];
    }));
    expect(tight, `${width}x${height}`).toEqual([]);
    // Taking them away changes nothing in the picture.
    let before = await page.screenshot({ animations: 'disabled' });
    // Once it has stopped changing by itself
    await expect.poll(async () => {
      const last = before;
      before = await page.screenshot({ animations: 'disabled' });
      return before.equals(last);
    }).toBe(true);
    await spots.evaluateAll((all) => all.forEach((el) => ((el as HTMLElement).style.display = 'none')));
    expect((await page.screenshot({ animations: 'disabled' })).equals(before), `${width}x${height}`).toBe(true);
  }
});

test('the secret code brings someone back, who can play as a guest and take back a play', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await open(page);
  expect(await findMisfits(page)).toEqual([]);
  const tap = (base: string) => page.locator(`[data-base="${base}"]`).tap();
  const round = ['1B', '2B', '3B', 'home'];
  // A wrong one does nothing at all, and a right one catches the light for a moment.
  await tap('2B');
  await expect(page.locator('[data-base] i')).toHaveCount(0);
  await tap('1B');
  await expect(page.locator('[data-base="1B"] i')).toHaveCount(2);
  await expect(page.locator('[data-base] i')).toHaveCount(0);
  for (const b of [...round, '3B', ...round]) await tap(b);
  await expect(page.locator('.legend')).toHaveCount(0);
  for (const b of round) await tap(b);
  await expect(page.locator('.legend.grand')).toContainText('MVP of the whole league, 2023');
  await button(page, 'Carry on').tap();
  expect((await store(page, 'legends')).met).toEqual(['rachel']);

  await button(page, 'Play a match').tap();
  await page.locator('.spot').tap();
  expect(await findMisfits(page)).toEqual([]);
  await page.locator('.person').first().tap();
  await expect(page.locator('.person').first()).toContainText('Rachel');
  await button(page, 'To the toss').tap();
  // Nobody loses their place in the team for good.
  expect(await store(page, 'lineup')).toBeUndefined();
  await button(page, 'Heads').tap();
  const bat = button(page, 'Bat');
  if (await bat.count()) await bat.tap();
  else await button(page, 'Play ball').tap();
  await atThePark(page);
  const rewind = button(page, 'Rewind');
  await expect(rewind).toBeHidden();
  const played = () => state(page).then((s) => s.log.length);
  await page.evaluate(() => window.person.playFor(200, () => window.softball.match().state.log.length === 3 && window.softball.scene.timers.length > 0));
  const { log } = await state(page);
  await expect(rewind).toBeVisible();
  expect(await findMisfits(page)).toEqual([]);
  await rewind.tap();
  // The third play is gone. If the other side are batting it may already have been played again.
  const after = await state(page);
  expect(after.log.slice(0, 2)).toEqual(log.slice(0, 2));
  expect(after.asides).toContainEqual({ who: 'rachel', at: 2 });
  expect(after.log.length).toBeLessThanOrEqual(3);
  await expect(rewind).toBeHidden();
  await page.evaluate(() => window.person.playFor(200, () => window.softball.match().state.log.length === 5));
  expect(await played()).toBeGreaterThanOrEqual(4);
  await expect(rewind).toBeHidden();
  await page.evaluate(() => window.person.playFor(2400, window.person.finished));
});
test('clucking out of turn puts you out of chicken', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { app, parts } = window.softball;
    app.open(parts.afterScreens.chickenScreen({ names: ['', 'A', 'B', 'C', 'D', 'E'], onDone: () => {}, onBack: () => {} }));
  });
  await button(page, 'Start').tap();
  await button(page, 'Cluck!').tap();
  await expect(page.locator('.say')).toContainText('Good clucking');
  await expect(page.locator('.seat[data-seat="0"]')).toContainText('Out');
});

test('a career starts on the bench, is saved, grows, and can be started again', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 640, height: 360 });
  await open(page);
  await button(page, 'Career').tap();
  await page.locator('input').fill('Keith');
  await button(page, 'Join the team').tap();
  await expect(page.locator('.problem')).toContainText('already have one');
  await page.locator('input').fill('Robin');
  await button(page, 'Join the team').tap();
  await button(page, 'See the draw').tap();
  await button(page, 'Skip').tap();
  await button(page, 'Start the season').tap();
  await button(page, 'Play').tap();
  // Something may happen on the way.
  if (!(await button(page, 'Line-up').isVisible())) {
    await page.locator('.screen .choice, .screen .go').first().tap();
    await page.locator('.screen .go').first().tap();
  }
  await button(page, 'Line-up').tap();
  await expect(page.locator('.sheet')).toContainText('Robin starts on the bench');
  expect(await findMisfits(page)).toEqual([]);
  await button(page, 'To the toss').tap();
  await button(page, 'Heads').tap();
  await page.locator('.toss .go').first().tap();
  await atThePark(page);
  const { id } = (await store(page, 'career')).player;
  // Straight to coming on, with the first two innings behind them
  expect((await state(page)).inning).toBe(3);
  expect((await state(page)).teams[(await state(page)).user].batting).toContain(id);
  // Every at bat the person is asked to play is their own.
  await page.evaluate(() => {
    const w = window as any;
    w.asked = [];
    const scene = w.softball.scene;
    const usual = scene.playAtBat.bind(scene);
    scene.playAtBat = (view: any) => (view.role === 'bat' && w.asked.push(view.batter.id), usual(view));
  });
  await page.evaluate(() => window.person.playFor(3000, window.person.finished));
  // Now and then the order ends just before they get a turn.
  expect((await page.evaluate(() => (window as any).asked as string[])).filter((x) => x !== id)).toEqual([]);
  await button(page, 'Head home').tap();
  // The captain has a couple of plays to go over: one looked up and answered, the next skipped.
  await expect(page.locator('.call-it')).toContainText('The captain asks: 1 of 2');
  expect(await findMisfits(page)).toEqual([]);
  await page.locator('.call-it .col > .choice').first().tap();
  await page.getByRole('button', { name: /^Rule \d/ }).tap();
  await expect(page.locator('.rule.here')).toBeVisible();
  await button(page, 'Done').tap();
  expect((await store(page, 'career')).calls.seen).toHaveLength(1);
  await button(page, 'Next').tap();
  await expect(page.locator('.call-it')).toContainText('2 of 2');
  await button(page, 'Skip').tap();
  await expect(page.locator('.you')).toContainText('Matches: 1');
  expect(await findMisfits(page)).toEqual([]);
  expect((await store(page, 'career')).standing).toBeGreaterThan(0);
  // A season of its own, so running the team is still at the start.
  expect(await page.evaluate(() => localStorage.getItem('softball.season'))).toBeNull();
  await open(page);
  await button(page, 'Career').tap();
  await button(page, 'Next').tap();
  await button(page, 'Robin').tap();
  await expect(page.locator('.you')).toContainText('Matches: 1');
  expect(await findMisfits(page)).toEqual([]);
  // Ending the season keeps the person.
  await button(page, 'End season').tap();
  await expect(page.locator('.quit')).toContainText('Robin, skills and all');
  await button(page, 'End season').tap();
  await button(page, 'Career').tap();
  await expect(button(page, 'See the draw')).toBeVisible();
  await button(page, 'Robin').tap();
  await expect(page.locator('.you')).toContainText('Matches: 1');
  await button(page, 'Start again').tap();
  await button(page, 'Start again').tap();
  await page.locator('input').fill('Sam');
  await button(page, 'Join the team').tap();
  await expect(button(page, 'See the draw')).toBeVisible();
  expect((await store(page, 'career')).played).toBe(0);
});

test('the old faces can be played before the season starts, and it counts for nothing', async ({ page }) => {
  test.slow();
  await open(page);
  await button(page, 'Season').tap();
  await button(page, 'See the draw').tap();
  await button(page, 'Skip').tap();
  await button(page, 'Start the season').tap();
  await expect(button(page, 'Old faces match')).toHaveCount(0);
  const version = await page.evaluate(() => JSON.parse(localStorage.getItem('softball.season')!).version);
  await page.evaluate((v) => localStorage.setItem('softball.legends', JSON.stringify({ version: v, data: { team: 'basemakers', earned: [], met: ['andy', 'harry', 'helen', 'jules', 'kate', 'rachel'] } })), version);
  await open(page);
  await button(page, 'Season').tap();
  await button(page, 'Old faces match').tap();
  await button(page, 'To the toss').tap();
  await button(page, 'Heads').tap();
  await page.locator('.toss .go').first().tap();
  await atThePark(page);
  const match = await state(page);
  expect([match.venue, match.teams.map((t: { name: string }) => t.name).sort()]).toEqual(['regents-park', ['Basemakers', 'Old Faces']]);
  // Left part way, then carried on
  await open(page);
  await button(page, 'Season').tap();
  await button(page, 'Carry on v old faces').tap();
  await atThePark(page);
  await page.evaluate(() => window.person.playFor(3000, window.person.finished));
  await button(page, 'Carry on').tap();
  await expect(button(page, 'Play the old faces again')).toBeVisible();
  expect(await findMisfits(page)).toEqual([]);
  expect((await store(page, 'season')).results).toHaveLength(0);
  // The friendly is still there to be played.
  await expect(button(page, 'Simulate')).toBeVisible();
});

test('the cup is lifted, then everyone gets behind the banner', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { parts: P, app } = window.softball as any;
    const m = P.Match.create(P.team.ourSquad('basemakers'), P.team.opposition('the-crabs'), 1, { user: 0, stage: 'cupFinal', venue: 'finsbury-park' });
    m.simulate();
    const ceremony = { won: true, banner: 'Cup winners' };
    app.open(P.medalScreens.cupScreen(m.snapshot(), ceremony, { onDone: () => app.open(P.afterScreens.photoScreen(m.snapshot(), [{ label: 'Head home', run() {} }], ceremony)), onSkip() {} }));
  });
  await button(page, 'Lift it!').tap();
  // It waits for the pictures, so it never goes up in an empty park. A slow machine takes a while over two of them.
  await expect(page.locator('.cup.up')).toBeVisible({ timeout: 25_000 });
  expect(await page.locator('.lift[data-ready]').count()).toBe(2);
  await button(page, 'Banner photo').tap();
  await expect(page.locator('.photo[data-ready]')).toHaveAttribute('aria-label', /behind a banner that says Cup winners/);
});

for (const [width, height] of [[640, 360], [667, 331]]) {
  test(`a whole season can be simulated at ${width} x ${height}`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height });
    await open(page);
    await button(page, 'Season').tap();
    const found: string[] = [];
    const formats = new Set<string>();
    for (let i = 0; i < 80 && !(await button(page, 'New season').isVisible()); i++) {
      await expect(page.locator('.around')).toHaveCount(0, { timeout: 30_000 });
      found.push(...(await findMisfits(page)));
      if (i % 9 === 0 && (await button(page, 'Home').isVisible())) for (const board of ['Tables', 'Knockouts', 'Album']) {
        // There is no album until there is a match to put in it.
        if (!(await button(page, board).isVisible())) continue;
        await button(page, board).tap();
        found.push(...(await findMisfits(page)));
        await button(page, 'Back').tap();
      }
      const report = button(page, 'Match report');
      if (await report.isVisible()) {
        await report.tap();
        await expect(page.locator('.paper')).toBeVisible();
        formats.add(await page.locator('.report .top p').innerText());
        found.push(...(await findMisfits(page)));
        // Nothing should need scrolling sideways, even though the paper scrolls down.
        expect(await page.locator('.paper').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2);
        await button(page, 'Done').tap();
      }
      const simulate = button(page, 'Simulate');
      if (await simulate.isVisible()) await simulate.tap();
      else await page.locator('.screen .go').tap();
    }
    found.push(...(await findMisfits(page)));
    expect([...new Set(found)]).toEqual([]);
    expect((await store(page, 'season')).results).toHaveLength(173);
    // A new kind of report opens with each of the first four matches.
    expect(formats.size).toBeGreaterThanOrEqual(4);

    // The final boss only turns up for Cup winners.
    const won = (await store(page, 'season.honours')).some((x: { competition: string; won: boolean }) => x.competition === 'cup' && x.won);
    await expect(button(page, 'Accept')).toHaveCount(won ? 1 : 0);
    await page.evaluate(() => localStorage.setItem('softball.season.honours', JSON.stringify({ version: 3, data: [{ number: 1, competition: 'cup', stage: 'final', won: true }] })));
    await open(page);
    await button(page, 'Season').tap();
    expect(await findMisfits(page)).toEqual([]);
    await button(page, 'Accept').tap();
    await button(page, 'To the toss').tap();
    await button(page, 'Heads').tap();
    await page.locator('.toss .go').first().tap();
    await atThePark(page);
    const rival = await state(page);
    expect([rival.venue, rival.stage, rival.teams.map((t: { id: string }) => t.id).sort()]).toEqual(['finsbury-park', 'cupFinal', ['basemakers', 'mind-mavericks']]);
    await page.evaluate(() => window.person.playFor(3000, window.person.finished));
    await button(page, 'Carry on').tap();
    await expect(button(page, 'Play them again')).toBeVisible();
    expect(await findMisfits(page)).toEqual([]);
    expect((await store(page, 'season')).results).toHaveLength(173);

    await button(page, 'New season').tap();
    await expect(page.locator('.hub')).toContainText('Season 2');
  });
}

test('the score table fits long names, big innings and extra innings', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await startMatch(page);
  const saved = await state(page);
  const side = saved.user === 0 ? 1 : 0;
  saved.teams[side].name = 'Rowntree\'s Fruit Pistols';
  Object.assign(saved, { inning: 9, half: 1, phase: 'break', stage: 'knockout', line: [Array(9).fill(12), Array(9).fill(12)] });
  await page.evaluate((data) => { const v = JSON.parse(localStorage.getItem('softball.match')!).version; localStorage.setItem('softball.match', JSON.stringify({ version: v, data })); }, saved);
  await page.goto('/?debug');
  await button(page, 'Carry on').tap();
  await expect(page.locator('.score')).toContainText('108');
  expect(await findMisfits(page)).toEqual([]);
});

test('a report can be read, told another way, played through and saved as a picture', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 740, height: 360 });
  await startMatch(page);
  await page.evaluate(() => localStorage.setItem('softball.reports.open', JSON.stringify({ version: 3, data: ['dispatch', 'innings', 'review', 'epic-email', 'magazine', 'adventure', 'comic', 'song'] })));
  await page.evaluate(() => window.person.playFor(2400, window.person.finished));
  await button(page, 'Match report').tap();
  const first = await page.locator('.paper').innerText();
  // Pictures from the match arrive while it is being read, with the runs in each innings under the first.
  await expect(page.locator('.paper .moment[data-ready]')).toHaveCount(await page.locator('.paper .moment').count(), { timeout: 30_000 });
  expect(await page.locator('.paper .moment').count()).toBeGreaterThanOrEqual(2);
  await expect(page.locator('.paper .innings-line tbody tr')).toHaveCount(2);
  expect(await page.locator('.paper .moment').first().evaluate((c: HTMLCanvasElement) => new Set(c.getContext('2d')!.getImageData(0, 0, c.width, 200).data).size)).toBeGreaterThan(40);
  for (const [name, ends] of [['Comic strip', 'comic'], ['Gossip magazine', 'magazine'], ["Captain's dispatch", 'dispatch']]) {
    await button(page, 'Style').tap();
    expect(await findMisfits(page)).toEqual([]);
    await button(page, name).tap();
    const saving = page.waitForEvent('download');
    await page.evaluate(() => { (navigator as any).canShare = undefined; });
    await button(page, 'Share').tap();
    const file = await (await saving).path();
    const { readFileSync } = await import('node:fs');
    const png = readFileSync(file);
    expect(png.subarray(1, 4).toString(), ends).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(1080);
    expect(png.readUInt32BE(20)).toBeGreaterThan(700);
  }
  await button(page, 'Style').tap();
  await button(page, 'Choose your own adventure').tap();
  await page.locator('.option').first().tap();
  await expect(page.locator('.option')).toHaveCount(3);
  // The last choice is the one that did not happen, and says so.
  await page.locator('.option').last().tap();
  await expect(page.getByText('This did not happen')).toBeVisible();
  await page.locator('.option').first().tap();
  await expect(page.getByText('What really happened')).toBeVisible();

  await button(page, 'Done').tap();
  await button(page, 'Match report').tap();
  await expect(page.locator('.paper .pages')).toBeVisible();
  expect(first.length).toBeGreaterThan(200);
});

test('the rules can be read and searched in the middle of a match, and from Settings', async ({ page }) => {
  await startMatch(page);
  await button(page, 'Pause').tap();
  await button(page, 'Rules').tap();
  await expect(page.getByRole('heading', { name: 'Rules', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Batting' }).tap();
  await expect(page.locator('.rule').first()).toContainText('3.4.1');
  await page.getByRole('searchbox').fill('slide');
  await expect(page.locator('.rule[data-rule^="3.6.15"]').last()).toContainText('out at once');
  await button(page, 'Done').tap();
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await button(page, 'Settings').tap();
  await button(page, 'Rules').tap();
  await button(page, 'Done').tap();
  await button(page, 'Done').tap();
  await button(page, 'Carry on').tap();
  await expect(page.locator('.screen')).toHaveCount(0);
});

test('getting every section of the rule book right wins a medal and a costume', async ({ page }) => {
  await open(page);
  await button(page, 'Settings').tap();
  await button(page, 'Rules').tap();
  /** Answers three questions, all of them right or none of them. */
  const answer = async (right: boolean) => {
    for (let i = 0; i < 3; i++) {
      const ask = await page.locator('.asking .card p').first().innerText();
      const answers = await page.evaluate((ask) => window.softball.parts.ruleQuestions.RULE_QUESTIONS.find((q: any) => q.ask === ask).answers, ask);
      await button(page, answers[right ? 0 : 1]).tap();
      await expect(page.locator('.asking .card')).toContainText(/Rule \d/);
      await page.locator('.answers .go').tap();
    }
  };
  await button(page, 'Test me: 3 questions').tap();
  await answer(false);
  await expect(page.locator('.testing')).toContainText('0 out of 3');
  await expect(page.locator('.tick')).toHaveCount(0);
  const names = await page.getByRole('tab').allInnerTexts();
  for (const [i, name] of names.entries()) {
    await page.getByRole('tab', { name }).tap();
    await button(page, 'Test me: 3 questions').tap();
    await answer(true);
    if (i < names.length - 1) await expect(page.locator('.testing')).toContainText('ticked off');
  }
  await expect(page.getByRole('heading', { name: 'Rule Book medal' })).toBeVisible();
  await button(page, 'Carry on').tap();
  await expect(page.locator('.tick')).toHaveCount(names.length);
  expect(await findMisfits(page)).toEqual([]);
});

test('the umpire can be appealed to, once a match, and never early on or when switched off', async ({ page }) => {
  await startMatch(page);
  /** Back to the start of an at bat of ours, with a call waiting. */
  const call = async (mistake: boolean) => {
    await page.evaluate((mistake) => {
      const { softball } = window;
      const flow = softball.flow();
      softball.app.close();
      softball.scene.stop();
      const s = flow.match.state;
      s.phase = 'atBat';
      Object.assign(s, { inning: 2, half: s.user, outs: 1, count: { balls: 0, strikes: 0 }, umpire: { from: 0, mistake, seed: 3 } });
      for (const side of [0, 1]) while (s.line[side].length < 2) s.line[side].push(0);
      flow.next();
    }, mistake);
  };
  const vibes = async () => (await state(page)).vibes;
  // Whoever bats first, both ways to play have been explained.
  const seen = (what: Record<string, unknown>) => page.evaluate((what) => {
    const { version } = JSON.parse(localStorage.getItem('softball.match')!);
    for (const [key, data] of Object.entries(what)) localStorage.setItem(`softball.seen.${key}`, JSON.stringify({ version, data }));
  }, what);
  await seen({ batting: true, fielding: true, aiming: true });
  await call(true);
  await expect(page.locator('.appeal')).toHaveCount(0);

  await seen({ matches: 3 });
  await call(true);
  await expect(page.locator('.appeal')).toContainText("The umpire's call");
  expect(await findMisfits(page)).toEqual([]);
  const before = await vibes();
  await button(page, 'Appeal').tap();
  const text = await page.evaluate(() => {
    const { match } = window.softball.flow();
    return match.umpireCall.reasons[0];
  });
  await button(page, text).tap();
  await expect(page.locator('.appeal')).toContainText('Call changed!');
  expect(await vibes()).toBe(before + 6);
  await page.getByRole('button', { name: /^Rule/ }).tap();
  await expect(page.locator('.rule.here')).toBeVisible();
  await button(page, 'Done').tap();
  await button(page, 'Carry on').tap();
  await expect(page.locator('.screen')).toHaveCount(0);
  expect((await state(page)).count).toEqual({ balls: 1, strikes: 0 });
  expect((await state(page)).umpire).toBeNull();

  // Missed: play carries on, and a link says which rule it was.
  await call(true);
  await button(page, 'Play on').tap();
  await expect(page.locator('.why')).toContainText('That call was wrong');
  expect((await state(page)).count).toEqual({ balls: 0, strikes: 1 });

  await page.evaluate(() => window.softball.app.settings(() => window.softball.app.close()));
  await page.getByRole('switch', { name: "Umpire's calls" }).tap();
  await button(page, 'Done').tap();
  await call(true);
  await expect(page.locator('.appeal')).toHaveCount(0);
});

test('the rule behind a play can be looked up without losing the match', async ({ page }) => {
  await startMatch(page);
  const clock = () => page.evaluate(() => window.softball.scene.clock);
  const offer = () => page.evaluate(() => window.softball.app.hud.showRule('Run out at the base', () => window.softball.app.lookUp('3.7.1')));
  await offer();
  await page.locator('.why').tap();
  await expect(page.locator('.rule.here')).toContainText('3.7.1');
  const stopped = await clock();
  await page.waitForTimeout(300);
  expect(await clock()).toBe(stopped);
  await button(page, 'Done').tap();
  await expect.poll(clock).not.toBe(stopped);
  // Left alone, it goes away and nothing has waited for it.
  await offer();
  await expect(page.locator('.why')).toHaveCount(0, { timeout: 8000 });
});

test('settings are remembered, and can be reached from a match', async ({ page }) => {
  await startMatch(page);
  await page.evaluate(() => window.person.playFor(5));
  await page.evaluate(() => window.person.playFor(60, () => window.softball.scene.phase === 'ready'));
  await page.getByRole('button', { name: 'Pause' }).tap();
  await button(page, 'Settings').tap();
  const music = page.getByRole('switch', { name: 'Music' });
  await expect(music).toHaveAttribute('aria-checked', 'true');
  await music.tap();
  await page.getByRole('switch', { name: 'Less movement' }).tap();
  await button(page, 'Done').tap();
  await button(page, 'Carry on').tap();
  await open(page);
  await button(page, 'Settings').tap();
  await expect(music).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('switch', { name: 'Sounds' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('switch', { name: 'Less movement' })).toHaveAttribute('aria-checked', 'true');
});

test('every sound and tune can be heard, and none is too loud', async ({ page }) => {
  await open(page);
  const { readFileSync } = await import('node:fs');
  const data = JSON.parse(readFileSync('data/sound.json', 'utf8'));
  const loudness = await page.evaluate(async ({ effects, tunes, volume }) => {
    const { playEffect, playStep } = window.softball.audio;
    const out: Record<string, number[]> = {};
    const render = async (name: string, seconds: number, gain: number, add: (ctx: OfflineAudioContext, to: AudioNode) => void) => {
      const ctx = new OfflineAudioContext(1, seconds * 22050, 22050);
      const to = ctx.createGain();
      to.gain.value = gain;
      to.connect(ctx.destination);
      add(ctx, to);
      const wave = (await ctx.startRendering()).getChannelData(0);
      let peak = 0, total = 0;
      for (const v of wave) { peak = Math.max(peak, Math.abs(v)); total += v * v; }
      out[name] = [peak, Math.sqrt(total / wave.length)];
    };
    for (const name of Object.keys(effects)) await render(name, 2.5, volume.effects, (c, to) => playEffect(c, to, name, 0));
    for (const name of Object.keys(tunes)) await render(`tune ${name}`, 12, volume.music, (c, to) => {
      const step = 60 / tunes[name].stepsPerMinute;
      for (let i = 0; i * step < 12; i++) playStep(c, to, name, i, i * step);
    });
    // Each karaoke song, sung well and with the crowd helping all the way, which is as loud as it gets
    const { SONGS, sheetOf, Turn, BAR } = window.softball.parts.karaoke;
    for (const { id } of SONGS) await render(`song ${id}`, 44, volume.music, (ctx, to) => {
      const sheet = sheetOf(id);
      const turn = new Turn(sheet);
      turn.missed = 9;
      const play = Object.assign(new window.softball.parts.Singalong(sheet, turn), { mic: { ctx, to }, bus: to });
      for (let i = 0; i < sheet.bars.length * BAR; i++) play.play(i, i * sheet.step);
    });
    return out;
  }, data);
  for (const [name, [peak, average]] of Object.entries(loudness)) {
    expect(peak, name).toBeGreaterThan(0.02);
    expect(peak, name).toBeLessThan(0.95);
    expect(average, name).toBeGreaterThan(0.0008);
  }
  console.log(Object.entries(loudness).map(([n, v]) => `${n} ${v.map((x) => x.toFixed(3)).join('/')}`).join(', '));
});

test('no announcement in the field runs under a button', async ({ page }) => {
  await open(page);
  for (const [width, height] of [[844, 390], [640, 360], [932, 430]]) {
    await page.setViewportSize({ width, height });
    const hidden = await page.evaluate(() => {
      const { app, parts: P } = window.softball;
      const match = P.Match.create(P.team.ourSquad('basemakers'), P.team.opposition(P.matchTuning.opponents[0]), 5, { user: 1 });
      app.close();
      app.hud.showMatch(match);
      app.hud.showFielding('key');
      const button = document.querySelector('.field-every')!.getBoundingClientRect();
      const bad = Object.values(P.text.keyMoment as Record<string, string[]>).filter(([big, small]) => {
        app.say(big, small);
        const words = document.createRange();
        words.selectNodeContents(document.querySelector('.call')!);
        const r = words.getBoundingClientRect();
        return r.right > button.left && r.top < button.bottom;
      });
      app.say('');
      app.hud.hide();
      return bad;
    });
    expect(hidden, `${width}x${height}`).toEqual([]);
  }
});

test('opens and plays with no signal, once it has been opened before', async ({ page, context }) => {
  await open(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await startMatch(page);
  await page.evaluate(() => window.person.playFor(30));
  expect(await page.evaluate(() => document.fonts.check("8px 'Press Start 2P'"))).toBe(true);
});

test('well ahead, the captain can end the innings between batters', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await open(page);
  await button(page, 'Play a match').tap();
  await button(page, 'To the toss').tap();
  await button(page, 'Heads').tap();
  await page.locator('.toss .go').first().tap();
  await atThePark(page);
  const early = page.locator('.end-innings');
  const state = () => page.evaluate(() => { const s = window.softball.match().state; return { half: s.half, ended: s.endedEarly.length, next: s.next[s.user!] }; });
  // Get to our innings, then give ourselves a big lead.
  await page.evaluate(() => { const m = window.softball.match(); window.person.playFor(600, () => m.userIsBatting && m.state.phase === 'atBat' && !document.querySelector('.screen')); });
  await expect(early).toBeHidden();
  await page.evaluate(() => { const m = window.softball.match(); m.state.line[m.state.user!][0] += 30; const n = m.state.log.length; window.person.playFor(200, () => m.state.log.length > n); window.person.playFor(4, () => window.softball.scene.phase === 'flight'); });
  await expect(early).toHaveText('End innings');
  expect(await findMisfits(page)).toEqual([]);
  // In the middle of a pitch it waits for the batter to finish.
  await early.evaluate((el: HTMLElement) => el.click());
  await expect(early).toHaveText('After this batter');
  await expect(page.locator('.ask')).toHaveCount(0);
  await page.evaluate(() => window.person.playFor(200, () => !!document.querySelector('.screen')));
  await expect(page.locator('.ask')).toBeVisible();
  expect(await findMisfits(page)).toEqual([]);
  const before = await state();
  await button(page, 'Bat on').tap();
  expect(await state()).toEqual(before);
  await expect(early).toHaveText('End innings');
  // Before the first pitch it asks straight away.
  await early.evaluate((el: HTMLElement) => el.click());
  await button(page, 'End it here').tap();
  await expect(page.locator('.break')).toBeVisible();
  await expect(early).toBeHidden();
  expect(await state()).toEqual({ ...before, ended: 1 });
  await page.evaluate(() => window.person.playFor(3000, window.person.finished));
  await expect(page.locator('.summary')).toBeVisible();
});

test('the chosen park is behind the coin toss, and changes with the choice', async ({ page }) => {
  await open(page);
  await button(page, 'Play a match').tap();
  // The park is being painted while the line-up is open
  await page.waitForFunction(() => (window as any).softball.scene.textures.exists('park-field'));
  await button(page, 'To the toss').tap();
  await expect(page.locator('.toss')).toHaveClass(/scenic/, { timeout: 250 });
  const look = () => page.evaluate(() => (window as any).softball.scene.textures.get('park-field').getSourceImage().toDataURL() as string);
  const seen = new Set([await look()]);
  for (const park of [/Regent/, /Finsbury/]) {
    await page.getByRole('radio', { name: park }).tap();
    await expect.poll(async () => seen.has(await look()), { timeout: 15000 }).toBe(false);
    seen.add(await look());
  }
  expect(seen.size).toBe(3);
});

test('someone being designed can be turned all the way round', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await button(page, 'Settings').tap();
  await button(page, 'How we look').tap();
  const table = page.locator('.turntable');
  // With less movement they stand still until asked.
  await expect(table).toHaveAttribute('data-angle', '0');
  await page.waitForTimeout(1200);
  await expect(table).toHaveAttribute('data-angle', '0');
  await button(page, 'Turn right').tap();
  await expect(table).toHaveAttribute('data-angle', /^[45]$/);
  // They change while facing that way.
  await page.getByRole('radio', { name: 'Ginger' }).tap();
  await expect(table).toHaveAttribute('data-angle', /^[45]$/);
  for (let i = 0; i < 3; i++) await button(page, 'Turn right').tap();
  await expect(table).toHaveAttribute('data-angle', '18');
  const box = (await table.boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 5 + (box.width * 2) / 3, box.y + 60, { steps: 6 });
  await page.mouse.up();
  await expect(table).toHaveAttribute('data-angle', '0');
});

test('how someone looks can be set, is remembered, and can be copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 640, height: 360 });
  await open(page);
  await button(page, 'Settings').tap();
  await button(page, 'How we look').tap();
  await expect(button(page, 'Copy looks')).toBeDisabled();
  await page.getByRole('radio', { name: 'Ginger' }).tap();
  await page.getByRole('radio', { name: 'Curly' }).tap();
  await button(page, 'Glasses').tap();
  expect(await findMisfits(page)).toEqual([]);
  await page.getByRole('radio', { name: 'Kit and height' }).tap();
  await page.getByRole('radio', { name: 'Tallest' }).tap();
  await button(page, 'Cap').tap();
  // Whichever way round it was, a cap has colours and no cap has none
  if (!(await page.getByRole('radio', { name: 'Gold' }).isVisible())) await button(page, 'Cap').tap();
  await page.getByRole('radio', { name: 'Gold' }).tap();
  expect(await findMisfits(page)).toEqual([]);
  await page.getByRole('radio', { name: 'Face and hair' }).tap();
  await button(page, 'Next player').tap();
  await expect(page.getByRole('radio', { name: 'Ginger' })).toHaveAttribute('aria-checked', 'false');
  await button(page, 'Copy looks').tap();
  await expect(page.locator('.looks .problem')).toHaveText(/Copied/);
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(Object.values(JSON.parse(`{${copied}}`))).toEqual([expect.objectContaining({ hair: 'ginger', style: 'curly', height: 1.1, cap: 'gold', accessories: expect.arrayContaining(['glasses', 'cap']) })]);
  await open(page);
  await button(page, 'Settings').tap();
  await button(page, 'How we look').tap();
  await expect(page.getByRole('radio', { name: 'Ginger' })).toHaveAttribute('aria-checked', 'true');
  await button(page, 'Reset').tap();
  await expect(page.getByRole('radio', { name: 'Ginger' })).toHaveAttribute('aria-checked', 'false');
});

test('Will has jorts where others have trousers, and they stay on', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 640, height: 360 });
  // A look from before there were any, and one that has been meddled with
  await page.addInitScript(() => localStorage.getItem('softball.looks') ?? localStorage.setItem('softball.looks', JSON.stringify({ version: 14, data: {
    will: { skin: 'tan', hair: 'grey', style: 'curly', accessories: ['trousers', 'glasses'] },
    keith: { skin: 'tan', hair: 'grey', style: 'short', accessories: ['jorts'], always: ['jorts'] },
  } })));
  await open(page);
  await button(page, 'Settings').tap();
  await button(page, 'How we look').tap();
  await page.getByRole('radio', { name: 'Kit and height' }).tap();
  const jorts = page.locator('.stays');
  const players = await page.evaluate(() => Object.values(window.softball.parts.team.ourSquad('basemakers').players).map((p: any) => p.name));
  for (const _ of players) {
    const name = await page.locator('.whose h2').innerText();
    await expect(jorts, name).toHaveCount(name === 'Will' ? 1 : 0);
    await expect(button(page, 'Trousers'), name).toHaveCount(name === 'Will' ? 0 : 1);
    if (name !== 'Will') expect(await page.locator('.looks').innerText()).not.toMatch(/jorts/i);
    await button(page, 'Next player').tap();
  }
  while ((await page.locator('.whose h2').innerText()) !== 'Will') await button(page, 'Next player').tap();
  await expect(jorts).toHaveText(/Jorts\s*Locked/);
  await expect(jorts.locator('.padlock')).toBeVisible();
  expect(await findMisfits(page)).toEqual([]);
  await jorts.tap();
  await expect(page.locator('.looks .problem')).toHaveText('Always jorts.');
  expect(await findMisfits(page)).toEqual([]);
  await page.getByRole('radio', { name: 'Tallest' }).tap();
  await expect(jorts).toHaveCount(1);
  await button(page, 'Copy looks').tap();
  const copied = JSON.parse(`{${(await page.evaluate(() => navigator.clipboard.readText())).replace(/\n/g, ',')}}`);
  // Everything else he chose is still there, and what is sent on is put right.
  expect(copied.will).toMatchObject({ skin: 'tan', hair: 'grey', style: 'curly', height: 1.1, always: ['jorts'] });
  expect(copied.will.accessories).toEqual(['glasses']);
  expect(JSON.stringify(copied.keith)).not.toContain('jorts');
  await button(page, 'Reset').tap();
  await expect(jorts).toHaveCount(1);
  await expect(button(page, 'Reset')).toBeDisabled();
});

test('every batter can be fielded by hand, and it can be changed at any time', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await open(page);
  // They bat first, so there is no break to choose at.
  await page.evaluate(() => {
    const { parts: P, play } = window.softball;
    play(P.Match.create(P.team.opposition(P.matchTuning.opponents[0]), P.team.ourSquad('basemakers'), 77, { user: 1, events: false }));
  });
  await atThePark(page);
  const some = page.locator('.field-every');
  await expect(some).toHaveText('Field every batter');
  await some.evaluate((el: HTMLElement) => el.click());
  await expect(some).toHaveText('Key moments only');
  /** Plays up to the next break. Says how many of their batters there were, and how many we pitched to. */
  const innings = () => page.evaluate(() => {
    const { match, scene } = window.softball;
    const m = match();
    const from = m.state.log.length;
    const pitchedTo = new Set<number>();
    let commentary = false;
    window.person.playFor(1500, () => {
      if (scene.phase === 'flight' && scene.view.role === 'pitch') pitchedTo.add(m.state.log.length);
      commentary ||= !!document.querySelector('.ticker:not([hidden]) li');
      return m.state.log.length > from && !!document.querySelector('.break');
    });
    return { batters: m.state.log.length - from, pitchedTo: pitchedTo.size, commentary };
  });
  const first = await innings();
  expect(first.batters).toBeGreaterThan(2);
  // Whoever was already at the plate when the button was tapped may have gone by in commentary.
  expect(first.pitchedTo).toBeGreaterThanOrEqual(first.batters - 1);
  await expect(some).toBeHidden();
  // We bat next, so there is nothing to choose yet.
  await expect(button(page, 'You field Every batter')).toHaveCount(0);
  await button(page, 'Play on').tap();
  await innings();
  const choice = page.locator('.break .swap');
  await expect(choice).toContainText('Every batter');
  expect(await findMisfits(page)).toEqual([]);
  await button(page, 'Play on').tap();
  const second = await innings();
  expect(second).toEqual({ batters: second.batters, pitchedTo: second.batters, commentary: false });
  await button(page, 'Play on').tap();
  await innings();
  await choice.tap();
  await expect(choice).toContainText('Key moments');
  await button(page, 'Play on').tap();
  await expect(some).toHaveText('Field every batter');
  expect((await innings()).pitchedTo).toBeLessThanOrEqual(2);
});

test('how much to field sits next to simulate, and is remembered', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await open(page);
  const season = () => button(page, 'Season').tap();
  await season();
  while (!(await button(page, 'Simulate').isVisible())) await page.locator('.go').first().tap();
  const choice = page.locator('.hub .swap');
  await expect(choice).toContainText('Key moments');
  await choice.tap();
  await expect(choice).toContainText('Every batter');
  expect(await findMisfits(page)).toEqual([]);
  await open(page);
  await season();
  await expect(choice).toContainText('Every batter');
});

/** Puts us at bat or in the field, with people on base, and makes the next swing hit this ball. */
async function hitThis(page: Page, role: 'bat' | 'pitch', ball: object, call: 'foul' | 'inPlay', strikes = 0) {
  await page.evaluate(({ role, strikes }) => {
    const { softball, person } = window;
    // Both ways to play have been explained, and from here on frames are stepped by hand.
    const { version } = JSON.parse(localStorage.getItem('softball.match')!);
    for (const key of ['batting', 'fielding', 'aiming']) localStorage.setItem(`softball.seen.${key}`, JSON.stringify({ version, data: true }));
    person.playFor(0);
    const m = softball.match();
    const s = m.state;
    const half = role === 'bat' ? s.user : 1 - s.user;
    if (!s.line[half].length) s.line[half].push(0);
    const order = m.state.teams[half].batting;
    Object.assign(s, { phase: 'atBat', half, outs: 0, bases: [order[8], null, order[7]], count: { balls: 0, strikes }, next: [0, 0], due: null, umpire: null });
    softball.app.close();
    softball.scene.stop();
    // Nobody is waved through, so this is the very next thing to happen.
    if (role === 'pitch' && !JSON.parse(localStorage.getItem('softball.settings') ?? 'null')?.data?.everyBatter) softball.app.hud.onFielding();
    softball.flow().next();
  }, { role, strikes });
  await run(page, 10, "s.phase === 'ready'");
  await page.evaluate(({ ball, call, strikes }) => {
    const { softball } = window;
    const { view } = softball.scene;
    view.atBat.respond = () => {
      const count = { balls: 0, strikes: strikes + (call === 'foul' ? 1 : 0) };
      view.atBat.count = count;
      return { call, count, ball, path: softball.match().startPlay(ball).path, result: call === 'inPlay' ? 'inPlay' : count.strikes === 3 ? 'strikeout' : null };
    };
  }, { ball, call, strikes });
}
const run = (page: Page, seconds: number, until?: string) => page.evaluate(([s, u]) => window.person.playFor(s as number, u ? () => new Function('s', `return ${u}`)(window.softball.scene) : undefined), [seconds, until] as const);
const HIGH = { speed: 79, launch: 50, spray: -12.5, height: 3, quality: 0.5 };
const HIGH_FOUL = { speed: 50, launch: 56, spray: 48, height: 3, quality: 0.1 };

test('a foul in the air can be caught, and says why the batter is out', async ({ page }, info) => {
  await startMatch(page);
  await page.addScriptTag({ content: 'window.personIs = { catching: 0, paintEvery: 1 }' });
  await page.addScriptTag({ path: 'tests/browser/person.js' });
  await hitThis(page, 'pitch', HIGH_FOUL, 'foul');
  const before = await state(page);
  await run(page, 20, "s.play?.foul && s.play.t > s.play.meetTime - 0.5");
  // There is nobody to throw out, so there is only a catch to make.
  await expect(page.locator('.main')).toHaveAttribute('data-look', 'catch');
  await expect(page.locator('.choices')).toBeHidden();
  await page.screenshot({ path: info.outputPath('foul.png') });
  await run(page, 5, 's.play.over');
  await expect(page.locator('#call, .call').first()).toContainText('Foul catch!');
  await expect(page.locator('.why')).toContainText('Caught in foul: still out');
  await page.screenshot({ path: info.outputPath('caught.png') });
  const after = await state(page);
  expect(after.log.at(-1)).toMatchObject({ result: 'caught', foul: true, runs: [] });
  expect(after.bases).toEqual(before.bases);
  expect(after.outs).toBe(1);
});
test('a foul that is dropped is only a strike, and the batter carries on', async ({ page }) => {
  await startMatch(page);
  await page.addScriptTag({ content: 'window.personIs = { catches: false }' });
  await page.addScriptTag({ path: 'tests/browser/person.js' });
  await hitThis(page, 'pitch', HIGH_FOUL, 'foul');
  const before = await state(page);
  await run(page, 20, "s.play?.foul && s.play.over");
  await expect(page.locator('#call, .call').first()).toContainText('Dropped, so a strike');
  await run(page, 5, "s.phase === 'ready'");
  const after = await state(page);
  expect(after.log).toEqual(before.log);
  expect(after.count).toEqual({ balls: 0, strikes: 1 });
  // On two strikes it is an out all the same.
  await hitThis(page, 'pitch', HIGH_FOUL, 'foul', 2);
  await run(page, 20, "s.play?.foul && s.play.over");
  expect((await state(page)).log.at(-1).result).toBe('strikeout');
});
test('everyone runs on a high ball, and goes back smoothly when it is caught', async ({ page }, info) => {
  await startMatch(page);
  await page.addScriptTag({ content: 'window.personIs = { catching: 0, paintEvery: 1 }' });
  await page.addScriptTag({ path: 'tests/browser/person.js' });
  await hitThis(page, 'pitch', HIGH, 'inPlay');
  const before = await state(page);
  await run(page, 20, 's.play && s.play.caught');
  expect(await page.evaluate(() => window.softball.scene.play.runners.some((r: any) => r.returning))).toBe(true);
  await run(page, 0.1);
  await expect(page.locator('.choices')).toBeHidden();
  await expect(page.locator('#call, .call').first()).toContainText('Runners go back');
  await page.screenshot({ path: info.outputPath('back.png') });
  const seen = await page.evaluate(() => {
    const { scene } = window.softball;
    const { play, motion } = scene;
    const seen = { most: 0, pace: 0, frames: 0 };
    let was = motion.runners.map((r: any) => ({ x: r.x, y: r.y }));
    window.person.playFor(1.2, () => {
      if (scene.play !== play) return true;
      const now = motion.runners.map((r: any) => ({ x: r.x, y: r.y }));
      now.forEach((r: any, i: number) => (seen.most = Math.max(seen.most, Math.hypot(r.x - was[i].x, r.y - was[i].y))));
      was = now;
      seen.pace = Math.max(seen.pace, scene.pace.now);
      seen.frames++;
      return false;
    });
    return seen;
  });
  // At most a run's worth in one frame, and time never speeds up.
  expect(seen.frames).toBeGreaterThan(30);
  expect(seen.most).toBeLessThan(0.6);
  expect(seen.pace).toBeLessThanOrEqual(1.001);
  const after = await state(page);
  expect(after.bases).toEqual(before.bases);
  expect(after.log.at(-1)).toMatchObject({ result: 'caught', runs: [] });
});
test('says why a runner can go no further, and only offers what is allowed', async ({ page }, info) => {
  await startMatch(page);
  await page.addScriptTag({ content: 'window.personIs = { paintEvery: 1 }' });
  await page.addScriptTag({ path: 'tests/browser/person.js' });
  await hitThis(page, 'bat', { speed: 95, launch: 14, spray: 20, height: 3, quality: 0.8 }, 'inPlay');
  await run(page, 20, 's.play && s.play.t > 1.2');
  const seen = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const now = await page.evaluate(() => {
      const { play } = window.softball.scene;
      return { over: !play || play.over, notes: [...document.querySelectorAll('.choices:not([hidden]) button')].map((b: any) => [b.dataset.key, b.dataset.tone, b.querySelector('small').textContent]), can: play ? play.runners.map((r: any) => [r.player.id, play.nextBase(r)]) : [] };
    });
    if (now.over) break;
    for (const [id, tone, note] of now.notes) {
      seen.add(tone === 'off' ? note : 'go');
      expect(now.can.find(([who]: [string]) => who === id)[1] === null).toBe(tone === 'off');
    }
    if (i === 3) await page.screenshot({ path: info.outputPath('runners.png') });
    await run(page, 0.1);
  }
  expect([...seen].some((x) => x !== 'go')).toBe(true);
});
test('a pitch goes where the thumb slid it, and a ball says why', async ({ page }) => {
  await startMatch(page);
  await page.addScriptTag({ content: 'window.personIs = { paintEvery: 1, catches: false }' });
  await page.addScriptTag({ path: 'tests/browser/person.js' });
  // Up to the first pitch of an at bat of theirs, with a stand-in ball that is never used.
  await hitThis(page, 'pitch', HIGH, 'inPlay');
  await page.evaluate(() => delete window.softball.scene.view.atBat.respond);
  /** Slides with the thumb still on PITCH, or taps an arrow, then lets go at an arc. Nobody swings. */
  const pitch = (how: { slide?: number; keys?: string[]; apex?: number }) => page.evaluate(({ slide = 0, keys = [], apex }) => {
    const { scene } = window.softball;
    scene.view.atBat.count = { balls: 0, strikes: 0 };
    scene.timers = [];
    scene.nextPitch();
    const main = document.querySelector('.main') as HTMLElement;
    let now = performance.now() + 1e6;
    const step = () => scene.update((now += 1000 / 60));
    const send = (type: string, x: number) => main.dispatchEvent(new PointerEvent(type, { pointerId: 9, bubbles: true, cancelable: true, clientX: x, clientY: 300 }));
    step();
    const before = main.textContent;
    send('pointerdown', 560);
    if (slide) send('pointermove', 560 + slide);
    for (const key of keys) dispatchEvent(new KeyboardEvent('keydown', { key }));
    step();
    const holding = main.textContent;
    const gold = scene.gold;
    const wanted = apex ?? (gold[0] + gold[1]) / 2;
    while (scene.meterApex() < wanted) step();
    const aim = scene.target;
    send('pointerup', 560 + slide);
    const thrown = { ...scene.pitch };
    scene.plan = { type: 'leave' };
    // The ball on screen ends up on the side it was aimed at.
    while (scene.phase === 'flight') step();
    step();
    return { before, holding, aim, x: thrown.x, strike: thrown.strike, call: document.body.innerText };
  }, how);
  const middle = await pitch({});
  expect(middle).toMatchObject({ aim: 0, strike: true, before: 'PITCHHold, slide to aim', holding: 'PITCHLet go in the gold' });
  // A thumb is never quite still.
  expect((await pitch({ slide: 3 })).aim).toBe(0);
  const [left, right] = [await pitch({ slide: -28 }), await pitch({ slide: 28 })];
  expect([left.strike, right.strike]).toEqual([true, true]);
  expect(left.x).toBeLessThan(0);
  expect(right.x).toBeGreaterThan(0);
  for (const slide of [-60, 60]) {
    const off = await pitch({ slide });
    expect(off).toMatchObject({ strike: false, holding: 'PITCHOff the plate' });
    expect(Math.sign(off.x)).toBe(Math.sign(slide));
    expect(off.call).toContain('Wide');
  }
  const keys = await pitch({ keys: ['ArrowLeft', 'ArrowLeft', 'ArrowLeft'] });
  expect(keys.aim).toBeLessThan(-0.3);
  expect(keys.strike).toBe(true);
  expect((await pitch({ apex: 12.5 })).call).toContain('Over 12 feet');
  // Shown left is thrown left.
  expect(await page.evaluate(() => {
    const { scene } = window.softball;
    scene.timers = [];
    scene.nextPitch();
    scene.drag(-20, 0);
    return scene.target;
  })).toBeLessThan(0);
});
test('someone who knows how to field is told about aiming once, and a newcomer is not told twice', async ({ page }) => {
  await startMatch(page);
  const field = (seen: string[]) => page.evaluate((seen) => {
    const { softball } = window;
    const { version } = JSON.parse(localStorage.getItem('softball.match')!);
    for (const key of ['batting', 'fielding', 'aiming']) localStorage.removeItem(`softball.seen.${key}`);
    for (const key of seen) localStorage.setItem(`softball.seen.${key}`, JSON.stringify({ version, data: true }));
    const s = softball.match().state;
    const half = 1 - s.user;
    if (!s.line[half].length) s.line[half].push(0);
    Object.assign(s, { phase: 'atBat', half, outs: 0, keyMomentsUsed: 0, bases: [s.teams[half].batting[8], null, s.teams[half].batting[7]], next: [0, 0], due: null, umpire: null });
    softball.app.close();
    softball.app.coach.begin();
    softball.scene.stop();
    if (!JSON.parse(localStorage.getItem('softball.settings') ?? 'null')?.data?.everyBatter) softball.app.hud.onFielding();
    softball.flow().next();
  }, seen);
  const title = page.locator('.how h1');
  await field(['batting', 'fielding']);
  await expect(title).toHaveText('New: aim your pitches');
  expect(await findMisfits(page)).toEqual([]);
  await button(page, 'Got it').tap();
  await expect(title).toHaveCount(0);
  await expect(page.locator('.main[data-look=pitch]')).toBeVisible({ timeout: 15_000 });
  await expect(title).toHaveCount(0);

  // Anyone who has never fielded is taught it all as they play instead
  await field(['batting']);
  await expect(page.locator('.main[data-look=pitch]')).toBeVisible({ timeout: 15_000 });
  await expect(title).toHaveCount(0);
  await expect(page.locator('.lesson')).toContainText('Your pitch');
});

test('an out is called where it happens, by the umpire too, and the notes keep out of the way', async ({ page }) => {
  await startMatch(page);
  await page.addScriptTag({ content: 'window.personIs = { catches: false }' });
  await page.addScriptTag({ path: 'tests/browser/person.js' });
  // A throw can always go astray, so it gets a few goes
  let called: unknown[] = [];
  for (let go = 0; go < 6 && !called.includes('Out!'); go++) {
    await hitThis(page, 'pitch', { speed: 72, launch: -4, spray: -22, height: 2.5, quality: 0.4 }, 'inPlay');
    await run(page, 20, "s.phase === 'play' && s.clock > 0.5");
    await page.evaluate((go) => window.softball.app.hud.showNotice([`Somebody ${go}`, 'did something']), go);
    await expect(page.locator('.notes p', { hasText: `Somebody ${go}` })).toHaveCount(0);
    await expect(page.locator('.map')).toBeVisible();
    await run(page, 20, "s.shouts.all.some((w) => w.word.text === 'Out!') || s.play?.over");
    called = await page.evaluate(() => { const s = window.softball.scene; return [...s.shouts.all.map((w: { word: { text: string } }) => w.word.text), s.signal?.pose]; });
  }
  expect(called).toEqual(expect.arrayContaining(['Out!', 'signalOut']));
  await run(page, 20, 's.play.over');
  await expect(page.locator('.map')).toBeHidden();
  await expect(page.locator('.notes p').first()).toBeVisible();
});
test('a match ends with everyone together and the final score, before anything else', async ({ page }, info) => {
  await startMatch(page);
  await page.addScriptTag({ path: 'tests/browser/person.js' });
  for (const [ours, said] of [[2, "We've won!"], [0, "That's the game"]] as const) {
    await page.evaluate((ours) => {
      const { softball, person } = window;
      person.playFor(0);
      const s = softball.match().state;
      Object.assign(s, { phase: 'over', inning: 3, half: 1 });
      s.line = [[1], [1]];
      s.line[s.user] = [ours];
      softball.app.close();
      softball.scene.stop();
      softball.flow().next();
    }, ours);
    await run(page, 1.2);
    await expect(page.locator('.call')).toContainText(said);
    await page.screenshot({ path: info.outputPath(`end-${ours}.png`) });
    expect(await page.evaluate(() => window.softball.scene.together?.people.length)).toBeGreaterThan(9);
    await expect(page.locator('.screen')).toHaveCount(0);
    await run(page, 3, "document.querySelector('.screen')");
    await expect(page.locator('.screen')).toHaveCount(1);
    if (!ours) continue;
    // Opened again, it is still at the result until that has been left
    await page.goto('/?debug');
    await button(page, 'Home').tap();
    await startMatch(page);
    await page.addScriptTag({ path: 'tests/browser/person.js' });
  }
});

test('someone new is taught one thing at a time as they play, and can skip it', async ({ page }) => {
  await open(page);
  await button(page, 'Practice').tap();
  await button(page, 'Bat').tap();
  const lesson = page.locator('.lesson');
  await expect(lesson).toContainText('Left thumb', { timeout: 15_000 });
  await expect(page.locator('.screen')).toHaveCount(0);
  expect(await findMisfits(page)).toEqual([]);
  await page.evaluate(() => { window.softball.game.loop.sleep(); window.person.at = performance.now(); });
  const step = (seconds: number) => page.evaluate((n) => { for (let i = 0; i < n * 60; i++) window.softball.game.step((window.person.at += 1000 / 60), 1000 / 60); }, seconds);
  // The pitcher waits for them to try it, but not for ever
  await step(3);
  expect(await page.evaluate(() => window.softball.scene.phase)).toBe('ready');
  await page.evaluate(() => { window.softball.scene.aim.x += 0.3; });
  await step(0.3);
  await expect(lesson).toContainText('Right thumb');
  await lesson.getByRole('button', { name: 'Skip the tips' }).tap();
  await expect(lesson).toBeHidden();
  await step(1);
  await expect(lesson).toBeHidden();
  expect(await store(page, 'seen.batting')).toBe(true);
  expect(await store(page, 'seen.fielding')).toBeUndefined();
  // Next time there is nothing to say
  await page.reload();
  await button(page, 'Practice').tap();
  await button(page, 'Bat').tap();
  await expect(page.locator('.main')).toBeVisible({ timeout: 15_000 });
  await expect(lesson).toBeHidden();
});

test('nothing is drawn behind a page that covers the whole park, and play carries on after it', async ({ page }) => {
  await open(page);
  const running = () => page.evaluate(() => window.softball.game.loop.running);
  await expect.poll(running).toBe(false);
  await button(page, 'Play a match').tap();
  expect(await running()).toBe(false);
  await button(page, 'To the toss').tap();
  // The park shows behind the toss
  await expect.poll(running, { timeout: 15_000 }).toBe(true);
  await button(page, 'Heads').tap();
  await page.locator('.toss .go').first().tap();
  await atThePark(page);
  expect(await running()).toBe(true);
  await button(page, 'Pause').tap();
  expect(await running()).toBe(false);
  await button(page, 'Carry on').tap();
  const clock = () => page.evaluate(() => window.softball.scene.now);
  const before = await clock();
  await expect.poll(clock).toBeGreaterThan(before);
});

for (const [width, height] of [[640, 360], [915, 412]]) test(`three runners with seconds to spare fit beside the field at ${width} x ${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await startMatch(page);
  await page.evaluate(() => {
    const { softball } = window;
    softball.game.loop.sleep();
    softball.app.controls.show({ kind: 'choices', layout: 'runners', choices: ['Gemma', 'Will Jr', 'Aarnav'].map((label, i) => ({ key: `${i}`, label, note: 'Home: 9.9s to spare', tone: 'safe' })) });
  });
  await expect(page.locator('.choices button')).toHaveCount(3);
  expect(await findMisfits(page)).toEqual([]);
});

test('the small map of the bases is a true diamond, with each runner on their base', async ({ page }) => {
  await startMatch(page);
  const { bags, dots } = await page.evaluate(() => {
    const { softball } = window;
    softball.game.loop.sleep();
    softball.app.hud.showRunners([0, 1, 2, 3]);
    const middles = (what: string) => [...document.querySelectorAll(`.map ${what}`)].map((e) => {
      const r = e.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    });
    return { bags: middles('.bag'), dots: middles('.dot') };
  });
  const [home, first, second, third] = bags;
  const side = first[0] - home[0];
  expect(side).toBeGreaterThan(10);
  for (const [bag, x, y] of [[first, side, -side], [second, 0, -2 * side], [third, -side, -side]] as const) {
    expect(Math.abs(bag[0] - home[0] - x)).toBeLessThan(1);
    expect(Math.abs(bag[1] - home[1] - y)).toBeLessThan(1);
  }
  dots.forEach((dot, i) => dot.forEach((v, n) => expect(Math.abs(v - bags[i][n])).toBeLessThan(1)));
});

test('someone new starts on Friendly and is told so, and it is theirs to change', async ({ page }, info) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await open(page);
  await button(page, 'Play a match').tap();
  await button(page, 'To the toss').tap();
  await expect(page.getByRole('radio', { name: 'Friendly' })).toBeChecked();
  await expect(page.locator('.hint')).toContainText('Friendly is a good place to start');
  expect(await findMisfits(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('first-toss.png') });
  await page.getByRole('radio', { name: 'League' }).tap();
  await page.reload();
  await button(page, 'Play a match').tap();
  await button(page, 'To the toss').tap();
  await expect(page.getByRole('radio', { name: 'League' })).toBeChecked();
  await expect(page.locator('.hint')).toHaveCount(0);
});
