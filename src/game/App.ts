import { PARKS } from '../sim/config';
import { read, write } from '../state/save';
import { Controls } from '../ui/Controls';
import { h } from '../ui/dom';
import type { FieldScene } from '../ui/FieldScene';
import { Hud } from '../ui/Hud';
import { howScreen, pauseScreen, walkScreen } from '../ui/screens';
import type { text } from '../ui/words';

/** Holds the parts every mode shares: the field, the thumb controls, the scoreboard and the screens. */
export class App {
  readonly hud: Hud;
  readonly controls: Controls;
  private call = h('div', { class: 'call', role: 'status', 'aria-live': 'polite' });
  private ticker = h('ol', { class: 'ticker', hidden: true });
  private screens = h('div');
  private quit: { label: string; run: () => void } | null = null;

  constructor(
    ui: HTMLElement,
    readonly scene: FieldScene,
    unit: () => number,
  ) {
    this.hud = new Hud(() => this.pause());
    this.controls = new Controls(
      { press: (t) => scene.press(t), release: () => scene.release(), choose: (k) => scene.choose(k), drag: (x, y) => scene.drag(x, y) },
      unit,
    );
    scene.output = { controls: (mode) => this.controls.show(mode), clearCall: () => this.say('') };
    ui.append(this.hud.el, this.call, this.ticker, this.controls.el, this.screens);
    addEventListener('visibilitychange', () => document.hidden && this.pause());
  }

  open(screen: HTMLElement) {
    this.screens.replaceChildren(screen);
    screen.querySelector<HTMLElement>('.go')?.focus({ preventScroll: true });
  }
  /** Goes to a park. Shows a short message if it is not painted yet. */
  async atPark(venue: string, ground: string | undefined, then: () => void) {
    const name = PARKS.find((p) => p.id === venue)!.name;
    this.open(walkScreen(name));
    await this.scene.setPark(venue, ground);
    this.close();
    then();
  }
  close() {
    this.screens.replaceChildren();
  }

  say(big: string, small = '') {
    this.call.replaceChildren(big, ...(small ? [h('small', {}, small)] : []));
  }
  /** Adds a line of quick commentary. */
  tick(line: string) {
    this.ticker.hidden = false;
    this.ticker.append(h('li', {}, line));
    while (this.ticker.children.length > 5) this.ticker.firstElementChild!.remove();
  }
  clearTicker() {
    this.ticker.replaceChildren();
    this.ticker.hidden = true;
  }

  /** While something is being played, pausing offers this way out. */
  playing(quit: { label: string; run: () => void } | null) {
    this.quit = quit;
    if (!quit) {
      this.scene.stop();
      this.hud.hide();
      this.clearTicker();
      this.say('');
    }
  }
  pause() {
    const { quit } = this;
    if (!quit || this.screens.childElementCount) return;
    this.scene.paused = true;
    const show = () =>
      this.open(
        pauseScreen({
          quitLabel: quit.label,
          onResume: () => {
            this.close();
            this.scene.paused = false;
          },
          onHow: () => this.open(howScreen('batting', () => this.open(howScreen('fielding', show)))),
          onQuit: quit.run,
        }),
      );
    show();
  }

  /** Explains a part of the game the first time it comes up. */
  explainOnce(part: keyof typeof text.how, then: () => void) {
    if (read<boolean>(`seen.${part}`)) return then();
    this.scene.paused = true;
    this.open(
      howScreen(part, () => {
        write(`seen.${part}`, true);
        this.close();
        this.scene.paused = false;
        then();
      }),
    );
  }
}
