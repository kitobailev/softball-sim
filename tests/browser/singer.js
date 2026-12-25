/** Someone at the karaoke. miss is how often they do nothing, late and wild how far off they are in seconds, and improv how many taps they put in each open bar. */
window.singer = (o) => {
  const { miss = 0, late = 0, wild = 0, improv = 4, seed = 7 } = o;
  let n = seed;
  const dice = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const { play, turn } = softball.parts.karaokeScreens.onStage;
  const el = () => document.querySelector('.singing');
  const fire = (type, at) => {
    const e = new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1 });
    Object.defineProperty(e, 'timeStamp', { value: at });
    (type === 'pointerdown' ? el() : window)?.dispatchEvent(e);
  };
  const plan = [];
  for (const c of turn.cues) {
    if (dice() < miss) continue;
    const off = late + (dice() + dice() - 1) * wild;
    plan.push([c.at + off, 'pointerdown'], [c.at + (c.cue === 'hold' ? c.time - 0.05 : 0.08) + off, 'pointerup']);
  }
  for (const g of play.sheet.gaps) for (let i = 0; i < improv; i++) {
    const at = g.at + ((i + 0.3) * (g.answer - g.at)) / (improv + 0.5);
    plan.push([at, 'pointerdown'], [at + 0.07, 'pointerup']);
  }
  plan.sort((a, b) => a[0] - b[0]);
  // Marked with the moment it was meant for, as a real touch is, however slowly the page is running
  const go = setInterval(() => {
    while (plan.length && play.running && play.now() >= plan[0][0]) {
      const [at, type] = plan.shift();
      fire(type, performance.now() - (play.now() - at) * 1000);
    }
    if (!plan.length || !el()) clearInterval(go);
  }, 8);
};
