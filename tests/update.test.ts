import { describe, expect, it } from 'vitest';
import { Updates, type Outside } from '../src/update';

function site(o: Partial<Outside> = {}) {
  const kept = new Map<string, string>();
  const s = { reloads: 0, time: 0, version: 'two' as string | null, looks: 0 };
  const outside: Outside = {
    newer: async () => (s.looks++, s.version),
    fetched: async () => true,
    reload: () => void s.reloads++,
    tried: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) },
    now: () => s.time,
    ...o,
  };
  return { s, outside, kept };
}
const settle = () => new Promise((r) => setTimeout(r));
const up = { isConnected: true };

describe('a newer version', () => {
  it('is swapped in on the title screen', async () => {
    const { s, outside } = site();
    new Updates(outside).atTitle(up);
    await settle();
    expect(s.reloads).toBe(1);
  });
  it('waits for the title screen if something is under way', async () => {
    const { s, outside } = site();
    const u = new Updates(outside);
    const title = { isConnected: true };
    s.version = null;
    u.atTitle(title);
    await settle();
    title.isConnected = false;
    [s.version, s.time] = ['two', 1e6];
    await u.look();
    expect(s.reloads).toBe(0);
    u.atTitle(up);
    expect(s.reloads).toBe(1);
  });
  it('waits if something was started while it was downloading', async () => {
    let done = (_: boolean) => {};
    const { s, outside } = site({ fetched: () => new Promise((r) => (done = r)) });
    const title = { isConnected: true };
    new Updates(outside).atTitle(title);
    await settle();
    title.isConnected = false;
    done(true);
    await settle();
    expect(s.reloads).toBe(0);
  });
  it('is only tried once, so it never goes round and round', async () => {
    const { s, outside } = site();
    for (let i = 0; i < 5; i++) {
      new Updates(outside).atTitle(up);
      await settle();
    }
    expect(s.reloads).toBe(1);
    s.version = 'three';
    new Updates(outside).atTitle(up);
    await settle();
    expect(s.reloads).toBe(2);
  });
  it('changes nothing with no signal, half a download, or nowhere to save', async () => {
    const cases = [site({ newer: () => Promise.reject(new Error('offline')) }), site({ fetched: async () => false }), site({ tried: { getItem: () => null, setItem: () => { throw new Error('full'); } } }), site()];
    for (const [i, { s, outside }] of cases.entries()) {
      const u = new Updates(outside);
      u.stuck = i === 3;
      u.atTitle(up);
      await settle();
      expect(s.reloads).toBe(0);
    }
  });
  it('is not looked for more than once a minute', async () => {
    const { s, outside } = site();
    s.version = null;
    const u = new Updates(outside);
    for (s.time = 0; s.time < 59_000; s.time += 10_000) await u.look();
    expect(s.looks).toBe(1);
    s.time = 61_000;
    await u.look();
    expect(s.looks).toBe(2);
  });
});
