import { h } from './dom';

/** Puts words where they can be pasted from. Throws if it cannot. */
export async function copy(what: string) {
  try {
    await navigator.clipboard.writeText(what);
  } catch {
    // Older phones, and pages opened from a message
    const box = h('textarea', { class: 'spoken', readonly: true });
    box.value = what;
    document.body.append(box);
    box.select();
    const done = document.execCommand('copy');
    box.remove();
    if (!done) throw new Error('Could not copy');
  }
}
