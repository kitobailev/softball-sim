import type Phaser from 'phaser';
import type { FigureOrder, FigurePicture } from './art/figure';
import FigureWorker from './art/figureWorker?worker';

/** How soon a picture is needed. */
export const enum When { Now, Soon, Later }
/** Two at a time keeps up with a play without taking over a phone. */
const HANDS = Math.min(2, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
/** Megabytes of pictures to keep. The ones not used for longest go first. */
const KEEP = 90;

/** Keeps a picture of everyone in every pose they have needed, and has the rest drawn in the background. */
export class Figures {
  private wanted = new Map<string, { order: () => FigureOrder; when: When }>();
  private busy = new Set<string>();
  private kept = new Map<string, number>();
  private weight = 0;
  private idle: Worker[] = [];

  constructor(private readonly textures: Phaser.Textures.TextureManager, private readonly inUse: () => Set<string>) {
    for (let i = 0; i < HANDS; i++) {
      const worker = new FigureWorker();
      worker.onmessage = ({ data }: MessageEvent<FigurePicture>) => {
        this.keep(data);
        this.idle.push(worker);
        this.next();
      };
      this.idle.push(worker);
    }
  }
  has(key: string) {
    const size = this.kept.get(key);
    if (size === undefined) return false;
    // Moved to the end, as the last one used
    this.kept.delete(key);
    this.kept.set(key, size);
    return true;
  }
  /** Asks for a picture. Returns whether it is ready. */
  want(key: string, when: When, order: () => FigureOrder) {
    if (this.has(key)) return true;
    if (this.busy.has(key)) return false;
    const already = this.wanted.get(key);
    if (already && already.when <= when) return false;
    this.wanted.set(key, { order, when });
    this.next();
    return false;
  }
  /** Any picture that will do until the right one is ready. */
  like(start: string) {
    let found: string | null = null;
    for (const key of this.kept.keys()) if (key.startsWith(start)) found = key;
    return found;
  }
  /** Drops anything asked for that nobody is waiting for any more. */
  forget(from: When = When.Now) {
    for (const [key, { when }] of this.wanted) if (when >= from) this.wanted.delete(key);
  }
  get waiting() {
    return this.wanted.size + this.busy.size;
  }
  private next() {
    while (this.idle.length && this.wanted.size) {
      let pick: string | null = null;
      let best = Infinity;
      for (const [key, { when }] of this.wanted) if (when < best) [pick, best] = [key, when];
      const { order } = this.wanted.get(pick!)!;
      this.wanted.delete(pick!);
      this.busy.add(pick!);
      this.idle.pop()!.postMessage({ ...order(), key: pick! });
    }
  }
  private keep({ key, w, h, data }: FigurePicture) {
    this.busy.delete(key);
    const tex = this.textures.createCanvas(key, w, h)!;
    tex.getContext().putImageData(new ImageData(data, w, h), 0, 0);
    tex.refresh();
    this.kept.set(key, w * h * 4);
    this.weight += w * h * 4;
    if (this.weight < KEEP * 1e6) return;
    const showing = this.inUse();
    for (const [old, size] of this.kept) {
      if (this.weight < KEEP * 0.8e6) break;
      if (showing.has(old) || old === key) continue;
      this.textures.remove(old);
      this.kept.delete(old);
      this.weight -= size;
    }
  }
}
