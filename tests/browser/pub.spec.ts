import { expect, test } from '@playwright/test';

for (const [park, pubName, colour] of [['regents-park', 'The Sheephaven Bay', 'green'], ['hyde-park', 'The Tattersalls Tavern', 'teal']] as const) test(`after a match at ${park}, every screen at the pub has ${pubName} behind it`, async ({ page }, info) => {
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
      result: () => S.pubScreen({ match, onDone: none }),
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
      const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
      let painted = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = data.slice(i, i + 3);
        if (colour === 'green' ? g > r + 60 && g > b + 40 && g > 110 : b > r + 60 && b > g + 15 && b > 110) painted++;
      }
      const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16)).join('');
      return { label: c.getAttribute('aria-label'), painted: painted / (c.width * c.height), sum };
    };
    const out: [string, Awaited<ReturnType<typeof front>>][] = [];
    // Once for the lettering, so that the picture is finished and kept.
    app.open(looks.arrival());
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
  for (const [name, f] of found) expect(f, name).toEqual({ ...arrival, label: pubName });
});
