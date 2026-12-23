import type { Ground } from '../../sim/config';
import { project, stage, type Camera } from '../view';
import { Body, type Vec } from './body';
import { lightFrom } from './figure';
import { warm } from './group';
import { ramp, rgb, type Brush } from './paint';
import { paintPark, parkArt } from './parks';
import { personInto, type Kit, type Look, type Pose } from './people';

/** Someone in a picture, and where they stand: feet across, and feet away from home plate. */
export interface Actor { x: number; y: number; /** Off the ground. */ z?: number; pose: Pose; kit: Kit; look: Look }
/** One moment, staged for the camera. Plain data, so it can be painted anywhere. */
export interface Scene {
  venue: string;
  ground: Ground;
  cam: Camera;
  /** The real infield, as seen from behind home. Without it there is only grass, and any base has to be put there. */
  infield: boolean;
  people: Actor[];
  ball?: Vec;
  /** Bases to add, where they are. */
  bases?: { x: number; y: number; plate?: boolean }[];
}

/** Paints a scene the size of the stage. */
export function paintScene(o: Scene): Brush {
  const { cam } = o;
  const { detail } = stage;
  const b = paintPark(cam, detail, o.venue, o.ground, null, o.infield);
  const light = lightFrom(parkArt(o.venue).sun.x);
  for (const { x, y, plate } of o.bases ?? []) {
    const p = (dx: number, dy: number, down = 0): [number, number] => {
      const q = project(x + dx, y + dy, 0, cam);
      return [q.x, q.y + down * q.scale];
    };
    const shape = (down: number) => (plate ? [p(-0.72, 0.7, down), p(0.72, 0.7, down), p(0.72, -0.1, down), p(0, -0.8, down), p(-0.72, -0.1, down)] : [p(-0.75, 0.75, down), p(0.75, 0.75, down), p(0.75, -0.75, down), p(-0.75, -0.75, down)]);
    b.shape(rgb('#8F7F69'), shape(0.09));
    b.shape(rgb('#FFFAF0'), shape(plate ? 0 : -0.06));
  }
  const drawn = [...o.people].sort((p, q) => q.y - p.y).map((who) => {
    const at = project(who.x, who.y, 0, cam);
    const body = new Body(at.scale * detail);
    personInto(body, who.pose, who.kit, who.look, { at: [0, 0, who.z ?? 0] });
    return { body, at, tip: Math.max(-0.1, Math.min(0.5, (cam.height - 3) / (who.y + cam.back))) };
  });
  // Every shadow first, so that none falls over somebody
  for (const { body, at } of drawn) body.ground(b, at.x, at.y, at.scale, light, Math.max(0.03, cam.height / (cam.focal / at.scale)), 0.5);
  for (const { body, at, tip } of drawn) body.paint(b, at.x, at.y, at.scale, light, tip);
  if (o.ball) {
    const [x, y, z] = o.ball;
    const p = project(x, y, z, cam);
    const r = Math.max(1.3, 0.2 * p.scale);
    b.limb(ramp('#E9E86A'), p.x, p.y, r, p.x, p.y, r);
    if (r > 2) b.line(rgb('#B8382E'), p.x - r * 0.35, p.y - r * 0.6, p.x - r * 0.25, p.y + r * 0.6, Math.max(0.4, r * 0.14));
  }
  warm(b, 0.8);
  return b;
}
