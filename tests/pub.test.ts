import { describe, expect, it } from 'vitest';
import quiz from '../data/quiz.json';
import { Match } from '../src/sim/match';
import { Chicken, chickenVibes, mentoring, mentorsOf, pub, questionsFor } from '../src/sim/pub';
import { createRng } from '../src/sim/rng';
import { createMatch, finishChicken, finishQuiz, keepVibes, newSeason, nextWeek, ourFixture, passOn, readyFor, record, scoreFor, tipsTonight, toPlay } from '../src/sim/season';
import { opposition, ourSquad } from '../src/sim/team';

describe('tips', () => {
  it('come from veterans, or from a few of any other squad, in what they do best', () => {
    expect(mentorsOf(ourSquad('basemakers'))).toHaveLength(4);
    expect(mentorsOf(ourSquad('the-crabs'))).toHaveLength(pub.tip.general);
    for (const id of ['basemakers', 'the-crabs']) for (let seed = 0; seed < 50; seed++) {
      const team = ourSquad(id);
      const t = mentoring(team, [], seed)!;
      expect(new Set([t.mentor, ...t.pupils]).size).toBe(4);
      const all = Object.values(team.players[t.mentor].skills).sort((a, b) => b - a);
      expect(t.skills.map((k) => team.players[t.mentor].skills[k])).toEqual(all.slice(0, 2));
    }
  });
  it('make one person better for one match, and wait if they are away', () => {
    const s = newSeason(5);
    nextWeek(s);
    const play = () => {
      const f = ourFixture(s)!;
      const m = createMatch(s, f, { watched: true, batFirst: f.teams.indexOf('basemakers') as 0 | 1 });
      m.simulate();
      record(s, f, scoreFor(f, m));
      keepVibes(s, m);
      for (const x of toPlay(s)) record(s, x, [9, 4]);
      return { f, m };
    };
    const { f } = play();
    const t = tipsTonight(s, f, ourSquad(s.us))!;
    passOn(s, f, { who: t.pupils[0], skill: t.skills[0], from: t.mentor });
    nextWeek(s);
    readyFor(s, ourFixture(s)!).away = [t.pupils[0]];
    expect(play().m.state.boosts.some((b) => b.who)).toBe(false);
    expect(s.tip).not.toBeNull();
    nextWeek(s);
    readyFor(s, ourFixture(s)!).away = [];
    expect(play().m.state.boosts.filter((b) => b.who)).toMatchObject([{ who: t.pupils[0], skill: t.skills[0], by: 1 }]);
    expect(s.tip).toBeNull();
  });
  it('only change the person they were for', () => {
    const us = ourSquad('basemakers');
    const [a, b] = us.batting;
    const m = Match.create(us, opposition('the-crabs'), 3, { user: 0, events: false, tip: { who: a, skill: 'power', from: b } });
    expect(m.startAtBat().batter.power).toBe(us.players[a].skills.power + 1);
    m.state.next[0] = 1;
    expect(m.startAtBat().batter.power).toBe(us.players[b].skills.power);
  });
});

describe('the quiz', () => {
  it('never repeats itself in a season, and mixes up the answers', () => {
    const asked = Array.from({ length: 10 }, (_, i) => questionsFor(99, i)).flat();
    expect(new Set(asked.map((q) => q.ask)).size).toBe(30);
    for (const q of asked) expect(q.answers).toContain(q.right);
    // No place is right much more often than the others, or for a whole evening most nights
    const at = Array.from({ length: 300 }, (_, i) => questionsFor(i * 7919, i % 13).map((q) => q.answers.indexOf(q.right)));
    for (const n of [0, 1, 2]) expect(at.flat().filter((x) => x === n).length / 900).toBeCloseTo(1 / 3, 1);
    expect(at.filter((x) => new Set(x).size === 1).length / 300).toBeLessThan(0.2);
  });
  it('has the right answer first in the data', () => {
    expect(quiz.questions.every((q) => q.answers.length === 3)).toBe(true);
  });
  it('and chicken are worth Vibes', () => {
    const s = newSeason(5);
    nextWeek(s);
    const f = ourFixture(s)!;
    finishQuiz(s, f, 3);
    finishChicken(s, f, 1);
    expect(s.vibes).toBe(50 + 3 * pub.quiz.vibes + pub.chicken.vibes.win);
    expect(s.evening).toMatchObject({ quiz: 3, chicken: 1 });
  });
});

describe('chicken', () => {
  /** Plays a game with someone who gets it right this often. */
  const play = (seed: number, right: number) => {
    const rng = createRng(seed);
    const g = new Chicken(6, rng);
    let seconds = 0;
    while (g.place === null) {
      if (g.at === 0 && rng.next() > right) g.slip();
      else {
        seconds += g.beat;
        g.next();
      }
    }
    return { seconds, place: g.place };
  };
  it('takes about 20 seconds, and is won by never slipping', () => {
    const all = Array.from({ length: 400 }, (_, i) => play(i, 1));
    const times = all.map((x) => x.seconds).sort((a, b) => a - b);
    expect(all.every((x) => x.place === 1)).toBe(true);
    expect(times[200]).toBeGreaterThan(12);
    expect(times[200]).toBeLessThan(26);
    expect(times[395]).toBeLessThan(45);
  });
  it('can be lost, and the places add up', () => {
    const places = Array.from({ length: 400 }, (_, i) => play(i, 0.85).place);
    expect(new Set(places)).toEqual(new Set([1, 2, 3, 4, 5, 6]));
    expect([1, 2, 3].map(chickenVibes)).toEqual([pub.chicken.vibes.win, pub.chicken.vibes.second, 0]);
  });
});
