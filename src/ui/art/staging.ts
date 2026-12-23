import { groundAt, matchTuning, PARKS, type Position } from '../../sim/config';
import { kitOf, theirKit } from '../../sim/edition';
import { ourSide } from '../../sim/facts';
import type { LogEntry, MatchState } from '../../sim/match';
import { costumeKit } from '../../sim/prep';
import type { Shot } from '../../sim/shots';
import type { Camera } from '../view';
import { hash } from './paint';
import { BATTER_POSES, lookOf, POSES, type Kit, type Pose } from './people';
import type { Actor, Scene } from './scene';

/** Size of a picture in game pixels, and how many art pixels each is drawn with. */
export const PRINT = { width: 288, height: 162, detail: 3 };
const { height: H } = PRINT;
const QUARTER = Math.PI / 2;
/** Turned by hand: 0 is towards the camera, a quarter turn is to the right of the picture. */
const turn = (pose: Pose, by: number, o: Partial<Pose> = {}): Pose => ({ ...pose, ...o, face: pose.face + by });

/** Someone this many feet from the camera is this big, in pixels to the foot, with their feet this far down the picture. */
function lens(scale: number, foot: number, high: number, away = 19): Camera {
  return { horizon: Math.round(foot - high * scale), focal: scale * away, back: away, height: high, zoom: 1, panX: 0, panY: 0 };
}
/** From behind home, a little above everyone. The whole infield shows. */
const BEHIND: Camera = { horizon: 52, focal: 205, back: 25, height: 11, zoom: 1, panX: 0, panY: 0 };

