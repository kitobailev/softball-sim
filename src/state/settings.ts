import { read, write } from './save';

/** Choices about the game itself. calm is less movement: null follows whatever the phone is set to. */
export interface Settings {
  effects: boolean;
  music: boolean;
  calm: boolean | null;
  /** Fields every batter by hand, instead of only the key moments. */
  everyBatter: boolean;
  /** Now and then the umpire makes a call to think about. */
  appeals: boolean;
}
const usual: Settings = { effects: true, music: true, calm: null, everyBatter: false, appeals: true };
let current: Settings | null = null;
export const settings = (): Settings => (current ??= { ...usual, ...read<Settings>('settings') });
export function change(what: Partial<Settings>) {
  current = { ...settings(), ...what };
  write('settings', current);
  dispatchEvent(new Event('settingschange'));
}
const phone = matchMedia('(prefers-reduced-motion: reduce)');
export const isCalm = () => settings().calm ?? phone.matches;
