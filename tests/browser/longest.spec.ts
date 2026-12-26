import { expect, test } from '@playwright/test';
import { findMisfits } from './misfits';

declare const window: Window & { softball: any; misfits: () => string[] };

// Seasons are random, so waiting for one to reach the longest words finds a problem only now and then.
// This builds every different season screen, with the longest team name in every place a team can be.
for (const [width, height] of [[640, 360], [667, 331], [915, 412]]) {
  test(`the longest words fit at ${width} x ${height}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width, height });
    await page.goto('/?debug');
    await page.evaluate(() => document.fonts.ready);
    // Some phones set the same letters a hair wider. WIDER=0.01em shows what would wrap or spill on one that does.
    if (process.env.WIDER) await page.addStyleTag({ content: `#ui * { letter-spacing: ${process.env.WIDER} }` });
    await page.addScriptTag({ content: `window.misfits = ${findMisfits.toString()}` });
    const { bad, seen } = await page.evaluate(() => {
      const { app, parts } = window.softball;
      const { teams, history, text, squad, Match, season: S, team, screens, seasonScreens } = parts;
      const US = parts.edition.DEFAULT_TEAM;
      const longest = [...teams].map((t: any) => t.name as string).sort((a, b) => b.length - a.length);
      const nothing = () => {};
      const links = { onAlbum: nothing, onMap: nothing, onTables: nothing, onKnockouts: nothing, onHome: nothing, onQuit: nothing, onPlay: nothing, onSimulate: nothing, onNext: nothing, every: true, onEvery: nothing };
      const seen = new Set<string>();
      const bad: string[] = [];
      const look = (what: string, el: HTMLElement) => {
        const key = `${what}: ${el.textContent}`;
        if (seen.has(key)) return el;
        seen.add(key);
        el.classList.add('scenic');
        app.open(el);
        for (const m of window.misfits()) bad.push(`${what}: ${m.replace(/\s+/g, ' ').slice(0, 200)}`);
        return el;
      };
      let photos = 0;

      // The draw names a whole league, so there it is the five longest together.
      const drawn = S.newSeason(1);
      drawn.leagues = [[US, ...[...teams].sort((a: any, b: any) => b.name.length - a.name.length).slice(0, 5).map((t: any) => t.id)], ...drawn.leagues.slice(1)];
      look('draw', seasonScreens.hubScreen(drawn, { ...links, fixture: null, extra: null, album: true, saved: null }));
      // One drawn before there were pots
      look('old draw', seasonScreens.hubScreen({ ...drawn, pots: null }, { ...links, fixture: null, extra: null, album: true, saved: null }));

      // The map, with every place open, and every way there
      for (const park of ['regents-park', 'hyde-park', 'finsbury-park']) {
        const el = look(`map ${park}`, parts.map.mapScreen({ day: '07-13', park, onBack: nothing }));
        for (const pin of el.querySelectorAll<HTMLElement>('.pin')) {
          pin.click();
          look(`map ${park} ${pin.textContent}`, el);
        }
        for (const to of ['park', 'pub']) look(`way to ${to} ${park}`, parts.map.journeyScreen({ park, to, onDone: nothing }));
      }

      for (const t of teams) if (t.id !== US) t.name = longest[0];
      const name = longest[0];
      for (const e of parts.events.EVENTS) for (const c of e.choices) for (const o of c.outcomes) {
        const el = screens.eventScreen({ event: e, choices: e.choices, words: { opponent: name, batter: 'Christopher' }, onChoose: () => o, onDone: nothing });
        look(`event ${e.id}`, el);
        if (!o.say) continue;
        [...el.querySelectorAll('button')].find((b) => b.textContent === c.label)!.click();
        look(`event ${e.id} ${c.id}`, el);
      }
      const { prep, medals, medalScreens } = parts;
      const names = Object.fromEntries(squad.players.map((p: any) => [p.id, p.name]));
      const long = squad.players.filter((p: any) => p.agreedToAppear).sort((a: any, b: any) => b.name.length - a.name.length).slice(0, 3).map((p: any) => p.id);
      const { fields } = parts;
      for (let i = 0; i < 4; i++) for (const drill of [null, { id: 'catching', level: 1 }]) {
        const pick = (part: string) => prep.optionsFor(part)[i % 3].id;
        look('ready', parts.readyScreens.readyScreen({ ready: { snacks: pick('snacks'), tunes: pick('tunes'), costume: pick('costume'), drill, away: long.slice(0, i), asked: i > 2 }, names, fields, field: fields[i].id, tip: i ? `${names[long[0]]} has a discipline tip to try` : null, onAsk: nothing, onField: nothing, onChange: nothing, onTrain: nothing, onBack: nothing, onDone: nothing }));
      }
      // Every costume with every way to stand, and every number of people away, since the tallest of each can come together.
      for (const costume of prep.optionsFor('costume')) for (const snack of prep.optionsFor('snacks')) for (const field of fields) for (const away of [1, 2, 3]) for (const tip of [null, `${names[long[0]]} has a discipline tip to try`])
        look('ready', parts.readyScreens.readyScreen({ ready: { snacks: snack.id, tunes: 'entrance', costume: costume.id, drill: null, away: long.slice(0, away), asked: false }, names, fields, field: field.id, tip, onAsk: nothing, onField: nothing, onChange: nothing, onTrain: nothing, onBack: nothing, onDone: nothing }));
      for (const level of [0, 1, 2]) look('trained', parts.readyScreens.trainedScreen({ level, skill: 'Catching', onDone: nothing }));
      const { pub, afterScreens } = parts;
      const evening = (tip: boolean, quiz: number | null, chicken: number | null, karaoke: number | null = null) => ({ stage: 'round1', tip, quiz, chicken, karaoke });
      for (const e of [evening(false, null, null), evening(true, 3, 4)]) for (const mentor of [names[long[0]], null]) look('pub', afterScreens.pubScreen({ evening: e, vibes: 70, mentor, onTip: nothing, onQuiz: nothing, onChicken: nothing, onDone: nothing }));
      for (const sung of [null, 0, 1, 2, 3]) for (const mentor of [names[long[0]], null]) look('pub with a microphone', afterScreens.pubScreen({ evening: evening(sung !== null, sung && 3, sung === null ? null : 6, sung), vibes: 70, mentor, onTip: nothing, onQuiz: nothing, onChicken: nothing, onSing: nothing, onDone: nothing }));
      look('arriving', afterScreens.arriveScreen({ onIn: nothing, onHome: nothing }));
      look('tip', afterScreens.tipScreen({ mentor: names[long[0]], skills: ['discipline', 'throwing'], pupils: long.map((id: string) => ({ id, name: names[id] })), onDone: nothing, onBack: nothing }));
      for (let i = 0; i < 13; i++) for (const q of pub.questionsFor(1, i)) {
        const el = look('quiz', afterScreens.quizScreen([q], nothing));
        for (const b of el.querySelectorAll('.answers button')) if (b.textContent !== q.right) {
          (b as HTMLElement).click();
          look('quiz answer', el);
          break;
        }
      }
      for (const q of parts.ruleQuestions.RULE_QUESTIONS) for (let i = 0; i < 3; i++) {
        const el = look('rules round', afterScreens.quizScreen([parts.ruleQuestions.asked(q, 1)], nothing, 'Innings and scoring'));
        (el.querySelectorAll('.answers button')[i] as HTMLElement).click();
        look('rules round answer', el);
      }
      const every = parts.rulebook.SECTIONS.map((s: any) => s.id);
      for (const s of parts.rulebook.SECTIONS) {
        look('round', afterScreens.roundScreen({ section: s.name, onGeneral: nothing, onRules: nothing, onBack: nothing }));
        for (const done of [[], every.slice(1), every]) for (const news of [undefined, text.rules.passed, text.rules.result]) look('rules tests', parts.rulesScreen.rulesScreen({ section: s.id, done, news, onTest: nothing, onBack: nothing }));
      }
      look('rule medal', parts.rulesScreen.ruleMedalScreen(nothing));
      for (const at of parts.rulebook.SECTIONS.flatMap((s: any) => s.rules)) look('rules', parts.rulesScreen.rulesScreen({ at: at.n, onBack: nothing }));
      for (const q of parts.ruleQuestions.PLAYS) for (let i = 0; i < 3; i++) {
        const el = parts.callScreen.callScreen([parts.ruleQuestions.asked(q, 1)], { onRule: nothing, onAnswer: nothing, onResult: () => text.call.full, onDone: nothing });
        look('call', el);
        (el.querySelectorAll('.col > .choice')[i] as HTMLElement).click();
        look('call answer', el);
      }
      look('paused', screens.pauseScreen({ onResume: nothing, onHow: nothing, onRules: nothing, onSettings: nothing, onQuit: nothing, quitLabel: 'Save and quit' }));
      for (const onTeam of [nothing, undefined]) look(`settings ${!!onTeam}`, screens.settingsScreen({ now: { effects: true, music: true, calm: false }, onChange: nothing, onLooks: nothing, onRules: nothing, onTeam, onBack: nothing }));
      const { legends, legendScreens } = parts;
      const all = legends.legendsOf(US);
      for (const l of all) look('legend', legendScreens.legendScreen(l, nothing));
      for (const met of [[], all.map((l: any) => l.id)]) look('old faces', legendScreens.oldFacesScreen(US, { team: US, earned: [], met }, nothing));
      for (let i = 0; i <= all.length; i++) {
        const el = look('guest', screens.lineupScreen({ team: team.ourSquad(US), during: false, guests: all, onDone: nothing }));
        for (let j = 0; j < i; j++) (el.querySelector('.spot') as HTMLElement).click();
        look(`guest ${i}`, el);
      }
      look('chicken', afterScreens.chickenScreen({ names: ['', ...long, ...long].slice(0, 6), onDone: nothing, onBack: nothing }));
      for (const now of [US, 'rowntrees-fruit-pistols']) for (const kept of [true, false]) {
        const el = parts.teamScreens.teamScreen({ now, hasPlayed: () => kept, onPick: nothing, onBack: nothing });
        look('change team', el);
        for (const way of [0, 1]) {
          (el.querySelectorAll('.team-ways button')[way] as HTMLElement).click();
          for (let g = 0; g < el.querySelectorAll('.team-groups button').length; g++) {
            (el.querySelectorAll('.team-groups button')[g] as HTMLElement).click();
            for (let i = 0; i < el.querySelectorAll('.teams-list button').length; i++) {
              (el.querySelectorAll('.teams-list button')[i] as HTMLElement).click();
              look('change team', el);
            }
          }
        }
      }
      for (const t of teams) for (const fresh of [true, false]) look('team link', parts.teamScreens.linkScreen({ team: t.id, now: fresh ? US : 'rowntrees-fruit-pistols', fresh, onYes: nothing, onNo: nothing }));
      const saved = `${name} 38, Basemakers 36`;
      const hub = (s: any, fixture: any) => {
        for (const carry of fixture ? [null, saved] : [null]) look(`hub ${S.weekOf(s).label}`, seasonScreens.hubScreen(s, { ...links, fixture, extra: null, album: true, saved: carry }));
      };
      // Whole seasons: how many league matches we win, then the round we go out in.
      const rounds = ['last16', 'quarterFinal', 'semiFinal', 'final', 'never'];
      for (let wins = 0; wins <= 5; wins++) for (const out of rounds) {
        const s = S.newSeason(wins * 7 + rounds.indexOf(out), 1);
        let won = 0;
        while (!S.isOver(s)) {
          const ours = S.ourFixture(s);
          const stage = S.weekOf(s).stage;
          // The seed decides the weather, so try enough of them for every state of the ground.
          const real = s.seed;
          if (stage !== 'draw') for (let k = 0; k < (ours ? 25 : 1); k++) hub(Object.assign(s, { seed: k ? k * 101 : real }), ours);
          s.seed = real;
          for (const f of S.toPlay(s)) {
            const us = f.teams.indexOf(US);
            const win = f.competition === 'league' ? won < wins : stage !== out;
            if (f.competition === 'league' && us >= 0) won++;
            S.record(s, f, (us < 0 ? f.teams[0] < f.teams[1] : win === (us === 0)) ? [38, 36] : [36, 38]);
          }
          if (S.fixtures(s).length) look(`results ${stage}`, seasonScreens.resultsScreen(s, links));
          look(`tables ${stage}`, seasonScreens.tablesScreen(s, nothing));
          look(`knockouts ${stage}`, seasonScreens.knockoutsScreen(s, nothing));
          S.nextWeek(s);
        }
        const now = { number: 12, ...S.ourFinish(s) };
        const before = [9, 10, 11].map((number) => ({ number, competition: 'bluestepCup', stage: 'quarterFinal', won: false }));
        for (const rival of [null, { note: text.rival.message, label: text.rival.again, run: nothing }]) look('season end', seasonScreens.seasonEndScreen(s, [...before, now], { ...links, rival, onAgain: nothing }));
      }
      // The weather moves, so go through many seasons for every ground, note and competition.
      for (let seed = 1; seed <= 60; seed++) {
        const s = S.newSeason(seed);
        for (s.week = 0; !S.isOver(s); s.week++) {
          const { stage } = S.weekOf(s);
          const competitions = /^round/.test(stage) ? ['league'] : rounds.includes(stage) ? (stage === 'last16' ? ['cup', 'plate', 'shield'] : ['cup', 'plate', 'shield', 'bluestepCup']) : [];
          for (const competition of competitions) hub(s, { stage, competition, slot: 0, game: 0, teams: [US, teams.find((t: any) => t.id !== US).id] });
        }
      }
      // The draw, in a first season and in later ones, for every line about an opponent
      let past: any;
      for (let n = 1; n <= 12; n++) {
        const s: any = S.newSeason(n * 31, n, US, past);
        look('draw', seasonScreens.drawScreen(s, { calm: true, onBack: nothing, onDone: nothing }));
        for (; !S.isOver(s); S.nextWeek(s)) for (const f of S.toPlay(s)) S.record(s, f, (f.teams[0].length * n * 7 + f.slot + f.game) % 5 > 2 ? [38, 36] : [36, 38]);
        past = S.pastOf(s);
      }
      // The old faces, before and after the match
      const pre = S.newSeason(2);
      while (S.weekOf(pre).stage !== 'preseason') pre.week++;
      for (const note of [text.oldFaces.message, `${text.oldFaces.drawn}, 24 to 24.`]) for (const label of [text.oldFaces.play, text.oldFaces.again, text.oldFaces.resume]) look('old faces', seasonScreens.hubScreen(pre, { ...links, fixture: S.ourFixture(pre), extra: { note, label, run: nothing }, album: true, saved: null }));
      for (const started of [true, false]) for (const half of [true, false]) for (const who of ['Wwwwwwwwww', null]) look('end season', seasonScreens.endSeasonScreen({ started, half, who, onYes: nothing, onNo: nothing }));
      // A career, with the longest of everything
      const { career, careerScreens } = parts;
      // Every name we have, a few at a time from each team, on the screen for setting looks
      for (const t of teams as any[]) {
        const squad = Object.values(team.ourSquad(t.id).players as Record<string, any>);
        const longest = [...squad].sort((a, b) => b.name.length - a.name.length)[0];
        for (const people of [[longest, longest], [longest]]) {
          const el = look('looks', parts.looksScreen.looksScreen(t.id, people, { calm: true, onDone: nothing }));
          (el.querySelector('.tabs button:last-child') as HTMLElement).click();
          look('looks, kit', el);
        }
      }
      const wide = 'Wwwwwwwwww';
      for (const call of parts.appeals.CALLS) for (const result of ['right', 'wrongReason', 'noMistake']) {
        const el = parts.appealScreen.appealScreen({ call, seed: 1, words: { batter: wide, last: wide, first: wide, fielder: wide, runner: wide }, onAnswer: () => result, onRule: nothing, onDone: nothing });
        look('appeal', el);
        (el.querySelector('.answers .choice') as HTMLElement).click();
        look('appeal why', el);
        (el.querySelector('.answers .choice') as HTMLElement).click();
        look('appeal result', el);
      }
      const longSquad = team.ourSquad(US);
      for (const c of career.RUNGS) {
        const who = { ...career.newCareer(US, { name: wide, style: 'all', look: 3 }), standing: c.needs, played: 120, mvps: 34 };
        for (let turn = 0; turn < 9; turn++) look('sheet', careerScreens.sheetScreen(who, career.careerSheet(who, longSquad, turn), nothing));
        look('you', careerScreens.youScreen(who, null, { label: 'Back', onDone: nothing, onRestart: nothing, onQuit: nothing }));
        look('you news', careerScreens.youScreen(who, { up: ['power', 'discipline', 'catching'], rung: c, mvp: true }, { label: 'Carry on', onDone: nothing, onRestart: null, onQuit: null }));
        look('restart', careerScreens.restartScreen(who, { onYes: nothing, onNo: nothing }));
        for (const album of [true, false]) look('career hub', seasonScreens.hubScreen(pre, { ...links, onQuit: null, fixture: S.ourFixture(pre), extra: null, you: { label: wide, run: nothing }, album, saved: null }));
      }
      for (let n = 0; n < career.LOOKS; n++) {
        const el = careerScreens.starterScreen(longSquad, n, { onDone: nothing, onBack: nothing, onLook: nothing });
        el.querySelector('input').value = 'Keith';
        el.querySelector('.go').click();
        look('starter', el);
      }
      // Finals night and the medals
      const longNames = [...squad.players].map((p: any) => p.name).sort((a: string, b: string) => b.length - a.length);
      const allMedals = medals.awardIds().map((id: string, i: number) => ({ id, n: 12, names: longNames.slice(0, 1 + (i % 4)) }));
      look('medals', medalScreens.medalsScreen({ number: 12, medals: allMedals }, [11, 12].map((number) => ({ number, competition: 'bluestepCup', stage: 'quarterFinal', won: false })), { label: 'Carry on', onDone: nothing }));
      const final = Match.create(team.ourSquad(US), team.opposition(teams.find((t: any) => t.id !== US).id), 5, { user: 0, stage: 'bluestepCupFinal' });
      final.simulate();
      const cup = (words: string) => medalScreens.cupScreen(final.snapshot(), { won: true, banner: words }, { onDone: nothing, onSkip: nothing });
      look('cup', cup('Second chance winners'));
      const lifted = cup('Second chance winners');
      lifted.querySelector('.go').click();
      look('cup lifted', lifted);
      for (const won of [true, false]) look('banner photo', afterScreens.photoScreen(final.snapshot(), ['Head home', 'How it went'].map((label) => ({ label, run: nothing })), { won, banner: won ? 'Second chance winners' : 'Second chance finalists' }));
      // The daily challenge, whatever it is and however it went
      for (const situation of parts.dailyData.situations) for (const which of ['new', 'halfway', 'did', 'didNot', 'practised']) {
        const daily = { ...parts.daily.dailyFor('2026-09-30'), situation, opponent: teams.find((t: any) => t.name === name).id };
        const result = which === 'new' || which === 'halfway' ? null : { did: which === 'did', went: Array.from({ length: 9 }, (_, i) => i % 2 > 0) };
        look('daily', parts.dailyScreen.dailyScreen({ daily, book: which === 'new' ? null : { day: '2026-09-30', daily, match: null, result, streak: 1234, best: 1234, days: 1234, did: 1234 }, before: 1234, practised: which === 'practised' ? false : undefined, onGo: nothing, onPractise: nothing, onShare: nothing, onBack: nothing }));
      }
      // Backups, with as much in them as there could be
      const most = { team: name, matches: 1234, season: { number: 23, week: 11 }, career: 'Christopher', album: 123, medals: 123, legends: 6, looks: 19, others: [name, name, name] };
      const back = { made: '2026-09-30T12:00:00Z', version: 14, saves: {} };
      for (const onUndo of [undefined, nothing]) for (const news of [undefined, ...Object.values(text.progress.problems) as string[], text.progress.noRoom]) look('progress', parts.progressScreens.progressScreen({ now: most, news, onHomeScreen: nothing, onUndo }));
      for (const empty of [true, false]) look('restore', parts.progressScreens.restoreScreen({ back, theirs: most, now: most, empty }));
      // Around a match
      for (const el of [null, 'park']) for (const note of [null, 'first', 'stepUp']) {
        const screen = screens.tossScreen({ note, opponent: name, difficulty: { id: 'league' }, onDifficulty: nothing, park: el ? undefined : { id: '', name: 'Finsbury Park' }, onPark: el ? nothing : undefined, onDone: nothing, ...(el && { park: { id: 'finsbury-park' } }) });
        look('toss', screen);
        for (let i = 0; i < 30; i++) {
          const copy = screens.tossScreen({ opponent: name, difficulty: { id: 'league' }, onDifficulty: nothing, park: { id: '', name: '' }, onDone: nothing });
          copy.querySelector('.go').click();
          look('toss result', copy);
        }
      }
      for (const opponent of [name, history.rival.name]) for (const user of [0, 1]) {
        const sheets = [team.ourSquad(US), team.opposition(teams.find((t: any) => t.id !== US).id)];
        sheets[1].name = opponent;
        const m = Match.create(sheets[user], sheets[1 - user], 3, { user, stage: 'cupFinal' });
        m.state.line[0] = [36];
        while (m.state.phase === 'atBat') m.simulateAtBat();
        app.close();
        app.hud.showMatch(m);
        app.hud.showEndInnings('asked');
        // Every trait, in pairs, with the longest name at the plate
        app.hud.showNow(`Will Jr to bat. ${text.pressure}`);
        for (const p of [...squad.players, ...squad.legends]) {
          app.hud.showNotice(text.vibes.full);
          app.hud.showTrait(p.id);
          for (const x of window.misfits()) bad.push(`trait ${p.id}: ${x}`);
        }
        for (const x of window.misfits()) bad.push(`scoreboard: ${x}`);
        app.hud.hide();
        look('break', screens.breakScreen({ match: m, changes: [], every: true, onEvery: nothing, onField: nothing, onLineup: nothing, onDone: nothing }));
        look('end innings', screens.endInningsScreen({ match: m, onYes: nothing, onNo: nothing }));
        m.simulate();
        // A match with everything there is to say about it
        for (const e of m.state.log) if (e.half === m.state.user) Object.assign(e, { result: 'homeRun', feet: 212, rating: 'perfect' });
        // Each photo paints a park, so a dozen are enough.
        if (photos++ < 12) for (const buttons of [['Head home', 'How it went'], ['Back', 'Match report']]) look('photo', afterScreens.photoScreen(m.state, buttons.map((label) => ({ label, run: nothing }))));
        for (const [onSing, onHome] of [[undefined, { label: 'Head home', run: nothing }], [nothing, { label: 'Home', run: nothing }], [undefined, undefined]] as const) {
          look('summary', screens.summaryScreen({ match: m, next: { label: 'Play again', run: nothing }, onReport: nothing, onSing, askToSing: !!onSing, onHome }));
          [...document.querySelectorAll<HTMLElement>('.result .choice')].find((b) => b.textContent === text.after.numbers)!.click();
          seen.add('numbers');
          for (const what of window.misfits()) bad.push(`numbers: ${what}`);
        }
      }
      return { bad: [...new Set(bad)], seen: [...seen] };
    });
    console.log(`${width}x${height}: ${seen.length} screens, ${bad.length} problems`);
    expect(bad).toEqual([]);
    // Make sure the cases that went wrong before are really in here.
    const has = (...words: string[]) => expect(seen.some((s) => words.every((w) => s.includes(w))), words.join(' + ')).toBe(true);
    has('hub Quarter-finals', 'Second chance at', 'The Tundra has arrived', 'Win to reach the semi-finals');
    has('results final', 'You had no match this week', 'Second chance');
    has('hub Round', 'You are 1st in League', 'is going brown');
  });
}
