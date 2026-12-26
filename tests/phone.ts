import { vi } from 'vitest';

/** What a phone keeps. */
export class Phone {
  constructor(readonly kept = new Map<string, string>(), private readonly room = Infinity) {}
  getItem = (k: string) => this.kept.get(k) ?? null;
  setItem = (k: string, v: string) => {
    if (v.length > this.room) throw new Error('QuotaExceededError');
    this.kept.set(k, v);
  };
  removeItem = (k: string) => void this.kept.delete(k);
  key = (i: number) => [...this.kept.keys()][i] ?? null;
  get length() {
    return this.kept.size;
  }
  all = () => Object.fromEntries(this.kept);
}
/** Puts it in someone's hand, with the game closed. Whatever is imported next is opened afresh. */
export function putIn(phone: Phone) {
  // Object.keys on real storage gives what is kept in it.
  vi.stubGlobal('localStorage', new Proxy(phone, { ownKeys: () => [...phone.kept.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }));
  vi.resetModules();
}
