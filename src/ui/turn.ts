import { h } from './dom';

type Lockable = ScreenOrientation & { lock?(to: 'landscape'): Promise<void> };
const touch = matchMedia('(pointer: coarse)');

/** Android can hide the browser's bars and turn the picture. iPhones cannot, so they are not offered it. */
export const canFillScreen = () => touch.matches && document.fullscreenEnabled && !document.fullscreenElement;
export async function fillScreen() {
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await (screen.orientation as Lockable).lock?.('landscape');
  } catch {
    /* Refused, so carry on in the browser window. */
  }
}

/** Covers everything while the phone is upright. */
export function turnScreen(onUpright: () => void) {
  const upright = matchMedia('(orientation: portrait)');
  const el = h('div', { class: 'turn', role: 'alert' });
  const show = () => {
    el.hidden = !upright.matches;
    if (!upright.matches) return;
    el.replaceChildren(h('i', { class: 'phone' }), h('p', {}, 'Turn your phone sideways'), ...(canFillScreen() ? [h('button', { class: 'go', onclick: () => void fillScreen() }, 'Turn it for me')] : []));
    onUpright();
  };
  upright.addEventListener('change', show);
  show();
  return el;
}
