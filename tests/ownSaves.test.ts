import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import version10 from './saves/version10.json';

/** What a phone keeps. */
class Phone {
  constructor(readonly kept = new Map<string, string>(), private readonly room = Infinity) {}
  getItem = (k: string) => this.kept.get(k) ?? null;
  setItem = (k: string, v: string) => {
    if (v.length > this.room) throw new Error('QuotaExceededError');
    this.kept.set(k, v);
  };
  removeItem = (k: string) => void this.kept.delete(k);
  all = () => Object.fromEntries(this.kept);
}
/** Opens the game afresh on a phone, as changing team does. */
async function open(phone: Phone) {
  // Object.keys on real storage gives what is kept in it.
  const storage = new Proxy(phone, { ownKeys: () => [...phone.kept.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
  vi.stubGlobal('localStorage', storage);
  vi.resetModules();
  return import('../src/state/save');
}
let phone: Phone;
beforeEach(() => (phone = new Phone()));
afterEach(() => vi.unstubAllGlobals());
/** What a save from then looks like now. Careers have since gained calls from the captain, and anyone tagged is now run out. */
const now = (key: string, data: unknown) => (key === 'career' ? { ...(data as object), calls: { seen: [], standing: 0 } } : JSON.parse(JSON.stringify(data).replaceAll('"tagged"', '"runOut"')));
const old = () => new Phone(new Map(Object.entries(version10).map(([k, v]) => [`softball.${k}`, JSON.stringify(v)])));

describe('each team keeps its own saves', () => {
  it('a new phone, and one from before there was a choice, are the Basemakers', async () => {
    expect((await open(phone)).us()).toBe('basemakers');
    expect((await open(old())).us()).toBe('basemakers');
  });
  it('everything saved before there was a choice opens as it was', async () => {
    phone = old();
    const save = await open(phone);
    for (const [key, { data }] of Object.entries(version10)) expect(save.read(key), key).toEqual(now(key, data));
    expect(phone.all()).toEqual(old().all());
  });
  it('changing team and back leaves every single thing as it was', async () => {
    phone = old();
    const before = phone.all();
    (await open(phone)).chooseTeam('the-crabs');
    let save = await open(phone);
    expect(save.us()).toBe('the-crabs');
    const own = Object.keys(version10).filter((k) => !/^(settings|difficulty|venue|field|practice\.pitcher|seen\..+)$/.test(k));
    expect(own.length).toBeGreaterThan(12);
    for (const key of own) {
      expect(save.read(key), key).toBeNull();
      save.write(key, `the Crabs' ${key}`);
    }
    for (const key of save.CAREER_KEYS) save.remove(key);
    save.seasonMatchSave.clear();
    save.write('season', 'mine');
    save.chooseTeam('dt-underdogs');
    save = await open(phone);
    expect(save.read('season')).toBeNull();
    save.write('season', 'theirs');
    save.chooseTeam('basemakers');
    save = await open(phone);
    for (const [key, { data }] of Object.entries(version10)) expect(save.read(key), key).toEqual(now(key, data));
    const after = phone.all();
    for (const [key, value] of Object.entries(before)) expect(after[key], key).toBe(value);
    save.chooseTeam('the-crabs');
    save = await open(phone);
    expect([save.read('season'), save.read('season.album')]).toEqual(['mine', "the Crabs' season.album"]);
  });
  it('settings follow the person, whichever team they have', async () => {
    let save = await open(phone);
    save.write('settings', { music: false });
    save.write('seen.batting', true);
    save.chooseTeam('the-crabs');
    save = await open(phone);
    expect([save.read('settings'), save.read('seen.batting')]).toEqual([{ music: false }, true]);
  });
  it('knows who has played here, and whether anyone has', async () => {
    const save = await open(phone);
    expect(save.isNew()).toBe(true);
    save.chooseTeam('the-crabs');
    expect([save.isNew(), save.hasPlayed('the-crabs'), save.hasPlayed('basemakers')]).toEqual([false, false, false]);
    save.write('season', {});
    expect([save.hasPlayed('the-crabs'), save.hasPlayed('basemakers')]).toEqual([true, false]);
  });
  it('a team nobody has heard of is the Basemakers, and a full phone says so', async () => {
    phone = new Phone(new Map([['softball.team', '{"version":11,"data":"nobody"}']]), 40);
    const save = await open(phone);
    expect(save.us()).toBe('basemakers');
    const said: string[] = [];
    vi.stubGlobal('dispatchEvent', (e: Event) => said.push(e.type));
    save.write('season', 'x'.repeat(100));
    expect(said).toEqual(['notsaved']);
  });
});
