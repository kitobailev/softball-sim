import { expect, test, type Page } from '@playwright/test';
import { findMisfits } from './misfits';

const SHAPES = [[844, 390], [640, 360], [667, 375], [932, 430], [915, 412], [780, 360], [1024, 768]] as const;

for (const [park, pubName, colour] of [['regents-park', 'The Sheephaven Bay', 'green'], ['hyde-park', 'The Tattersalls Tavern', 'teal']] as const) test(`after a match at ${park}, every screen outside the pub has ${pubName} behind it, and every one inside has its room`, async ({ page }, info) => {
  // Held still, so that the picture is the same each time it is looked at
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?debug');
  await expect(page.getByRole('heading', { name: 'LCSL 27/28' })).toBeVisible();
  const found = await page.evaluate(async ({ park, colour }) => {
    const { parts: P, app } = (window as any).softball;
    const none = () => {};
    const { afterScreens: A, screens: S, legendScreens: L, legends, seasonScreens, pub, season: Y, squad, ruleQuestions, rulebook } = P;
    P.pubTonight.comeFrom(park);
    const [us, them] = [P.team.ourSquad('basemakers'), P.team.opposition(P.matchTuning.opponents[0])];
    const match = P.Match.create(us, them, 5, { user: 0 }).simulate();
    const evening = { stage: 'round1', tip: false, quiz: null, chicken: null };
    const names = squad.players.slice(0, 5).map((p: any) => p.name);
    const over = Y.newSeason(3, 1);
    while (!Y.isOver(over)) {
      for (const f of Y.toPlay(over)) Y.record(over, f, [9, 6]);
      Y.nextWeek(over);
    }
    const looks: Record<string, () => HTMLElement> = {
      arrival: () => A.arriveScreen({ onIn: none, onHome: none }),
      summary: () => S.summaryScreen({ match, next: { label: 'On', run: none }, onReport: none }),
      evening: () => A.pubScreen({ evening, vibes: 50, mentor: names[0], onTip: none, onQuiz: none, onChicken: none, onDone: none }),
      tip: () => A.tipScreen({ mentor: names[0], skills: ['discipline', 'throwing'], pupils: [{ id: 'a', name: names[1] }], onDone: none, onBack: none }),
      'quiz round': () => A.roundScreen({ section: rulebook.SECTIONS[0].name, onGeneral: none, onRules: none, onBack: none }),
      quiz: () => A.quizScreen(pub.questionsFor(1, 1), none),
      ...Object.fromEntries(rulebook.SECTIONS.map((s: any) => [`rules test: ${s.id}`, () => A.quizScreen(ruleQuestions.sectionTest(s.id, 1), none, s.name)])),
      'end of season': () => seasonScreens.seasonEndScreen(over, [{ number: 1, ...Y.ourFinish(over) }], { onAlbum: none, onTables: none, onKnockouts: none, onHome: none, rival: null, onAgain: none }),
      chicken: () => A.chickenScreen({ names, onDone: none, onBack: none }),
      ...Object.fromEntries(legends.legendsOf('basemakers').map((l: any) => [`legend: ${l.id}`, () => L.legendScreen(l, none)])),
      ...Object.fromEntries(legends.legendsOf('basemakers').map((l: any) => [`league MVP: ${l.id}`, () => L.legendScreen({ ...l, leagueMvp: ['2024'] }, none)])),
    };
    /** The share of the picture that is the colour of the front, and the exact picture. */
    const front = async (el: HTMLElement) => {
      const c = el.querySelector('canvas.backdrop') as HTMLCanvasElement;
      const until = performance.now() + 60_000;
      while (c.classList.contains('inside') && !c.dataset.ready && performance.now() < until) await new Promise((r) => setTimeout(r, 50));
      const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
      let painted = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = data.slice(i, i + 3);
        if (colour === 'green' ? g > r + 60 && g > b + 40 && g > 110 : b > r + 50 && g > r + 50 && Math.abs(b - g) < 45 && b > 80) painted++;
      }
      const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16)).join('');
      return { label: c.getAttribute('aria-label'), painted: painted / (c.width * c.height), sum };
    };
    const out: [string, Awaited<ReturnType<typeof front>>][] = [];
    // Once for the lettering, so that the picture is finished and kept.
    app.open(looks.arrival());
    const until = performance.now() + 60_000;
    while (document.querySelector('.tavern:not([data-ready])') && performance.now() < until) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 1500));
    for (const [name, make] of Object.entries(looks)) {
      const el = make();
      app.open(el);
      await new Promise((r) => setTimeout(r, 30));
      out.push([name, await front(el)]);
    }
    app.open(looks.arrival());
    return out;
  }, { park, colour });
  await page.screenshot({ path: info.outputPath('front.png') });
  expect(found.length).toBeGreaterThan(20);
  const [, arrival] = found[0];
  expect(arrival.painted).toBeGreaterThan(0.1);
  const inside = found.filter(([name]) => /^(evening|tip|quiz|rules test|chicken)/.test(name));
  expect(inside.length).toBeGreaterThan(8);
  for (const [name, f] of inside) expect(f, name).toEqual({ ...inside[0][1], label: `Inside ${pubName}` });
  expect(inside[0][1].sum).not.toBe(arrival.sum);
  for (const entry of found) if (!inside.includes(entry)) expect(entry[1], entry[0]).toEqual({ ...arrival, label: pubName });
});

