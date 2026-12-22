import type Phaser from 'phaser';
import { hash } from './art/paint';
import { project, stage, type Camera } from './view';

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; colour: number }
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Dust, sparks and confetti. Dust lives on the field, in feet. Confetti falls down the screen. */
export class Effects {
  private dust: Bit[] = [];
  private confetti: Bit[] = [];
  private seed = 0;
  private rand = () => hash(++this.seed, 17);

  puff(x: number, y: number, colour: number, count = 1, force = 1) {
    if (calm.matches) return;
    for (let i = 0; i < count; i++)
      this.dust.push({ x, y, z: 0.2, vx: (this.rand() - 0.5) * 7 * force, vy: (this.rand() - 0.5) * 5 * force, vz: (1 + this.rand() * 4) * force, age: 0, life: 0.35 + this.rand() * 0.35, size: 0.5 + this.rand() * 0.7, colour });
  }
  party(colours: number[]) {
    if (calm.matches) return;
    for (let i = 0; i < 90; i++)
      this.confetti.push({ x: this.rand() * stage.width, y: -this.rand() * 70, z: 0, vx: (this.rand() - 0.5) * 26, vy: 45 + this.rand() * 55, vz: this.rand() * 9, age: 0, life: 4, size: 1.5 + this.rand() * 1.5, colour: colours[i % colours.length] });
  }
  clear() {
    this.dust = [];
    this.confetti = [];
  }
  advance(dt: number) {
    for (const list of [this.dust, this.confetti]) for (const b of list) {
      b.age += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (list === this.dust) b.z = Math.max(0, b.z + (b.vz -= 7 * dt) * dt);
    }
    this.dust = this.dust.filter((b) => b.age < b.life);
    this.confetti = this.confetti.filter((b) => b.y < stage.height + 5);
  }
  draw(g: Phaser.GameObjects.Graphics, cam: Camera) {
    for (const b of this.dust) {
      const p = project(b.x, b.y, b.z, cam);
      const r = Math.max(0.6, b.size * p.scale * (0.6 + b.age / b.life));
      g.fillStyle(b.colour, 0.7 * (1 - b.age / b.life)).fillRect(p.x - r / 2, p.y - r / 2, r, r);
    }
    for (const b of this.confetti) {
      const turn = Math.abs(Math.sin(b.age * b.vz + b.x));
      g.fillStyle(b.colour, 1).fillRect(b.x, b.y, b.size, Math.max(0.5, b.size * turn));
    }
  }
}
export const isCalm = () => calm.matches;
