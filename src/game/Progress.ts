import { asFile, canUndo, contents, pack, restore, savesHere, undo, unpack } from '../state/backup';
import { read, write } from '../state/save';
import { matchTuning } from '../sim/config';
import { copy } from '../ui/copy';
import { canInstall, install, isApple, isInstalled, isPhone, keepSaves } from '../ui/phone';
import { arrivedScreen, homeScreenScreen, pasteScreen, problem, progressScreen, restoreScreen, type Say } from '../ui/progressScreens';
import { handOver } from '../ui/reportImage';
import { text } from '../ui/words';
import type { App } from './App';

const words = text.progress;
/** Keeping what someone has done safe, and taking it from one place to another. */
export class Progress {
  /** Made ready beforehand, as an iPhone only lets a tap copy or share what is there already. */
  private code: string | null = null;
  constructor(private readonly app: App) {}

  private ready() {
    this.code = null;
    void pack().then((code) => (this.code = code), () => {});
  }
  private copyIt = (say: Say) => {
    if (!this.code) return say(words.wait);
    copy(this.code).then(() => say(words.copied), () => say(words.notCopied));
  };
  private save = (say: Say) => {
    if (!this.code) return say(words.wait);
    const now = new Date();
    const day = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const name = `${text.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-backup-${now.toLocaleDateString('en-CA')}.txt`;
    // An iPhone's share menu can put it in Files. Everything else is better at simply saving it.
    handOver(new File([asFile(this.code, day)], name, { type: 'text/plain' }), isApple()).then((how) => say(how === 'cancelled' ? words.note : how === 'saved' ? words.saved : words.shared), () => say(words.notSaved));
  };

  open = (back: () => void, news?: string): void => {
    this.ready();
    const again = () => this.open(back);
    this.app.open(progressScreen({
      now: contents(savesHere()),
      news,
      onSave: this.save,
      onCopy: this.copyIt,
      onFile: (file, say) => void file.text().then((what) => this.bring(what, again, say), () => say(words.problems.damaged)),
      onPaste: (say) => this.paste(again, say),
      onHomeScreen: isInstalled() || !isPhone() ? undefined : () => this.homeScreen(again),
      onUndo: canUndo() ? () => void undo().then((done) => (done ? location.reload() : this.open(back, words.problems.damaged))) : undefined,
      onBack: back,
    }));
  };
  private async paste(back: () => void, say: Say) {
    let what: string;
    try {
      what = await navigator.clipboard.readText();
    } catch {
      return this.app.open(pasteScreen({ onDone: (typed) => void this.bring(typed, back, (x) => this.open(back, x)), onBack: back }));
    }
    await this.bring(what, back, say);
  }
  /** Looks at a backup and shows what is in it. Nothing changes until they say yes. */
  private async bring(what: string, back: () => void, say: Say) {
    const found = await unpack(what);
    if (typeof found === 'string') return say(problem(found));
    const here = savesHere();
    this.app.open(restoreScreen({
      back: found,
      theirs: contents(found.saves),
      now: contents(here),
      empty: !Object.keys(here).some((k) => !k.startsWith('seen.')),
      onNo: back,
      onYes: () => void restore(found).then((done) => (done ? location.reload() : this.open(back, words.noRoom)), () => this.open(back, words.noRoom)),
    }));
  }
  private homeScreen(back: () => void) {
    this.ready();
    this.app.open(homeScreenScreen({
      carry: isApple() && Object.keys(savesHere()).some((k) => !k.startsWith('seen.')),
      onCopy: this.copyIt,
      onAdd: canInstall() ? () => void install().then(back, back) : undefined,
      onDone: back,
    }));
  }

  /**
   * On the way to the title. Asks the browser to look after what is saved, and once only has something to say: how to
   * bring progress to an iPhone's home screen, or how to put the game there. Returns whether it did.
   */
  greet(then: () => void): boolean {
    const played = read<number>('seen.matches') ?? 0;
    if (played) void keepSaves({ get: () => !!read('seen.keepSaves'), set: () => write('seen.keepSaves', true) });
    if (isInstalled()) {
      if (!isApple() || Object.keys(savesHere()).length) return false;
      this.app.open(arrivedScreen({ onPaste: (say) => void this.paste(() => this.greet(then) || then(), say), onFresh: () => (write('seen.arrived', true), then()) }));
      return true;
    }
    if (!isPhone() || played < matchTuning.homeScreenAfter || read('seen.homeScreen')) return false;
    write('seen.homeScreen', true);
    this.homeScreen(then);
    return true;
  }
}
