import type { Career } from '../sim/career';
import { PARKS } from '../sim/config';
import { sectionTest } from '../sim/ruleQuestions';
import { SECTIONS } from '../sim/rulebook';
import { hasPlayed, read, write } from '../state/save';
import { sectionsDone, tickSection } from '../state/rules';
import { change, isCalm, settings } from '../state/settings';
import { moveTo, squad, us } from '../state/team';
import { Coach } from './Coach';
import { Progress } from './Progress';
import { Controls } from '../ui/Controls';
import { h } from '../ui/dom';
import type { FieldScene } from '../ui/FieldScene';
import { sound, type TuneName } from '../ui/Sound';
import { Hud } from '../ui/Hud';
import { looksScreen } from '../ui/looksScreen';
import { quizScreen } from '../ui/afterScreens';
import { ruleMedalScreen, rulesScreen } from '../ui/rulesScreen';
import { howScreen, pauseScreen, settingsScreen, walkScreen } from '../ui/screens';
import { put } from '../ui/seasonWords';
import { teamScreen } from '../ui/teamScreens';
import { stage } from '../ui/view';
import { text } from '../ui/words';

/** Holds the parts every mode shares: the field, the thumb controls, the scoreboard and the screens. */
export class App {
  readonly hud: Hud;
  readonly controls: Controls;
  /** Teaches anyone new as they play. */
  readonly coach: Coach;
  /** Which kind of screen is up. */
  private showing = '';
  private call = h('div', { class: 'call', role: 'status', 'aria-live': 'polite' });
  private rating = h('div', { class: 'rating', role: 'status' });
  private ticker = h('ol', { class: 'ticker', hidden: true });
  readonly progress = new Progress(this);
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
    this.coach = new Coach(scene);
    scene.output = { controls: (mode) => {
      this.controls.show(mode);
      this.coach.watch(scene.now);
    }, clearCall: () => this.say(''), rated: (what) => this.rate(what), cut: () => this.rating.classList.add('aside'), trait: (id) => this.hud.showTrait(id), live: (what) => this.hud.live(what), bases: (runners) => this.hud.showRunners(runners) };
    ui.addEventListener('click', (e) => (e.target as HTMLElement).closest?.('.screen button') && sound.play('tap'));
    ui.append(this.hud.el, this.call, this.rating, this.ticker, this.controls.el, this.coach.el, this.screens);
    addEventListener('notsaved', () => this.warn(text.team.notSaved), { once: true });
    addEventListener('visibilitychange', () => document.hidden && this.pause());
  }

  open(screen: HTMLElement) {
    // Places have a tune. Other screens leave whatever is playing.
    if (screen.dataset.tune) sound.tune(screen.dataset.tune as TuneName);
    // A different page comes in gently. The same one with something changed on it does not blink.
    const kind = [...screen.classList].join();
    if (kind !== this.showing && !isCalm()) screen.classList.add('entering');
    this.showing = kind;
    this.screens.replaceChildren(screen);
    this.doze(getComputedStyle(screen).backgroundColor.startsWith('rgb('));
    screen.querySelector<HTMLElement>('.go')?.focus({ preventScroll: true });
  }
  private dozing = false;
  /** Stops drawing the park while a page covers all of it, which saves a phone's battery. */
  private doze(covered: boolean) {
    const loop = this.scene.game?.loop;
    // The title screen is up before anything is running.
    if (!loop?.started) return void setTimeout(() => this.doze(covered && !!this.showing), 300);
    if (covered === this.dozing || (covered && !loop.running)) return;
    this.dozing = covered;
    if (covered) loop.sleep();
    else loop.wake();
  }
  /** Goes to a park. Shows a short message if it is not painted yet. */
  async atPark(venue: string, ground: string | undefined, then: () => void) {
    const name = PARKS.find((p) => p.id === venue)!.name;
    sound.tune(null);
    this.open(walkScreen(name));
    await this.scene.setPark(venue, ground);
    this.close();
    then();
  }
  /** Opens a screen with a park behind it, as soon as the park is ready. */
  openAt(venue: string, ground: string | undefined, screen: HTMLElement) {
    this.open(screen);
    void this.scene.setPark(venue, ground).then(() => {
      screen.classList.add('scenic');
      if (screen.isConnected) this.doze(false);
    });
  }
  close() {
    this.showing = '';
    this.doze(false);
    this.screens.replaceChildren();
  }

  say(big: string, small = '') {
    this.call.replaceChildren(big, ...(small ? [h('small', {}, small)] : []));
    this.call.classList.remove('low');
    if (!big) return;
    const words = document.createRange();
    words.selectNodeContents(this.call);
    this.call.classList.toggle('low', this.hud.covers(words.getBoundingClientRect()));
  }
  /** Something to know that has nothing to do with the screen it is on. */
  private warn(what: string) {
    const note = h('p', { class: 'warn', role: 'status' }, what);
    note.addEventListener('animationend', () => note.remove());
    this.screens.after(note);
  }
  /** How well a swing was struck, beside the ball and clear of the button. It goes away by itself. */
  private rate(what: Parameters<FieldScene['output']['rated']>[0]) {
    this.rating.replaceChildren();
    this.rating.classList.remove('aside');
    if (!what) return;
    const word = h('p', { class: what.rating }, text.rating[what.rating], what.hint && h('small', {}, text.hint[what.hint]));
    word.addEventListener('animationend', () => word.remove());
    this.rating.style.left = `calc(${Math.round(Math.min(what.x + 10, stage.width - 150))} * var(--u))`;
    this.rating.style.top = `calc(${Math.round(Math.max(68, what.y - 9))} * var(--u))`;
    this.rating.append(word);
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
    this.coach.begin();
    if (!quit) {
      this.scene.stop();
      this.scene.costume = null;
      this.scene.them = null;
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
          onRules: () => this.rules(show),
          onSettings: () => this.settings(show),
          onQuit: quit.run,
        }),
      );
    show();
  }

  /** The rule book, open at one rule if there is one to look up. */
  rules(back: () => void, at?: string, section?: string, news?: string) {
    this.open(rulesScreen({ at, section, news, done: sectionsDone(), onBack: back, onTest: (id) => this.testRules(id, (right) => this.rules(back, undefined, id, right === 3 ? text.rules.passed : put(text.rules.result, { n: `${right}` }))) }));
  }
  /** Three questions on one section. Getting them all right ticks it off, and the last tick wins a medal. */
  testRules(section: string, then: (right: number) => void) {
    const name = SECTIONS.find((s) => s.id === section)!.name;
    this.open(quizScreen(sectionTest(section, Date.now() | 0), (right) => {
      const all = right === 3 && tickSection(section);
      if (!all) return then(right);
      sound.play('win');
      this.open(ruleMedalScreen(() => then(right)));
    }, name));
  }
  /** Looks up what decided a play. The match waits, and carries on from exactly where it was. */
  lookUp(n: string) {
    if (this.screens.childElementCount) return;
    const waiting = this.scene.paused;
    this.scene.paused = true;
    this.rules(() => {
      this.close();
      this.scene.paused = waiting;
    }, n);
  }

  /** atHome is when nothing is being played, so there is a choice of team. */
  settings(back: () => void, atHome = false) {
    const career = read<Career>('career');
    const everyone = () => [...Object.values(squad().players), ...(career?.team === us() ? [career.player] : [])];
    const show = (): void => this.open(settingsScreen({ now: { ...settings(), calm: isCalm() }, onChange: (what) => (change(what), show()), onRules: () => this.rules(show), onLooks: () => this.open(looksScreen(us(), everyone(), { calm: isCalm(), onDone: show })), onTeam: atHome ? () => this.open(teamScreen({ now: us(), hasPlayed, onPick: moveTo, onBack: show })) : undefined, onProgress: atHome ? () => this.progress.open(show) : undefined, onBack: back }));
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
