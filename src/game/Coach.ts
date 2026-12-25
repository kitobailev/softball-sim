import { read, write } from '../state/save';
import { h } from '../ui/dom';
import type { FieldScene } from '../ui/FieldScene';
import { text, type Role } from '../ui/words';

type Now = NonNullable<FieldScene['lesson']>;
export type LessonId = 'aim' | 'swing' | 'more' | 'run' | 'pitch' | 'release' | 'catch' | 'throw';
interface Lesson {
  id: LessonId;
  /** When it is worth saying. */
  when(now: Now): boolean;
  /** When they have got it. */
  done(now: Now): boolean;
  /** The pitcher waits for them, but only for this many seconds. Then it goes away, unless brief says it stays longer. */
  waits?: number;
  /** Goes away by itself after this many seconds. */
  brief?: number;
  middle?: boolean;
}
const LESSONS: Record<Role, Lesson[]> = {
  bat: [
    { id: 'aim', when: (n) => n.phase === 'ready', done: (n) => n.aimed, waits: 7 },
    { id: 'swing', when: (n) => n.phase === 'ready' || n.phase === 'flight', done: (n) => n.swung, waits: 1.6, brief: 9 },
    { id: 'more', when: (n) => n.phase === 'ready', done: () => false, brief: 4 },
    { id: 'run', when: (n) => n.phase === 'play', done: (n) => n.sent, brief: 6, middle: true },
  ],
  pitch: [
    { id: 'pitch', when: (n) => n.phase === 'ready', done: (n) => n.holding },
    { id: 'release', when: (n) => n.phase === 'ready', done: (n) => n.phase === 'flight' },
    { id: 'catch', when: (n) => n.phase === 'play' && n.catching, done: (n) => !n.catching, middle: true },
    { id: 'throw', when: (n) => n.phase === 'play' && !n.catching, done: (n) => n.chosen !== null, brief: 7, middle: true },
  ],
};
/** What counts as having been taught each side of the game, so that whoever knows it already is left alone. */
const SEEN: Record<Role, string> = { bat: 'seen.batting', pitch: 'seen.fielding' };
/** Lessons about plays that may not come up for a while do not hold up the rest. */
const NEEDED: LessonId[] = ['aim', 'swing', 'pitch', 'release'];

/** Teaches by doing: one line at a time, next to the thumb it is about, and gone as soon as they have done it. */
export class Coach {
  private words = h('p');
  readonly el = h('div', { class: 'lesson', role: 'status', hidden: true }, this.words, h('button', { 'aria-label': text.lessons.skipAll, onclick: () => this.skip() }, text.lessons.skip));
  private now: { lesson: Lesson; age: number } | null = null;
  private last = 0;
  /** Kept to hand, as it is asked for on every frame. */
  private learnt: Record<Role, Set<string> | null> = { bat: null, pitch: null };

  constructor(private readonly scene: FieldScene) {}

  /** Lessons they have had. A side of the game somebody already knows has none left. */
  private had(role: Role) {
    return (this.learnt[role] ??= new Set(read<boolean>(SEEN[role]) ? LESSONS[role].map((l) => l.id) : (read<string[]>(`seen.lessons.${role}`) ?? [])));
  }
  private finish(role: Role, id: LessonId) {
    const had = this.had(role).add(id);
    write(`seen.lessons.${role}`, [...had]);
    if (LESSONS[role].every((l) => had.has(l.id))) this.graduate(role);
  }
  private graduate(role: Role) {
    write(SEEN[role], true);
    // Aiming was one of the lessons, so the tip for people who learnt before there was any is not for them.
    if (role === 'pitch') write('seen.aiming', true);
  }
  private skip() {
    const role = this.scene.lesson?.role;
    this.show(null);
    if (!role) return;
    LESSONS[role].forEach((l) => this.had(role).add(l.id));
    this.graduate(role);
  }
  /** Reads again what has been learnt, such as when a match begins. */
  begin() {
    this.learnt = { bat: null, pitch: null };
    this.show(null);
  }
  /** Called on every frame. */
  watch(time: number) {
    const dt = Math.min(0.1, Math.max(0, (time - this.last) / 1000));
    this.last = time;
    const now = this.scene.lesson;
    if (!now || this.scene.paused) {
      if (!now) this.show(null);
      return;
    }
    const lessons = LESSONS[now.role];
    const had = this.had(now.role);
    if (this.now) {
      this.now.age += dt * this.scene.speed;
      const { lesson, age } = this.now;
      if (!lessons.includes(lesson)) return this.show(null);
      const enough = lesson.brief ?? lesson.waits;
      // Said once is enough. Nobody is held up over the same thing twice.
      if (lesson.done(now) || (enough && age > enough)) {
        this.finish(now.role, lesson.id);
        this.show(null);
      } else if (!lesson.when(now)) this.show(null);
      else this.scene.hold = !!lesson.waits && age < lesson.waits;
      return;
    }
    if (had.size === lessons.length) return;
    // In order, except for what depends on the play
    const ready = (l: Lesson) => !had.has(l.id) && l.when(now) && !l.done(now) && (NEEDED.includes(l.id) ? lessons.slice(0, lessons.indexOf(l)).every((b) => had.has(b.id) || !NEEDED.includes(b.id)) : l.middle || NEEDED.every((id) => !lessons.some((b) => b.id === id) || had.has(id)));
    const next = lessons.find(ready);
    // The runners' buttons have to be there before they are worth mentioning.
    if (!next || (next.id === 'run' && !document.querySelector('.choices[data-layout=runners]:not([hidden])')) || (next.id === 'throw' && !document.querySelector('.choices[data-layout=bases]:not([hidden])'))) return;
    this.show(next);
  }
  private show(lesson: Lesson | null) {
    if (!lesson && !this.now) return;
    this.now = lesson && { lesson, age: 0 };
    this.scene.hold = !!lesson?.waits;
    this.el.hidden = !lesson;
    if (!lesson) return;
    this.el.classList.toggle('middle', !!lesson.middle);
    const [what, how] = text.lessons[lesson.id];
    this.words.replaceChildren(h('b', {}, what), how);
  }
}