/** Opens the result or the arrival at the Tattersalls, after a real match at Hyde Park. */
async function outside(page: Page, which: 'result' | 'numbers' | 'arrival') {
  await page.evaluate(async (which) => {
    const { parts: P, app } = (window as any).softball;
    const none = () => {};
    const match = P.Match.create(P.team.ourSquad('basemakers'), P.team.opposition(P.matchTuning.opponents[0]), 5, { user: 0, venue: 'hyde-park' }).simulate();
    P.pubTonight.comeFrom('hyde-park', match.state);
    const result = () => P.screens.summaryScreen({ match, next: { label: 'Play again', run: none }, onReport: none, onHome: { label: 'Home', run: none }, onSing: none, askToSing: true });
    app.open(which === 'result' || which === 'numbers' ? result() : P.afterScreens.arriveScreen({ onIn: none, onHome: none }));
    if (which === 'numbers') [...document.querySelectorAll<HTMLElement>('.result .choice')].find((b) => b.textContent === P.text.after.numbers)!.click();
  }, which);
  await expect(page.locator('.tavern[data-ready]')).toBeVisible({ timeout: 60_000 });
}
test('nothing is ever in front of the karaoke speakers or whoever is singing, on any phone', async ({ page }, info) => {
  await page.goto('/?debug');
  await expect(page.getByRole('heading', { name: 'LCSL 27/28' })).toBeVisible();
  for (const [width, height] of SHAPES) {
    await page.setViewportSize({ width, height });
    for (const which of ['result', 'numbers', 'arrival'] as const) {
      await outside(page, which);
      const covered = await page.evaluate(() => {
        const { parts: P, stage } = (window as any).softball;
        const pub = document.querySelector('.tavern')!.getBoundingClientRect();
        const u = pub.width / stage.width;
        const { speakers, singer } = P.tavern.speakerSpots(stage);
        const bad: string[] = [];
        for (const area of [...speakers, singer]) {
          if (area.left < 2 || area.top + area.height > stage.height) bad.push('off the screen');
          for (const el of document.querySelectorAll<HTMLElement>('.screen :is(button:not(.to-mic), .card, .result, .mood, .title > *, h1)')) {
            const r = el.getBoundingClientRect();
            if (r.left < pub.left + (area.left + area.width) * u && r.right > pub.left + area.left * u && r.top < pub.top + (area.top + area.height) * u && r.bottom > pub.top + area.top * u) bad.push(`${el.className} ${el.innerText}`);
          }
        }
        return bad;
      });
      expect(covered, `${which} at ${width}x${height}`).toEqual([]);
      expect(await page.evaluate(findMisfits), `${which} at ${width}x${height}`).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${which}-${width}.png`) });
    }
  }
});
test('the pub sign is clear of the title on the way in', async ({ page }) => {
  await page.goto('/?debug');
  for (const [width, height] of SHAPES) {
    await page.setViewportSize({ width, height });
    await outside(page, 'arrival');
    const [title, sign] = await page.evaluate(() => {
      const { stage } = (window as any).softball;
      const pub = document.querySelector('.tavern')!.getBoundingClientRect();
      return [Math.max(...[...document.querySelectorAll('.title > *')].map((e) => e.getBoundingClientRect().bottom)), pub.top + (stage.height - 180 + 38) * (pub.height / stage.height)];
    });
    expect(title, `${width}x${height}`).toBeLessThanOrEqual(sign);
  }
});
test('the singer moves and the rings pulse, unless the phone asks for less movement', async ({ page }) => {
  await page.goto('/?debug');
  const pictures = () => page.evaluate(async () => {
    const c = document.querySelector('.tavern') as HTMLCanvasElement;
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      seen.add(c.toDataURL());
      await new Promise((r) => setTimeout(r, 120));
    }
    return seen.size;
  });
  await outside(page, 'arrival');
  // No music here, as nobody has touched the screen
  expect(await pictures()).toBeGreaterThan(4);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await outside(page, 'arrival');
  expect(await pictures()).toBe(1);
});
test('the rings follow the song that is playing', async ({ page }) => {
  await page.goto('/?debug');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await outside(page, 'arrival');
  await expect.poll(() => page.evaluate(() => (window as any).softball.audio.sound.hearing?.tune)).toBe('karaoke');
  const levels = await page.evaluate(() => {
    const { thump } = (window as any).softball.audio;
    return [0, 1.5, 4, 5.9].map((at) => thump('karaoke', at)[1]);
  });
  // The drum on the first beat and the fifth, and quieter in between
  expect(levels[0]).toBeGreaterThan(0.9);
  expect(levels[2]).toBeGreaterThan(levels[1]);
  expect(levels[1]).toBeLessThan(0.5);
});
test('a match played at Hyde Park ends at the Tattersalls, with whoever played outside and somebody singing', async ({ page }) => {
  await page.goto('/?debug');
  await expect(page.getByRole('heading', { name: 'LCSL 27/28' })).toBeVisible();
  await page.addScriptTag({ path: 'tests/browser/person.js' });
  await page.evaluate(() => {
    const { parts: P, play } = (window as any).softball;
    play(P.Match.create(P.team.ourSquad('basemakers'), P.team.opposition(P.matchTuning.opponents[0]), 5, { user: 0, venue: 'hyde-park' }));
  });
  await expect(page.locator('.hud')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => (window as any).person.playFor(2400, () => !!document.querySelector('.tavern')));
  await expect(page.locator('.tavern[data-ready]')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.summary.screen')).toHaveAttribute('data-tune', 'karaoke');
  const { ours, strangers } = await page.evaluate(() => {
    const { parts: P } = (window as any).softball;
    const squad = P.team.ourSquad('basemakers').players;
    const { ours } = P.pubTonight.whoIsOut();
    return { ours: ours.ids.length, strangers: ours.ids.filter((id: string) => !squad[id]) };
  });
  expect(ours).toBeGreaterThanOrEqual(9);
  expect(strangers).toEqual([]);
});
test('the result fits beside the speakers, whoever it was against', async ({ page }) => {
  await page.goto('/?debug');
  for (const [width, height] of [[640, 360], [667, 331], [844, 390]]) {
    await page.setViewportSize({ width, height });
    // The page hears about its new size a moment later.
    await page.waitForFunction(([w, h]) => innerWidth === w && Math.abs(parseFloat(document.documentElement.style.getPropertyValue('--u')) - Math.min(w / 320, h / 180)) < 0.01, [width, height]);
    await page.addScriptTag({ content: `window.misfits = ${findMisfits.toString()}` });
    const bad = await page.evaluate(() => {
      const { parts: P, app } = (window as any).softball;
      const match = P.Match.create(P.team.ourSquad('basemakers'), P.team.opposition(P.matchTuning.opponents[0]), 5, { user: 0, venue: 'hyde-park' }).simulate();
      P.pubTonight.comeFrom('hyde-park', match.state);
      const out: string[] = [];
      for (const { name } of P.teams) {
        match.state.teams[1].name = name;
        const none = () => {};
        app.open(P.screens.summaryScreen({ match, next: { label: 'Play again', run: none }, onReport: none, onHome: { label: 'Home', run: none }, onSing: none, askToSing: true }));
        out.push(...(window as any).misfits());
      }
      return [...new Set(out)];
    });
    expect(bad, `${width}x${height}`).toEqual([]);
  }
});

/** Who is at the table and at the bar, and whether anything on the screen hides them. */
test('inside, nobody at the table is hidden by what there is to do', async ({ page }, info) => {
  await page.goto('/?debug');
  await expect(page.getByRole('heading', { name: 'LCSL 27/28' })).toBeVisible();
  for (const [width, height] of SHAPES) for (const park of ['hyde-park', 'regents-park']) {
    await page.setViewportSize({ width, height });
    await page.evaluate((park) => {
      const { parts: P, app } = (window as any).softball;
      const none = () => {};
      const match = P.Match.create(P.team.ourSquad('basemakers'), P.team.opposition(P.matchTuning.opponents[0]), 5, { user: 0, venue: park }).simulate();
      P.pubTonight.comeFrom(park, match.state);
      app.open(P.afterScreens.pubScreen({ evening: { stage: 'round1', tip: false, quiz: null, chicken: null, karaoke: null }, vibes: 50, mentor: 'Tom', onTip: none, onQuiz: none, onChicken: none, onSing: park === 'hyde-park' ? none : undefined, onDone: none }));
    }, park);
    await expect(page.locator('.inside[data-ready]')).toBeVisible({ timeout: 60_000 });
    const hidden = await page.evaluate(() => {
      const { stage } = (window as any).softball;
      const room = document.querySelector('.inside')!.getBoundingClientRect();
      const u = room.width / stage.width;
      // From the tops of their heads to the edge of the table, along the whole of it
      const [top, bottom, right] = [room.top + (stage.height - 180 + 74) * u, room.top + (stage.height - 180 + 119) * u, room.left + (stage.width - 124) * u];
      return [...document.querySelectorAll<HTMLElement>('.screen :is(button, .mood, h1)')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.left < right && r.top < bottom && r.bottom > top;
      }).map((el) => el.innerText);
    });
    expect(hidden, `${park} at ${width}x${height}`).toEqual([]);
    expect(await page.evaluate(findMisfits), `${park} at ${width}x${height}`).toEqual([]);
    await page.screenshot({ path: info.outputPath(`${park}-${width}.png`) });
  }
});
