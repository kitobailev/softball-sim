// A stand-in for a person, run inside the page. It watches the game through ?debug, but acts only
// through the same buttons and drags a thumb would use. Frames are stepped by hand, so a full
// match takes seconds and does not depend on how fast the computer is.
window.makePerson = (is) => {
  const { game, scene, match } = window.softball;
  // How good they are. timing is seconds and aim is feet, from one end of the spread to the other. chase is the share of bad pitches swung at.
  // release is how far apart their letting go is, in seconds, around the middle of the gold. edges is the share of pitches they aim near the edge of the plate, and tempts the share they aim just off it with two strikes.
  const how = { timing: 0.3, aim: 0.7, chase: 0.3, catching: 0.5, catches: true, sends: true, release: 0.2, edges: 0, tempts: 0, seed: 12345, paintEvery: 60, ...is };
  const seen = {};
  const count = (what) => (seen[what] = (seen[what] ?? 0) + 1);
  let now = performance.now();
  let pressed = false;
  let frame = 0;
  const rand = (() => {
    let a = how.seed;
    return () => ((a = (a * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  })();
  // Its own dice, so that choosing where to pitch never changes how they bat.
  const pick = (() => {
    let a = how.seed * 31 + 7;
    return () => ((a = (a * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  })();
  /** Where they mean to pitch, in feet from the middle of the plate. */
  const target = () => {
    const [kind, side] = [pick(), pick() < 0.5 ? -1 : 1];
    if (scene.view.atBat.count.strikes === 2 && kind < how.tempts) return side * 1.1;
    return kind < how.edges ? side * 0.62 : 0;
  };
  const goldAt = () => {
    const { apex, period } = window.softball.parts.tuning.pitch.meter;
    const [lo, hi] = scene.gold;
    return (((lo + hi) / 2 - apex[0]) / (apex[1] - apex[0])) * period;
  };
  const send = (el, type, x = 0, y = 0) => {
    const e = new PointerEvent(type, { pointerId: 9, bubbles: true, cancelable: true, clientX: x, clientY: y });
    Object.defineProperty(e, 'timeStamp', { value: now });
    el.dispatchEvent(e);
  };
  const main = () => document.querySelector('.main');
  const press = () => { send(main(), 'pointerdown'); pressed = true; };
  const release = () => { send(main(), 'pointerup'); pressed = false; };
  const dragTo = (x, h) => {
    const unit = document.getElementById('stage').clientWidth / window.softball.stage.width;
    const k = (215 / 14) * unit;
    const field = document.getElementById('field');
    send(field, 'pointerdown', 100, 300);
    send(field, 'pointermove', 100 + (x - scene.aim.x) * k, 300 - (h - scene.aim.h) * k);
    send(field, 'pointerup');
  };

  let pitch = null, tapAt = 0, letGoAt = 0, play = null, catchAt = 0, sent = 0;
  function act() {
    const look = main().hidden ? null : main().dataset.look;
    if (scene.phase === 'flight' && scene.view.role === 'bat') {
      if (pitch !== scene.pitch) {
        pitch = scene.pitch;
        tapAt = pitch.strike || rand() < how.chase ? pitch.duration - 0.05 + (rand() - 0.5) * how.timing : Infinity;
        dragTo(pitch.x + (rand() - 0.5) * how.aim, pitch.h + (rand() - 0.5) * how.aim);
      }
      if (scene.clock >= tapAt && !pressed) { count('swing'); press(); release(); tapAt = Infinity; }
    } else if (look === 'pitch') {
      if (!pressed) {
        count('pitch');
        press();
        letGoAt = scene.clock + goldAt() + (rand() - 0.5) * how.release;
        const x = target();
        if (x) send(main(), 'pointermove', (x / window.softball.parts.tuning.pitch.meter.aim.slide) * (215 / 14) * (document.getElementById('stage').clientWidth / window.softball.stage.width), 0);
      }
      else if (scene.clock >= letGoAt) release();
    } else if (scene.phase === 'play') {
      if (play !== scene.play) { play = scene.play; catchAt = play.meetTime + (rand() - 0.5) * how.catching; sent = 0; }
      const buttons = [...document.querySelectorAll('.choices:not([hidden]) button')];
      if (look === 'catch' && how.catches && play.t >= catchAt) { count('catch tap'); press(); release(); catchAt = Infinity; }
      else if (buttons.length && scene.view.role === 'pitch') {
        const target = buttons.find((b) => b.dataset.tone === 'target');
        if (target && !sent) { count('throw'); sent = 1; send(target, 'pointerdown'); }
      } else if (how.sends && buttons.length && sent < 1 && play.t > 1) {
        const go = buttons.find((b) => !['risky', 'off'].includes(b.dataset.tone));
        if (go) { count(`send: ${go.dataset.tone}`); sent++; send(go, 'pointerdown'); }
      }
    }
    const next = document.querySelector('.screen .go');
    if (next && !document.querySelector('.summary')) { count('screen'); next.click(); }
  }

  /** Plays for up to this many seconds of game time, or until `until` is true. */
  return {
    seen,
    playFor(seconds, until = () => false) {
      game.loop.sleep();
      let t = 0;
      for (; t < seconds; t += 1 / 60) {
        now += 1000 / 60;
        // Every frame runs in full, but only some are painted. Painting is slow without a graphics card.
        if (frame++ % how.paintEvery === 0) game.step(now, 1000 / 60);
        else scene.update(now);
        // Checked before acting, so a new screen can be looked at before it is dismissed.
        if (until()) break;
        act();
      }
      return t;
    },
    /** Plays along at real speed, for as long as the page is open. Used for watching and timing the game as a person has it. */
    live(each = () => {}) {
      const step = (t) => {
        now = t;
        act();
        each(t);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    finished: () => !!document.querySelector('.summary'),
    score: () => match()?.score,
  };
};
window.person = window.makePerson(window.personIs);
