import { describe, expect, it } from 'vitest';
import data from '../data/karaoke.json';
import reports from '../data/reports.json';
import text from '../data/text.json';
import { answerTo, BAR, chordNotes, karaokeVibes, resultFor, sheetOf, SONGS, Turn, wentDownWell, type Sheet } from '../src/sim/karaoke';
import { pub } from '../src/sim/pub';
import { createRng } from '../src/sim/rng';
import { encore, writeReport } from '../src/sim/report';
import { FORMATS } from '../src/sim/reportStyles';
import { finishKaraoke, newSeason, nextWeek, ourFixture, simulateFixture } from '../src/sim/season';

/** Somebody's go. miss is how often they do nothing, late how far behind they always are and wild how much that varies, in seconds. */
function go(sheet: Sheet, o: { miss?: number; late?: number; wild?: number; improv?: number; hold?: number }, seed = 1) {
  const { miss = 0, late = 0, wild = 0, improv = 4, hold = 1 } = o;
  const rng = createRng(seed);
  const turn = new Turn(sheet);
  const plan: [number, () => void][] = [];
  for (const c of turn.cues) {
    if (rng.next() < miss) continue;
    const off = late + (rng.next() + rng.next() - 1) * wild;
    plan.push([c.at + off, () => turn.press(c.at + off)], [c.at + off + (c.cue === 'hold' ? c.time * hold : 0.08), () => turn.release(c.at + off + (c.cue === 'hold' ? c.time * hold : 0.08))]);
  }
  for (const g of sheet.gaps) for (let i = 0; i < improv; i++) {
    const at = g.at + ((i + 0.3) * (g.answer - g.at)) / (improv + 0.5);
    plan.push([at, () => turn.press(at)]);
  }
  for (let t = 0; t < sheet.end; t += 0.05) plan.push([t, () => void turn.pass(t)]);
  for (const [, run] of plan.sort((a, b) => a[0] - b[0])) run();
  return turn;
}
const average = (o: Parameters<typeof go>[1]) => {
  const all = SONGS.flatMap((s) => Array.from({ length: 40 }, (_, i) => go(sheetOf(s.id), o, i + 1).score));
  return all.reduce((a, b) => a + b, 0) / all.length;
};

