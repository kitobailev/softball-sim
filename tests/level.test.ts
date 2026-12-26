import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { matchTuning } from '../src/sim/config';
import type { Match } from '../src/sim/match';
import { Phone, putIn } from './phone';

const open = (phone: Phone) => {
  putIn(phone);
  return import('../src/state/level');
};
const holding = (what: Record<string, unknown>) => new Phone(new Map(Object.entries(what).map(([k, data]) => [`softball.${k}`, JSON.stringify({ version: 14, data })])));
const over = (us: number, them: number, difficulty = 'friendly') => ({ state: { user: 0, difficulty }, winner: us > them ? 0 : us < them ? 1 : null, score: [us, them] }) as unknown as Match;
const { margin, wins } = matchTuning.stepUp;

let phone: Phone;
beforeEach(() => (phone = new Phone()));
afterEach(() => vi.unstubAllGlobals());

describe('how hard it is to start with', () => {
  it('is Friendly for someone who has never finished a match, and stays there once they have', async () => {
    let level = await open(phone);
    expect(level.levelNote()).toBe('first');
    expect(level.chosenLevel().id).toBe('friendly');
    level.countMatch(over(3, 9));
    level = await open(phone);
    expect(level.chosenLevel().id).toBe('friendly');
    expect(level.levelNote()).toBe(null);
  });
  it('stays Friendly through a first season or career', async () => {
    (await open(phone)).chosenLevel();
    phone.setItem('softball.season', '{"version":14,"data":{}}');
    expect((await open(phone)).chosenLevel().id).toBe('friendly');
  });
  it('is still League for anyone who had finished a match, or has a season or a career, for any team', async () => {
    for (const had of [{ 'seen.matches': 1 }, { season: {} }, { career: {} }, { 'season.albums': [] }, { 'team.the-crabs.season': {} }]) {
      const level = await open(holding(had));
      expect(level.chosenLevel().id, JSON.stringify(had)).toBe('league');
      expect(level.levelNote()).toBe(null);
    }
  });
  it('is whatever they chose, if they chose', async () => {
    for (const id of ['friendly', 'league', 'finals']) for (const had of [{}, { 'seen.matches': 4 }]) expect((await open(holding({ difficulty: id, ...had }))).chosenLevel().id).toBe(id);
  });
});

describe('suggesting League', () => {
  it('comes once, after enough comfortable wins on Friendly', async () => {
    const level = await open(phone);
    level.chosenLevel();
    for (const m of [over(margin + 4, 5), over(3, 3), over(0, 20), over(20, 0, 'league')]) level.countMatch(m);
    expect(level.levelNote()).toBe(null);
    for (let i = 0; i < wins; i++) {
      expect(level.levelNote()).toBe(null);
      level.countMatch(over(margin + 5, 5));
    }
    expect(level.levelNote()).toBe('stepUp');
    expect(level.levelNote()).toBe(null);
    expect(level.chosenLevel().id).toBe('friendly');
  });
  it('is never made to someone who has already moved up', async () => {
    const level = await open(holding({ difficulty: 'league', 'seen.matches': 9, 'seen.easyWins': 9 }));
    expect(level.levelNote()).toBe(null);
  });
});
