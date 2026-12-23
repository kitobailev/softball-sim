export interface Rng {
  next(): number;
  range(min: number, max: number): number;
  gauss(sd: number): number;
  /** Save this, and pass it to createRng, to carry on from exactly the same point. */
  state(): number;
}

/** Seeded generator (mulberry32), so any match can be replayed exactly. */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + (max - min) * next(),
    gauss: (sd) => sd * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()),
    state: () => a,
  };
}
/** The same list in an order of its own, always the same one for the same seed. */
export function shuffled<T>(list: T[], seed: number) {
  const rng = createRng(seed);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
