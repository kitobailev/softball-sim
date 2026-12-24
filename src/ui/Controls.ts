import { h, setText } from './dom';

export interface Choice {
  key: string;
  label: string;
  note: string;
  /** Sets the colour and border style. Never the only signal: the note says the same in words. */
  tone: 'safe' | 'close' | 'risky' | 'plain' | 'target' | 'off';
  /** Already picked, and waiting to happen. */
  chosen?: boolean;
}
export type ControlMode =
  | { kind: 'none' }
  | { kind: 'button'; look: 'swing' | 'bunt' | 'pitch' | 'catch'; label: string; note: string }
  | { kind: 'choices'; layout: 'runners' | 'bases'; choices: Choice[]; catching?: boolean };
export const CATCH = { kind: 'button', look: 'catch', label: 'CATCH', note: 'As the ring closes' } as const;
export interface ControlEvents {
  press(eventTime: number): void;
  release(): void;
  choose(key: string): void;
  drag(dx: number, dy: number): void;
}

/** Everything the thumbs touch during play. The scene says what to show; this turns touches into events. */
export class Controls {
  private label = h('span');
  private note = h('small');
  private button = h('button', { class: 'main', hidden: true }, this.label, this.note);
  private grid = h('div', { class: 'choices', hidden: true });
  private shown = '';
  /** Every finger that is down, so one thumb can aim while the other swings. */
  private fingers = new Map<number, { x: number; y: number }>();
  private hint = h('p', { class: 'hint', hidden: true }, 'Drag here to aim');
  private aimed = 0;
  readonly el = h('div', { class: 'controls' }, this.hint, this.button, this.grid);

  constructor(
    private readonly events: ControlEvents,
    private readonly unit: () => number,
  ) {
    const letGo = () => {
      this.button.classList.remove('down');
      events.release();
    };
    this.button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        this.button.setPointerCapture(e.pointerId);
      } catch {
        /* The pointer has already gone. */
      }
      this.press(e.timeStamp);
      // Sliding the same thumb aims a bunt.
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) this.button.addEventListener(type, letGo);
    addEventListener('blur', letGo);

    addEventListener('pointerdown', (e) => {
      if (!(e.target as HTMLElement).closest('button, .screen')) this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    addEventListener('pointermove', (e) => {
      const d = this.fingers.get(e.pointerId);
      if (!d) return;
      const [dx, dy] = [(e.clientX - d.x) / this.unit(), (e.clientY - d.y) / this.unit()];
      events.drag(dx, dy);
      this.aimed += Math.hypot(dx, dy);
      d.x = e.clientX;
      d.y = e.clientY;
    });
    for (const type of ['pointerup', 'pointercancel'] as const) {
      addEventListener(type, (e) => this.fingers.delete(e.pointerId));
    }

    // Keyboard: space for the main button, arrows to aim, number keys for choices.
    addEventListener('keydown', (e) => {
      if (document.querySelector('.screen')) return;
      const step: Record<string, [number, number]> = { ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] };
      const choice = this.grid.hidden ? null : this.grid.querySelector<HTMLElement>(`[data-number="${e.key}"]`);
      if (step[e.key]) events.drag(...step[e.key]);
      else if (e.key === ' ' && !this.button.hidden) {
        if (!e.repeat) this.press(e.timeStamp);
      } else if (choice) events.choose(choice.dataset.key!);
      else return;
      e.preventDefault();
    });
    addEventListener('keyup', (e) => {
      if (e.key !== ' ' || this.button.hidden || document.querySelector('.screen')) return;
      e.preventDefault();
      letGo();
    });
  }

  private press(eventTime: number) {
    this.button.classList.add('down');
    this.events.press(eventTime);
  }

  show(mode: ControlMode) {
    // While a high ball comes down, the catch and the throw after it are both there to be made.
    const button = mode.kind === 'button' ? mode : mode.kind === 'choices' && mode.catching ? CATCH : null;
    this.button.hidden = !button;
    this.grid.hidden = mode.kind !== 'choices';
    // Goes away for good once they have the idea.
    this.hint.hidden = !(mode.kind === 'button' && mode.look === 'swing' && this.aimed < 150);
    if (button) {
      this.button.dataset.look = button.look;
      setText(this.label, button.label);
      setText(this.note, button.note);
    }
    if (mode.kind !== 'choices') {
      this.shown = '';
      return;
    }
    // Rebuild only when the set of buttons changes, so one is never swapped out under a thumb.
    const keys = mode.layout + mode.choices.map((c) => c.key).join();
    if (keys !== this.shown) {
      this.shown = keys;
      this.grid.dataset.layout = mode.layout;
      this.grid.dataset.count = String(mode.choices.length);
      this.grid.replaceChildren(
        ...mode.choices.map((c, i) => {
          const b = h('button', { 'data-key': c.key, 'data-number': i + 1 }, h('span'), h('small'));
          b.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            this.events.choose(c.key);
          });
          // Screen readers and switch controls send a click with no pointer press.
          b.addEventListener('click', (e) => e.detail === 0 && this.events.choose(c.key));
          return b;
        }),
      );
    }
    mode.choices.forEach((c, i) => {
      const b = this.grid.children[i] as HTMLElement;
      b.dataset.tone = c.tone;
      b.toggleAttribute('data-chosen', !!c.chosen);
      b.setAttribute('aria-disabled', String(c.tone === 'off'));
      setText(b.children[0] as HTMLElement, c.label);
      setText(b.children[1] as HTMLElement, c.note);
    });
  }
}
