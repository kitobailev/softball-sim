import data from '../../data/kits.json';

export interface Shirt {
  body: string;
  pinstripe: string;
  sleeves: string;
  shoulders: string;
}
export type Colour = keyof typeof data.palette;
/** A kit by the names of its colours: the shirt, its sleeves, and any pinstripe. */
export interface Colours {
  shirt: Colour;
  sleeves: Colour;
  stripe?: Colour;
}
export const PALETTE = data.palette as Record<Colour, string>;
/** Grass is green, so shirts are not. */
export const SHIRTS = (Object.keys(PALETTE) as Colour[]).filter((c) => !data.sleevesOnly.includes(c));
export const madeOf = ({ shirt, sleeves, stripe }: Colours): Shirt => ({ body: PALETTE[shirt], pinstripe: PALETTE[stripe ?? shirt], sleeves: PALETTE[sleeves], shoulders: PALETTE[sleeves] });
export const coloursOf = (team: string) => ((data.teams as Record<string, Colours>)[team] ?? data.others) as Colours;

/** Colours somebody has chosen for a team of their own on this phone. */
let chosen: { team: string; colours: Colours } | null = null;
/** Null goes back to the colours in the data. Anything that is not in the palette is left out. */
export function dressIn(team: string, colours: Colours | null) {
  const fits = !!colours && SHIRTS.includes(colours.shirt) && [colours.sleeves, colours.stripe ?? colours.shirt].every((c) => c in PALETTE);
  chosen = fits ? { team, colours } : null;
}
export const wornBy = (team: string) => (chosen?.team === team ? chosen.colours : coloursOf(team));

type Three = [number, number, number];
const linear = (hex: string) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as Three;
const times = (m: readonly number[][], v: Three) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as Three;
/** How colours look to people who see red, green or blue differently, at full strength (Machado and others, 2009), and to everyone else. */
const EYES = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
];
function lab(rgb: Three): Three {
  const [x, y, z] = times([[0.4124 / 0.9505, 0.3576 / 0.9505, 0.1805 / 0.9505], [0.2126, 0.7152, 0.0722], [0.0193 / 1.089, 0.1192 / 1.089, 0.9505 / 1.089]], rgb).map((v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * Math.max(0, v) + 16 / 116));
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** How far apart two colours look, to whoever finds them closest. */
export function apart(a: string, b: string) {
  const [p, q] = [linear(a), linear(b)];
  return Math.min(...EYES.map((eye) => {
    const [m, n] = [lab(times(eye, p)), lab(times(eye, q))];
    return Math.hypot(m[0] - n[0], m[1] - n[1], m[2] - n[2]);
  }));
}
/** Whether two sides can be told apart at a glance. From above, that is down to their shirts. */
export const clear = (a: Shirt, b: Shirt) => apart(a.body, b.body) >= data.clear;

/** What the other side wears against us: their own kit, or a change of shirt if it is too much like ours. */
export function changeFor(theirs: Shirt, ours: Shirt): Shirt {
  const spare = data.change.map((shirt) => ({ ...theirs, body: PALETTE[shirt as Colour], pinstripe: PALETTE[shirt as Colour] }));
  return [theirs, ...spare].find((k) => clear(k, ours)) ?? spare.sort((a, b) => apart(b.body, ours.body) - apart(a.body, ours.body))[0];
}
