import type Phaser from 'phaser';
import { matchTuning } from '../sim/config';
import { isCalm } from '../state/settings';
import { project, stage, type Camera } from './view';

const LASTS = matchTuning.flow.moments.word;
/** Colour is never the only sign: the words are different too. */
const COLOURS = { out: '#FFFFFF', safe: '#FFD75E' };
const EDGE = '#20242F';
interface Shout { word: Phaser.GameObjects.Text; x: number; y: number; age: number }

/** Words over the field, where something has just happened. They stay with the place as the camera moves. */
export class Shouts {
  private all: Shout[] = [];
  constructor(private readonly scene: Phaser.Scene) {}
  /** x and y are on the field, in feet. */
  add(what: string, x: number, y: number, tone: keyof typeof COLOURS) {
    const size = Math.round(8.5 * stage.detail);
    const word = this.scene.add.text(0, 0, what, { fontFamily: '"Press Start 2P", monospace', fontSize: `${size}px`, color: COLOURS[tone], stroke: EDGE, strokeThickness: Math.round(2.6 * stage.detail) });
    word.setOrigin(0.5, 1).setDepth(2100).setVisible(false);
    // Two at the same place would hide each other
    const above = this.all.filter((s) => Math.hypot(s.x - x, s.y - y) < 14).length;
    this.all.push({ word, x, y: y + above * 14, age: 0 });
  }
  advance(dt: number) {
    for (const s of this.all) s.age += dt;
    this.all = this.all.filter((s) => s.age < LASTS || void s.word.destroy());
  }
  clear() {
    for (const s of this.all) s.word.destroy();
    this.all = [];
  }
  draw(cam: Camera) {
    const { detail } = stage;
    for (const { word, x, y, age } of this.all) {
      const p = project(x, y, 0, cam);
      const up = 11 * cam.zoom + 10;
      const half = word.width / 2;
      word.setPosition(Math.round(Math.min(stage.width * detail - half, Math.max(half, p.x * detail))), Math.round(Math.min(stage.height - 6, Math.max(44, p.y - up)) * detail));
      // In with a small bounce, then it fades. With less movement it only appears.
      const t = age / 0.14;
      word.setScale(isCalm() || t >= 1 ? 1 : 0.7 + 0.42 * Math.sin((t * Math.PI) / 1.55)).setAlpha(Math.min(1, (LASTS - age) / 0.25)).setVisible(true);
    }
  }
}
