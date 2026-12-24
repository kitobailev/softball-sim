import { knowsThemAll } from '../sim/ruleQuestions';
import { read, write } from './save';

/** The sections of the rule book someone has had every question right on. Knowing the rules is theirs, whichever team they play as. */
export const sectionsDone = () => read<string[]>('seen.sections') ?? [];
/** Ticks one off. Returns whether that was the last of them. */
export function tickSection(id: string): boolean {
  const done = sectionsDone();
  if (done.includes(id)) return false;
  write('seen.sections', [...done, id]);
  return knowsThemAll([...done, id]);
}
export const hasRuleBook = () => knowsThemAll(sectionsDone());