/** Who is in a picture and what they are doing. Everyone was in the match, and did what they are shown doing. */
export function stageShot(s: MatchState, shot: Shot): Scene {
  const e = s.log[shot.at];
  const us = ourSide(s);
  const ours = costumeKit(s.costume) ?? kitOf(s.teams[us].id);
  const kits = [ours, theirKit(s.teams[1 - us].id, ours)];
  const kit = (side: number): Kit => kits[side === us ? 0 : 1];
  const [bats, fields] = [e.half, 1 - e.half];
  const someone = (side: number, id: string, x: number, y: number, pose: Pose, z = 0): Actor => ({ x, y, z, pose, kit: kit(side), look: lookOf(id) });
  const placed = (p: Position) => s.teams[fields].fielding[p];
  // The same moment always looks the same, and two moments rarely do
  const flip = hash(shot.at, s.log.length) > 0.5 ? 1 : -1;
  const common = { venue: s.venue, ground: groundAt(s.venue, s.ground) };
  switch (shot.type) {
    case 'hit':
    case 'theirHit':
      return shot.frame === 'close' ? { ...common, ...closeHit() } : { ...common, ...wideHit(e) };
    case 'catch': {
      const x = flip * 1.6;
      const others = Object.values(s.teams[fields].fielding).filter((id) => id !== e.fielder);
      return {
        ...common, infield: false, cam: lens(17, H * 0.97, 1.7),
        people: [someone(fields, e.fielder!, x, 0, turn(POSES.reach, -flip * 0.45)), someone(fields, others[shot.at % others.length], -flip * 13, 24, turn(POSES.cheer, flip * 0.3))],
        ball: [x + 0.32, -0.6, 6.95],
      };
    }
    case 'double': {
      const cover = e.fielder === placed('1B') ? placed('P') : placed('1B');
      return {
        ...common, infield: false, cam: lens(11.5, H * 0.95, 3.6),
        people: [someone(fields, e.fielder!, -7.2, 0, turn(POSES.follow, QUARTER * 0.75)), someone(fields, cover, 8.6, 5, turn(POSES.receive, -QUARTER * 0.75)), someone(bats, e.batter, 2.4, 7.5, turn(POSES.run2, QUARTER * 0.8))],
        bases: [{ x: 7.4, y: 5.2 }],
        ball: [0.6, 1.5, 5.6],
      };
    }
    case 'strikeout':
      return {
        ...common, infield: false, cam: lens(19, H * 1.06, 3.9),
        people: [someone(fields, e.pitcher, flip * 1.4, 0, turn(POSES.release, -flip * 0.3)), someone(fields, placed(flip > 0 ? 'SS' : '2B'), -flip * 8.5, 15, turn(POSES.crouch, flip * 0.2))],
        ball: [flip * 1.4 - 0.75, -3, 3.55],
      };
    case 'drop':
      return {
        ...common, infield: false, cam: lens(17, H * 0.93, 2),
        people: [someone(fields, e.fielder!, -flip * 1, 0, turn(POSES.gather, flip * 0.5))],
        ball: [flip * 2.4, -1, 0.2],
      };
    default: {
      // Somebody crossing the plate, with the rest coming out to meet them
      const [first, ...more] = [...e.runs, e.batter];
      const friends = [...new Set([...more, ...s.teams[bats].batting])].filter((id) => id !== first).slice(0, 3);
      return {
        ...common, infield: false, cam: lens(14, H * 0.95, 2.4),
        people: [someone(bats, first, 0, 0, turn(POSES.run4, flip * 0.5)), ...friends.map((id, i) => someone(bats, id, [-9, 8, 13][i], [9, 11, 14][i], turn(POSES.cheer, [0.4, -0.3, -0.5][i])))],
        bases: [{ x: 0, y: -0.6, plate: true }],
      };
    }
  }

  /** From up the line, looking back at whoever hit it. */
  function closeHit(): Pick<Scene, 'cam' | 'infield' | 'people' | 'ball' | 'bases'> {
    const x = 1.2;
    // Just as they meet it, or watching it go
    const meeting = flip > 0;
    return {
      infield: false, cam: lens(17.5, H * 0.99, 3.4),
      people: [someone(bats, e.batter, x, 0, meeting ? turn(BATTER_POSES.hit4, 2.75) : turn(BATTER_POSES.through4, 3.55)), someone(fields, placed('C'), -6.6, 6, turn(POSES.crouch, 0.35))],
      bases: [{ x: -2.4, y: 0.3, plate: true }],
      ball: meeting ? [-3.1, -0.2, 3.45] : [-5.4, -3, 6.3],
    };
  }
  /** From behind home: the ball on its way, everyone going after it, and whoever was on base on the move. */
  function wideHit({ fielder, feet = 150, batter, runs }: LogEntry): Pick<Scene, 'cam' | 'infield' | 'people' | 'ball' | 'bases'> {
    const stand = matchTuning.alignments.find((a) => a.id === (fields === us ? s.field : 'standard')) ?? matchTuning.alignments[0];
    const spots = Object.entries(stand.positions) as [Position, number[]][];
    const chasing = spots.find(([p]) => placed(p) === fielder) ?? spots.find(([p]) => p === (flip > 0 ? 'RC' : 'LC'))!;
    const way = Math.atan2(chasing[1][0], chasing[1][1]);
    const people = spots.map(([p, [x, y]]) => {
      const [dx, dy] = [Math.sin(way) * feet - x, Math.cos(way) * feet - y];
      const goes = Math.hypot(dx, dy) < 90 && y > 70;
      const far = goes ? 0.35 : 0;
      return someone(fields, placed(p), x + dx * far, y + dy * far, goes ? turn(POSES[`run${(shot.at + x + 200) % 10 | 0}` as 'run0'], Math.atan2(dx, -dy)) : turn(p === 'C' ? POSES.receive : POSES.stand, p === 'C' ? Math.PI : Math.atan2(-x, y) * 0.6));
    });
    const side = matchTuning.running.basePath / Math.SQRT2;
    // Whoever scored on it, on the way home. The one who hit it is off to first.
    const home = runs.filter((id) => id !== batter).map((id, i) => {
      const t = [0.45, 0.95, 1.6][i] ?? 1.6;
      return t < 1 ? someone(bats, id, -side * t, side * t, turn(POSES.run1, 0.7)) : someone(bats, id, -side * (2 - t), side * t, turn(POSES.run6, -0.75));
    });
    return { infield: true, cam: BEHIND, people: [...people.filter((p) => p.y > 0 || p.x), ...home, someone(bats, batter, 5, 7, turn(POSES.run3, Math.PI * 0.72))], ball: [Math.sin(way) * 70, Math.cos(way) * 70, 27] };
  }
}
export const parkName = (id: string) => PARKS.find((p) => p.id === id)!.name;