describe.each(SONGS.map((s) => [s.title, s.id]))('%s', (_, id) => {
  const sheet = sheetOf(id);
  it('is written out in full', () => {
    for (const part of sheet.song.parts) {
      const bars = part.chords.split(' ').length;
      if (part.name === 'improv') expect(bars).toBe(2);
      else expect(part.sung!.trim().split(/\s+/)).toHaveLength(bars * BAR);
      expect(data.band).toHaveProperty(part.band);
      for (const word of part.sung?.trim().split(/\s+/) ?? []) expect(word).toMatch(/^([A-G]#?\d[!=]?|\.|-)$/);
    }
    for (const { chord } of sheet.bars) for (const note of [...Object.values(chordNotes(chord).bass), ...chordNotes(chord).stab]) expect(note).toMatch(/^[A-G]#?[234]$/);
  });
  it('takes about half a minute, starts gently and builds', () => {
    const cues = sheet.notes.filter((n) => n.cue);
    const played = cues.at(-1)!.at + cues.at(-1)!.time;
    expect(played).toBeGreaterThan(30);
    expect(played).toBeLessThan(45);
    // Time to look round before the first one, and no two close together early on
    expect(cues[0].at).toBeGreaterThan(2.4);
    for (let i = 1; i < data.judging.first.notes; i++) expect(cues[i].at - cues[i - 1].at).toBeGreaterThan(0.8);
    const busy = (from: number, to: number) => cues.filter((n) => n.at >= from && n.at < to).length / (to - from);
    expect(busy(sheet.chorus, sheet.end - BAR * sheet.step)).toBeGreaterThan(busy(cues[0].at, sheet.gaps[0].at) * 1.2);
    expect(cues.some((n) => n.cue === 'hold')).toBe(true);
    expect(sheet.gaps.length).toBeGreaterThan(0);
    // Nobody is ever asked for more than a thumb can do
    for (let i = 1; i < cues.length; i++) expect(cues[i].at - cues[i - 1].at).toBeGreaterThan(0.22);
  });
});

describe('judging', () => {
  it('scores a good, an average and a poor player sensibly', () => {
    const [good, usual, poor, nobody] = [average({ wild: 0.06 }), average({ wild: 0.22, miss: 0.15 }), average({ wild: 0.4, miss: 0.55, improv: 1 }), average({ miss: 1, improv: 0 })];
    console.log({ good, usual, poor, nobody });
    expect(resultFor(good).id).toBe('perfect');
    expect(usual).toBeGreaterThan(0.45);
    expect(usual).toBeLessThan(0.85);
    expect(poor).toBeLessThan(0.35);
    expect(nobody).toBe(0);
    expect(resultFor(0).id).toBe('ok');
  });
  it('learns when the sound is late, up to a quarter of a second', () => {
    for (const late of [0.1, 0.2, 0.25]) expect(average({ late, wild: 0.06 }), `${late}`).toBeGreaterThan(0.85);
    // The first few are found even before it has learned anything
    expect(go(sheetOf(SONGS[0].id), { late: 0.25 }).late).toBeCloseTo(0.25, 1);
  });
  it('is no use hammering the screen', () => {
    for (const { id } of SONGS) for (const every of [0.07, 0.1, 0.13]) {
      const sheet = sheetOf(id);
      const turn = new Turn(sheet);
      for (let t = 0; t < sheet.end; t += every) {
        turn.pass(t);
        turn.press(t);
        turn.release(t + 0.04);
      }
      expect(turn.score, `${id} ${every}`).toBeLessThan(0.65);
    }
  });
  it('gives half for a long one that is only tapped', () => {
    const sheet = sheetOf(SONGS[0].id);
    const hold = sheet.notes.find((n) => n.cue === 'hold')!;
    const turn = new Turn(sheet);
    turn.press(hold.at);
    expect(turn.release(hold.at + 0.05)).toBe(hold);
    expect(turn.judged.get(hold)!.held).toBeLessThan(0.1);
    const kept = new Turn(sheet);
    kept.press(hold.at);
    kept.pass(hold.at + hold.time);
    expect(kept.held).toBeNull();
    expect(kept.judged.get(hold)!.held).toBe(1);
  });
  it('has the crowd help after a couple of misses, until the next good one', () => {
    const sheet = sheetOf(SONGS[0].id);
    const turn = new Turn(sheet);
    turn.pass(turn.cues[2].at - 0.1);
    expect(turn.helped).toBe(true);
    turn.press(turn.cues[2].at);
    expect(turn.helped).toBe(false);
  });
  it('sings back whatever was made up, or something of its own', () => {
    const sheet = sheetOf(SONGS[0].id);
    const [gap] = sheet.gaps;
    const bar = gap.answer - gap.at;
    expect(answerTo([gap.at + 0.1, gap.at + 0.5], gap, sheet.step)).toEqual([gap.at + 0.1 + bar, gap.at + 0.5 + bar].map((x) => expect.closeTo(x, 6)));
    for (const t of answerTo([], gap, sheet.step)) expect(t).toBeLessThan(gap.end);
    expect(answerTo([], gap, sheet.step).length).toBeGreaterThan(2);
  });
});

describe('what it is worth', () => {
  it('always lifts Vibes, by about as much as the quiz', () => {
    const all = data.results.map((_, i) => karaokeVibes(i));
    for (const v of all) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThanOrEqual(pub.quiz.questions * pub.quiz.vibes);
    }
    expect([...all].sort((a, b) => b - a)).toEqual(all);
    expect(data.results.at(-1)!.from).toBe(0);
    const s = newSeason(5);
    nextWeek(s);
    finishKaraoke(s, ourFixture(s)!, 1);
    expect(s.vibes).toBe(50 + all[1]);
    expect(s.evening).toMatchObject({ karaoke: 1, chicken: null });
  });
  it('has something kind to say about every result', () => {
    for (const { id } of data.results) {
      expect(text.karaoke.results).toHaveProperty(id);
      expect(text.karaoke.done).toHaveProperty(id);
    }
  });
  it('is written up when it went well, in reports from before and after', () => {
    const s = newSeason(5);
    nextWeek(s);
    const { state } = simulateFixture(s, ourFixture(s)!);
    const last = (format: string) => writeReport(state, format).blocks.at(-1);
    const before = FORMATS.map((f) => writeReport(state, f.id));
    expect(encore(state)).toEqual([]);
    state.sang = SONGS[1].id;
    FORMATS.forEach((f, i) => {
      expect(last(f.id)).toEqual(encore(state)[0]);
      expect(writeReport(state, f.id).blocks.slice(0, -1)).toEqual(before[i].blocks);
    });
    expect(JSON.stringify(encore(state))).toContain(SONGS[1].title);
    for (const line of reports.lines['karaoke.encore']) expect(line).toContain('{song}');
    expect([0, 1, 2, 3].map(wentDownWell)).toEqual([true, true, false, false]);
  });
});
