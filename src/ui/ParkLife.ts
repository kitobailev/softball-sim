import type Phaser from 'phaser';
import { matchTuning } from '../sim/config';
import { isCalm } from '../state/settings';
import { parkArt } from './art/parks';
import { BATTING, project, stage, type Camera } from './view';

const life = matchTuning.flow.life;
const hex = (colour: string) => parseInt(colour.slice(1), 16);
const wrap = (v: number, size: number) => ((v % size) + size) % size;

/** Small things going on in the park that have nothing to do with the match. All made up, all a long way off, and still with less movement on. */
export class ParkLife {
  private time = 0;
  private g: Phaser.GameObjects.Graphics;
  private leaves: Phaser.GameObjects.Graphics;
  private cloud: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene) {
    const tex = scene.textures.createCanvas('cloud-shadow', 128, 64)!;
    const c = tex.getContext();
    for (const [x, y, r] of [[40, 34, 26], [66, 28, 28], [90, 36, 24]]) {
      const soft = c.createRadialGradient(x, y, 0, x, y, r);
      soft.addColorStop(0, '#181a2c90');
      soft.addColorStop(1, '#181a2c00');
      c.fillStyle = soft;
      c.fillRect(0, 0, 128, 64);
    }
    tex.refresh();
    this.cloud = scene.add.image(0, 0, 'cloud-shadow').setDepth(0.5).setVisible(false);
    this.g = scene.add.graphics().setDepth(1.5);
    this.leaves = scene.add.graphics().setDepth(1600);
  }
  resize() {
    this.g.setScale(stage.detail);
    this.leaves.setScale(stage.detail);
  }
  advance(dt: number) {
    if (!isCalm()) this.time += dt;
  }
  /** quiet is while there is a ball to watch, when nothing may drift across the front. */
  draw(cam: Camera, venue: string, shown: boolean, quiet: boolean) {
    this.g.clear();
    this.leaves.clear();
    const art = parkArt(venue);
    this.cloud.setVisible(shown && !!art.cover && !isCalm());
    if (!shown) return;
    if (this.cloud.visible) this.drawCloud(cam);
    for (const [i, s] of (art.strollers ?? []).entries()) this.stroll(cam, s, i);
    const branch = art.features.find((f) => f.type === 'overhang');
    if (branch && cam === BATTING && !quiet && !isCalm()) this.fall(branch.colors!.map(hex), branch.side !== 'right');
  }
  private drawCloud(cam: Camera) {
    const { speed, across } = life.cloud;
    const x = wrap(this.time * speed, across * 2) - across;
    const p = project(x, 150, 0, cam);
    this.cloud.setPosition(p.x * stage.detail, p.y * stage.detail).setDisplaySize(170 * p.scale * stage.detail, (cam === BATTING ? 12 : 55) * p.scale * stage.detail).setAlpha(0.5);
  }
  private stroll(cam: Camera, { y, speed, colour, dog, from }: NonNullable<ReturnType<typeof parkArt>['strollers']>[number], n: number) {
    const reach = life.reach;
    const x = wrap(from + this.time * speed, reach * 2) - reach;
    const p = project(x, y, 0, cam);
    const k = p.scale * life.larger;
    if (p.x < -10 || p.x > stage.width + 10) return;
    const { g } = this;
    const stride = Math.sin(this.time * Math.abs(speed) * 1.5 + n) * (isCalm() ? 0 : 0.6);
    const box = (c: number, ax: number, up: number, w: number, h: number) => g.fillStyle(c).fillRect(p.x + ax * k, p.y - up * k, Math.max(0.45, w * k), Math.max(0.45, h * k));
    box(0x2b3041, -0.35 - stride, 2.7, 0.7, 2.7);
    box(0x20242f, -0.2 + stride, 2.7, 0.7, 2.7);
    box(hex(colour), -0.8, 4.8, 1.6, 2.3);
    box(0x6b4a35, -0.45, 5.8, 0.9, 1);
    if (!dog) return;
    // Trots ahead, then waits to be caught up
    const way = Math.sign(speed);
    const ahead = 6 + Math.sin(this.time * 0.35 + n) * 5;
    const trot = isCalm() ? 0 : Math.sin(this.time * 9) * 0.3;
    const at = way * ahead;
    box(hex(dog), at - 1.2, 1.9, 2.4, 0.9);
    box(hex(dog), at + way * 1.3 - 0.4, 2.6, 0.9, 0.9);
    box(hex(dog), at - 1 + trot, 1.1, 0.4, 1.1);
    box(hex(dog), at + 0.7 - trot, 1.1, 0.4, 1.1);
  }
  /** A few leaves come down at the sides, never across the middle where the pitch is. */
  private fall(tones: number[], both: boolean) {
    for (let i = 0; i < life.leaves; i++) {
      const age = wrap(this.time / 9 + i / life.leaves, 1);
      const right = !both || i % 2 === 0;
      const turn = Math.sin(this.time * 1.3 + i * 2.1);
      const edge = stage.width * (0.06 + ((i * 0.37) % 1) * 0.16) + turn * 7;
      const y = 18 + age * (stage.height - 60);
      this.leaves.fillStyle(tones[2 + (i % 3)], Math.min(1, age * 8, (1 - age) * 6)).fillRect(right ? stage.width - edge : edge, y, 1.6, 0.7 + Math.abs(turn) * 0.9);
    }
  }
}
