import { mvpOf, ourSide, outName, type Facts } from './facts';
import type { MatchState } from './match';
import type { Arc } from './story';

/** A picture of one moment from a match. What it shows is all here or in the match, and drawing it is somebody else's job. */
export interface Shot {
  type: 'hit' | 'catch' | 'drop' | 'double' | 'strikeout' | 'run' | 'theirHit' | 'team' | 'cup';
  /** Place in the log. The team photo is after everything. */
  at: number;
  frame: 'wide' | 'close' | 'low';
  /** What the caption may say. */
  facts: Facts;
}
/** Placed at the very end. */
export const AFTER = 1e6;

/** Two or three moments worth a picture: what decided it, something of ours that went well, and everyone together. */
export function choosePictures(s: MatchState, arc: Arc): Shot[] {
  const us = ourSide(s);
  const name = (id: string) => (s.teams[us].players[id] ?? s.teams[1 - us].players[id]).name;
  type Found = Shot & { weight: number; who: string };
  const found = s.log.flatMap((e, at): Found[] => {
    const feet: Facts = e.feet ? { feet: e.feet } : {};
    const settled = arc.decider?.at === at;
    if (e.half === us) {
      if (!e.runs.length || !e.feet || !['single', 'double', 'triple', 'homeRun'].includes(e.result)) return [];
      const facts: Facts = { who: name(e.batter), ...feet, [e.result === 'homeRun' ? 'beamer' : 'ordinary']: true, hit: e.result, ...(e.runs.length > 1 && { brought: e.runs.length }) };
      return [{ type: 'hit', at, frame: 'close', facts, who: e.batter, weight: e.runs.length * 3 + (e.result === 'homeRun' ? 4 : 0) + (settled ? 8 : 0) }];
    }
    if (e.result === 'strikeout') return [{ type: 'strikeout', at, frame: 'close', facts: { who: name(e.pitcher), other: outName(e.batter, name) }, who: e.pitcher, weight: 2 }];
    if (!e.fielder || !e.outs.length) return [];
    const facts: Facts = { who: name(e.fielder), other: outName(e.batter, name), ...feet };
    const end = at === s.log.length - 1 ? 3 : 0;
    if (e.outs.length > 1) return [{ type: 'double', at, frame: 'wide', facts, who: e.fielder, weight: 9 + end }];
    return e.result === 'caught' ? [{ type: 'catch', at, frame: 'low', facts, who: e.fielder, weight: 4 + (e.feet ?? 0) / 35 + end }] : [];
  });
  const order = [...found].sort((a, b) => b.weight - a.weight || a.at - b.at);
  // One of ours batting and one of ours in the field, by different people if it can be done.
  const lead = order.find((x) => x.at === arc.decider?.at) ?? order[0];
  const other = lead && (order.find((x) => x.type !== lead.type && x.who !== lead.who) ?? order.find((x) => x.who !== lead.who));
  const team: Shot = { type: 'team', at: AFTER, frame: 'wide', facts: mvpOf(s, us) ? { mvp: name(mvpOf(s, us)!) } : {} };
  // If they were the ones who settled it, that is part of the story too, and nobody wants a team photo afterwards.
  const theirs = arc.decider && s.log[arc.decider.at];
  const settled: Shot[] = theirs && theirs.half !== us && theirs.feet && ['single', 'double', 'triple', 'homeRun'].includes(theirs.result) ? [{ type: 'theirHit', at: arc.decider!.at, frame: 'wide', facts: { who: name(theirs.batter), feet: theirs.feet, [theirs.result === 'homeRun' ? 'beamer' : 'ordinary']: true, ...(theirs.runs.length > 1 && { brought: theirs.runs.length }) } }] : [];
  const lost = s.line[us].reduce((a, b) => a + b, 0) < s.line[1 - us].reduce((a, b) => a + b, 0);
  const ours = [lead, other].filter((x) => !!x).map(({ weight, who, ...shot }): Shot => shot);
  // Not every big hit is taken from the same place
  if (ours[0]?.type === 'hit' && ours[0].at % 3 === 0 && !settled.length) ours[0].frame = 'wide';
  return [...ours, ...(lost && settled.length ? settled : [team])];
}
