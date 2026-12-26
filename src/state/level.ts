import { difficulty, matchTuning, type Difficulty } from '../sim/config';
import type { Match } from '../sim/match';
import { hasSeason, read, write } from './save';

const { firstDifficulty, defaultDifficulty, stepUp } = matchTuning;
const played = () => read<number>('seen.matches') ?? 0;

/**
 * How hard it is for whoever has this phone. Someone who has never finished a match starts on the gentlest. Anyone who has,
 * or who has a season or a career, keeps what they had. Settled the first time it is asked, so it never changes by itself.
 */
export function chosenLevel(): Difficulty {
  const kept = read<string>('difficulty');
  if (kept) return difficulty(kept);
  const level = difficulty(played() || hasSeason() ? defaultDifficulty : firstDifficulty);
  write('difficulty', level.id);
  return level;
}
export const chooseLevel = (level: Difficulty) => write('difficulty', level.id);

/** Keeps count of the matches played, and of the ones won with plenty to spare on the gentlest level. */
export function countMatch({ state, winner, score }: Match) {
  write('seen.matches', played() + 1);
  const user = state.user!;
  if (state.difficulty === stepUp.from && winner === user && score[user] - score[1 - user] >= stepUp.margin) write('seen.easyWins', (read<number>('seen.easyWins') ?? 0) + 1);
}
/** What to say beside the levels: a word for someone new, or once only, that they look ready for the next one up. */
export function levelNote(): 'first' | 'stepUp' | null {
  if (chosenLevel().id !== stepUp.from) return null;
  if (!played()) return 'first';
  if ((read<number>('seen.easyWins') ?? 0) < stepUp.wins || read('seen.stepUp')) return null;
  write('seen.stepUp', true);
  return 'stepUp';
}
