import data from '../../data/pub.json';
import quiz from '../../data/quiz.json';
import skillData from '../../data/skills.json';
import type { Player, Skills } from './config';
import { editionOf } from './edition';
import { createRng } from './rng';
import type { TeamSheet } from './team';

export const pub = data;
/** Something passed on at the pub, for one person's next match. */
export interface Tip {
  who: string;
  skill: keyof Skills;
  from: string;
}
/** What has been done at the pub after this week's match. Each thing can be done once. */
export interface Evening {
  stage: string;
  tip: boolean;
  /** How many answers were right. */
  quiz: number | null;
  /** Where the person finished. 1 is the winner. */
  chicken: number | null;
  /** How a turn at the karaoke went, as its place in the results, best first. */
  karaoke: number | null;
}
export const newEvening = (stage: string): Evening => ({ stage, tip: false, quiz: null, chicken: null, karaoke: null });

/** A list in any order, always the same one for a seed. */
export const mix = <T,>(list: readonly T[], seed: number) => {
  const rng = createRng(seed);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** Who passes on tips: the veterans, or a few of the squad if none are marked. */
export function mentorsOf(team: TeamSheet): string[] {
  const marked = editionOf(team.id)?.squad.players.filter((p) => p.veteran && team.players[p.id]).map((p) => p.id) ?? [];
  return marked.length ? marked : Object.keys(team.players).sort().slice(0, data.tip.general);
}
/** The two things someone does best. */
export function bestSkills(skills: Skills): (keyof Skills)[] {
  return skillData.skills.map((s) => s.id as keyof Skills).sort((a, b) => skills[b] - skills[a]).slice(0, 2);
}
/** Who has a tip tonight, and who is listening. Legends who have come back pass them on as well. */
export function mentoring(team: TeamSheet, away: string[], seed: number, legends: Player[] = []) {
  const here = [...mentorsOf(team).filter((id) => !away.includes(id)).map((id) => team.players[id]), ...legends];
  if (!here.length) return null;
  const [mentor] = mix(here, seed);
  const pupils = mix(Object.keys(team.players).filter((id) => id !== mentor.id && !away.includes(id)).sort(), seed ^ 0x71).slice(0, data.tip.pupils);
  return { mentor, skills: bestSkills(mentor.skills), pupils };
}

export interface Question {
  ask: string;
  answers: string[];
  right: string;
  /** For one about the rules, the reason and where it is written. */
  why?: string;
  rule?: string;
}
/** A few questions for one evening. None comes round twice until all of them have been asked. */
export function questionsFor(seasonSeed: number, evening: number): Question[] {
  const all = mix(quiz.questions, seasonSeed);
  return Array.from({ length: data.quiz.questions }, (_, i) => {
    const at = evening * data.quiz.questions + i;
    const { ask, answers } = all[at % all.length];
    return { ask, answers: mix(answers, seasonSeed ^ Math.imul(at + 1, 0x9e3779b1)), right: answers[0] };
  });
}

/** Chicken: a cluck goes round the table. Get it wrong and you are out. Seat 0 is the person. */
export class Chicken {
  readonly out: boolean[];
  at: number;
  way: 1 | -1 = 1;
  beat = data.chicken.beat;
  private clucks = 0;
  constructor(
    readonly seats: number,
    private readonly rng: { next(): number },
  ) {
    this.out = Array.from({ length: seats }, () => false);
    // Somewhere across the table, so there is time to see how it goes
    this.at = Math.floor(seats / 2);
  }
  get left() {
    return this.out.filter((x) => !x).length;
  }
  /** Where the person has come, or null while they are still in. */
  get place(): number | null {
    return this.left === 1 && !this.out[0] ? 1 : this.out[0] ? this.placed : null;
  }
  private placed: number | null = null;
  private lose(seat: number) {
    if (seat === 0) this.placed = this.left;
    this.out[seat] = true;
  }
  /** The person clucked when it was not their turn, or did not when it was. */
  slip() {
    this.lose(0);
  }
  /** Ends this cluck. Returns who got it wrong, if anyone, and whether it has changed direction. */
  next(): { lost: number | null; turned: boolean } {
    const { slip, slipMore, turn, faster, fastest } = data.chicken;
    let lost: number | null = null;
    if (this.at !== 0 && this.rng.next() < slip + slipMore * this.clucks) this.lose((lost = this.at));
    this.clucks++;
    const turned = this.left > 2 && this.rng.next() < turn;
    if (turned) this.way = this.way === 1 ? -1 : 1;
    do this.at = (this.at + this.way + this.seats) % this.seats;
    while (this.out[this.at]);
    this.beat = Math.max(fastest, this.beat * faster);
    return { lost, turned };
  }
}
export const chickenVibes = (place: number) => (place === 1 ? data.chicken.vibes.win : place === 2 ? data.chicken.vibes.second : 0);
