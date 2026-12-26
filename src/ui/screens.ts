import { matchTuning, PARKS, POSITIONS, rules, tuning, type Difficulty, type Player } from '../sim/config';
import type { Rating } from '../sim/contact';
import type { Choice, GameEvent, Outcome } from '../sim/events';
import type { Match } from '../sim/match';
import { invite, type Legend } from '../sim/legends';
import { positionOf, substitute, swapBatting, swapFielding, type Substitution, type TeamSheet } from '../sim/team';
import { vibesAtEnd, vibesData } from '../sim/vibes';
import { editionName } from '../sim/edition';
import { teamBy } from '../sim/teams';
import { isMadeUp, us } from '../state/team';
import { backdrop, officeSpots, teamFace } from './art/places';
import { h } from './dom';
import { pubTune } from './pubTonight';
import type { TuneName } from './Sound';
import { canFillScreen, fillScreen } from './turn';
import { speakersButton } from './tavern';
import { waiting } from './waiting';
import { skillList, text } from './words';

export const screen = (name: string, ...children: Parameters<typeof h>[2][]) => h('section', { class: `screen ${name}` }, ...children);
/** A screen set somewhere with its own tune. */
export function placed(tune: TuneName, ...rest: Parameters<typeof screen>) {
  const el = screen(...rest);
  el.dataset.tune = tune === 'pub' ? pubTune() : tune;
  return el;
}
export const col = (...children: Parameters<typeof h>[2][]) => h('div', { class: 'col' }, ...children);
export const big = (label: string, onclick: () => void) => h('button', { class: 'go', onclick }, label);
export const small = (label: string, onclick: () => void) => h('button', { class: 'choice', onclick }, label);

function hiddenBases({ bases, onBase }: { bases: Record<string, string>; onBase(base: string): boolean }): HTMLElement[] {
  type Name = keyof ReturnType<typeof officeSpots>;
  const pc = (share: number) => `${(share * 100).toFixed(2)}%`;
  return Object.entries(bases).map(([base, name]) => {
    const el = h('div', { class: 'find', 'data-base': base, 'aria-hidden': 'true' });
    const put = () => {
      const { left, top, width, height } = officeSpots()[name as Name];
      Object.assign(el.style, { left: pc(left), top: pc(top), width: pc(width), height: pc(height) });
    };
    put();
    const again = () => (el.isConnected ? put() : removeEventListener('stagechange', again));
    addEventListener('stagechange', again);
    el.addEventListener('pointerdown', () => {
      if (!onBase(base)) return;
      el.replaceChildren(...officeSpots()[name as Name].glints.map(([x, y]) => {
        const glint = h('i', { style: `left: ${pc(x)}; top: ${pc(y)}` });
        glint.addEventListener('animationend', () => glint.remove());
        return glint;
      }));
    });
    return el;
  });
}

export function homeScreen(o: { resume: string | null; onResume(): void; onMatch(): void; onSeason(): void; onCareer(): void; onPractice(): void; onSettings(): void; daily: { state: 'new' | 'halfway' | 'done'; onOpen(): void }; /** Things in the picture that answer to a tap, by the base each stands for. There is nothing to see until one does. */ secret?: { bases: Record<string, string>; onBase(base: string): boolean } }) {
  const words = text.daily;
  const { state, onOpen } = o.daily;
  const daily = (name: string) => h('button', { class: `choice today ${state}`, 'aria-label': `${words.title}, ${words.state[state]}`, onclick: onOpen }, name, h('small', {}, words.state[state]));
  return placed('office',
    'home split front',
    backdrop('home'),
    waiting(),
    ...(o.secret ? hiddenBases(o.secret) : []),
    h('div', { class: 'title' }, h('h1', {}, text.title), h('p', {}, editionName(us()) ?? teamBy(us())!.name)),
    col(
      o.resume && h('div', { class: 'card' }, h('p', {}, o.resume), big('Carry on', o.onResume)),
      ...(o.resume ? [h('div', { class: 'pair' }, small('New match', o.onMatch), daily(words.short))] : [big('Play a match', o.onMatch), daily(words.title)]),
      h('div', { class: 'pair three' }, small('Season', o.onSeason), small(text.career.name, o.onCareer), small('Practice', o.onPractice)),
      h('div', { class: canFillScreen() ? 'pair' : 'pair one' }, small('Settings', o.onSettings), canFillScreen() && small('Full screen', fillScreen)),
    ),
  );
}

export function howScreen(part: keyof typeof text.how, onDone: () => void) {
  return screen(
    'how',
    h('h1', {}, text.howTitles[part]),
    h('div', { class: 'tips' }, ...text.how[part].map(([a, b]) => h('p', {}, h('b', {}, a), ` ${b}`))),
    big(part === 'batting' ? 'Next' : 'Got it', onDone),
  );
}

export function radios<T extends { id: string; name: string }>(label: string, cls: string, list: T[], chosen: T, onPick: (item: T) => void) {
  const group = h('div', { class: cls, role: 'radiogroup', 'aria-label': label });
  const draw = (current: T) => {
    group.replaceChildren(
      ...list.map((item) =>
        h('button', { class: 'choice', role: 'radio', 'aria-checked': String(item.id === current.id), onclick: () => { draw(item); onPick(item); } }, item.name),
      ),
    );
  };
  draw(chosen);
  return group;
}

export type PitcherPreset = (typeof tuning.pitchers)[number];
export function practiceScreen(o: { players: Player[]; player: Player; pitcher: PitcherPreset; onStart(player: Player, pitcher: PitcherPreset): void; onBack(): void }) {
  let { player, pitcher } = o;
  const about = h('div', { class: 'card' });
  const describe = () => about.replaceChildren(skillList(player, ['power', 'contact', 'discipline', 'speed'], true), h('p', { class: 'blurb' }, pitcher.blurb));
  describe();
  return screen(
    'practice split',
    col(h('h1', {}, 'Who is batting?'), radios('Who is batting?', 'squad', o.players, player, (p) => { player = p; describe(); })),
    col(
      about,
      h('h2', {}, 'Who is pitching?'),
      radios('Who is pitching?', 'pitchers', tuning.pitchers, pitcher, (p) => { pitcher = p; describe(); }),
      h('div', { class: 'pair' }, small('Back', o.onBack), big('Bat', () => o.onStart(player, pitcher))),
    ),
  );
}

/**
 * Tap one player, then another. Before a match that swaps their batting slots or positions.
 * Between innings the batting order is fixed, so it swaps positions or brings someone on.
 */
export function lineupScreen(o: { team: TeamSheet; during: boolean; /** Legends who could join in for this match. */ guests?: Legend[]; onDone(): void }) {
  const { team, during } = o;
  let mode: 'batting' | 'fielding' = during ? 'fielding' : 'batting';
  let picked: string | null = null;
  const body = h('div', { class: 'lineup' });
  const about = h('div', { class: 'card' });
  const guests = o.guests ?? [];
  const tabs = h('div', { class: guests.length ? 'pair three' : 'pair' });
  let guest = 0;
  const spot = !guests.length ? null : h('button', { class: 'choice spot', onclick: () => {
    guest = (guest + 1) % (guests.length + 1);
    const who = guests[guest - 1] ?? null;
    invite(team, who);
    picked = who?.id ?? null;
    draw();
  } });

  const tap = (id: string) => {
    if (picked === null || picked === id) picked = picked === id ? null : id;
    else {
      const playing = [picked, id].map((x) => team.batting.includes(x));
      if (playing[0] !== playing[1]) substitute(team, playing[0] ? id : picked, playing[0] ? picked : id);
      else if (playing[0]) (mode === 'batting' ? swapBatting : swapFielding)(team, picked, id);
      // Changing the line-up by hand overrides anything planned for these players.
      const changed = [picked, id];
      if (playing[0] !== playing[1]) team.planned = team.planned.filter((p) => !changed.includes(p.on) && !changed.includes(p.off));
      picked = null;
    }
    draw();
  };
  const person = (id: string, prefix: string) =>
    h('button', { class: 'person', 'aria-pressed': String(id === picked), onclick: () => tap(id) }, prefix && h('small', {}, prefix), team.players[id].name);

  const draw = () => {
    const rows =
      mode === 'batting'
        ? team.batting.map((id, i) => person(id, `${i + 1}`))
        : POSITIONS.map((pos) => person(team.fielding[pos], pos));
    body.replaceChildren(h('div', { class: 'list' }, ...rows), h('div', { class: 'list bench' }, ...team.bench.map((id) => person(id, ''))));
    if (!during) {
      tabs.replaceChildren(
        ...(['batting', 'fielding'] as const).map((m) =>
          h('button', { class: 'choice', 'aria-pressed': String(m === mode), onclick: () => { mode = m; draw(); } }, m === 'batting' ? 'Batting' : 'Fielding'),
        ),
        ...(spot ? [spot] : []),
      );
    }
    if (spot) spot.replaceChildren(text.legends.guest, h('small', {}, guests[guest - 1]?.name ?? text.legends.nobody));
    if (picked) {
      const p = team.players[picked];
      const where = positionOf(team, picked);
      about.replaceChildren(
        h('p', {}, h('b', {}, p.name), ` ${where ? rules.positions[where] : guests[guest - 1]?.id === picked ? text.legends.place : 'On the bench'}`),
        skillList(p, ['power', 'contact', 'discipline', 'speed', 'catching', 'throwing', 'pitching'], false),
      );
    } else about.replaceChildren(h('p', {}, 'Tap a player to see their skills. Tap another to swap them.'));
  };
  draw();
  return screen('roster split', col(h('h1', {}, during ? 'Change line-up' : 'Your line-up'), body), col(!during && tabs, about, big(during ? 'Done' : 'To the toss', o.onDone)));
}

export type Park = (typeof PARKS)[number];
export function walkScreen(park: string) {
  return screen('walk', h('h1', {}, `Walking to ${park}`));
}

export function tossScreen(o: { opponent: string; difficulty: Difficulty; onDifficulty(d: Difficulty): void; /** Something to say about the levels. */ note?: keyof typeof text.levels | null; park: Park; /** Left out when the match has to be at this park. */ onPark?(p: Park): void; onDone(userBatsFirst: boolean): void }) {
  const el = screen('toss');
  const call = (heads: boolean) => {
    const landed = Math.random() < 0.5;
    const won = landed === heads;
    const side = landed ? 'Heads' : 'Tails';
    if (won) {
      el.replaceChildren(h('div', { class: 'card' }, h('h1', {}, `${side}! You win the toss`), h('p', {}, 'Bat or field first?'), h('div', { class: 'pair' }, big('Bat', () => o.onDone(true)), big('Field', () => o.onDone(false)))));
    } else {
      const theyBat = Math.random() < 0.5;
      el.replaceChildren(h('div', { class: 'card' }, h('h1', {}, `${side}. They win the toss`), h('p', {}, `${o.opponent} will ${theyBat ? 'bat' : 'field'} first.`), big('Play ball', () => o.onDone(!theyBat))));
    }
  };
  el.append(
    h('div', { class: 'split' },
      col(h('h1', {}, 'Coin toss'), h('p', {}, `v ${o.opponent}`), ...(o.onPark ? [h('p', {}, 'Where?'), radios('Where?', 'places', PARKS, o.park, o.onPark)] : [h('p', {}, o.park.name)])),
      col(
        h('p', {}, 'How hard?'),
        radios('How hard?', 'levels', matchTuning.difficulties, o.difficulty, o.onDifficulty),
        o.note && h('p', { class: 'hint' }, text.levels[o.note]),
        h('p', {}, 'Your call'),
        h('div', { class: 'pair' }, big('Heads', () => call(true)), big('Tails', () => call(false))),
      ),
    ),
  );
  return el;
}

const ordinal = (n: number) => `${n}${['st', 'nd', 'rd'][n - 1] ?? 'th'}`;

/** The most innings that fit on a small phone. After that, a long match shows the latest ones. */
const INNINGS_SHOWN = 6;
/** Each name has a row to itself, so long names and big innings both fit. */
function lineScore(match: Match) {
  const { teams, line, inning } = match.state;
  const last = Math.max(match.innings, inning);
  const from = Math.max(0, last - INNINGS_SHOWN);
  const innings = Array.from({ length: last - from }, (_, i) => from + i);
  const total = (text: string, tag: 'th' | 'td') => h(tag, tag === 'th' ? { scope: 'col' } : { class: 'total' }, text);
  return h(
    'table',
    { class: 'line score' },
    h('tr', {}, ...innings.map((i) => h('th', { scope: 'col' }, `${i + 1}`)), total('R', 'th')),
    ...teams.flatMap((team, t) => [
      h('tr', { class: 'name' }, h('th', { scope: 'rowgroup', colspan: `${innings.length + 1}` }, team.name)),
      h('tr', {}, ...innings.map((i) => h('td', {}, `${line[t][i] ?? '-'}`)), total(`${match.score[t]}`, 'td')),
    ]),
  );
}

/** Well ahead, the captain can choose to stop batting. */
export function endInningsScreen(o: { match: Match; onYes(): void; onNo(): void }) {
  const { match } = o;
  const [ours, theirs] = [match.score[match.state.half], match.score[1 - match.state.half]];
  const words = text.endInnings;
  const put = (line: string) => line.replace('{lead}', `${ours - theirs}`).replace('{opponent}', match.fielding.name).replace('{batter}', match.batter.name);
  return screen('paused ask scenic', h('div', { class: 'card' }, h('h1', {}, words.title), h('p', {}, put(words.lead)), h('p', {}, put(match.state.inning < match.innings ? words.next : words.last))), h('div', { class: 'pair' }, small(words.no, o.onNo), big(words.yes, o.onYes)));
}

/** Something has happened. The big button is the usual answer, so one tap is always enough. */
export function eventScreen(o: { event: GameEvent; choices: Choice[]; words: Record<string, string>; onChoose(id: string): Outcome | null; onDone(): void }) {
  const { event, choices } = o;
  const say = (line: string) => line.replace(/\{(\w+)\}/g, (_, k: string) => o.words[k]);
  const buttons = h('div', { class: 'answers' });
  const line = h('p', {}, say(event.text));
  const pick = (id: string) => {
    const outcome = o.onChoose(id);
    if (!outcome?.say) return o.onDone();
    line.textContent = say(outcome.say);
    buttons.replaceChildren(big('Carry on', o.onDone));
  };
  const usual = choices.find((c) => c.usual)!;
  buttons.append(...choices.filter((c) => c !== usual).map((c) => small(c.label, () => pick(c.id))), big(usual.label, () => pick(usual.id)));
  return screen('paused ask event scenic', h('div', { class: 'card' }, h('h1', {}, event.name), line), buttons);
}

/** How much of the fielding to do by hand. A tap switches it. */
export type FieldingChoice = { every: boolean; onEvery(on: boolean): void };
export function fieldingButton(o: FieldingChoice) {
  let { every } = o;
  const words = text.fielding;
  const el = h('button', { class: 'choice swap', onclick: () => {
    every = !every;
    o.onEvery(every);
    draw();
  } });
  const draw = () => el.replaceChildren(words.label, h('small', {}, every ? words.every : words.key));
  draw();
  return el;
}

export function breakScreen(o: FieldingChoice & { match: Match; changes: Substitution[]; onField(id: string): void; /** Null when the captain picks the team and the field. */ onLineup: (() => void) | null; onDone(): void }) {
  const { match, changes } = o;
  const s = match.state;
  const next = s.half === 0 ? s.teams[1] : s.teams[0];
  const team = s.teams[s.user!];
  const fields = matchTuning.alignments;
  // Only worth asking when we are about to go out there
  const fielding = next === team ? null : fieldingButton(o);
  const field = !fielding || !o.onLineup ? null : h('button', { class: 'choice', onclick: () => {
    const to = fields[(fields.findIndex((f) => f.id === s.field) + 1) % fields.length];
    o.onField(to.id);
    name();
  } });
  const name = () => field?.replaceChildren(text.ready.parts.field, h('small', {}, fields.find((f) => f.id === s.field)!.name));
  name();
  return screen(
    'break split',
    col(h('h1', {}, `${s.half === 0 ? 'Middle' : 'End'} of ${ordinal(s.inning)}`), lineScore(match)),
    col(...changes.map((c) => h('p', { class: 'card' }, `As planned, ${team.players[c.on].name} comes on for ${team.players[c.off].name}.`)),
    h('p', {}, `${next.name} to bat.`),
    (fielding || o.onLineup) && h('div', { class: field ? 'pair three' : 'pair one' }, field, fielding, o.onLineup && small('Line-up', o.onLineup)), big('Play on', o.onDone)),
  );
}

/** The meter and its face, for a screen. */
export function vibesRow(vibes: number) {
  const share = Math.round((100 * vibes) / vibesData.max);
  return h('div', { class: 'vibes-row', role: 'img', 'aria-label': `${text.vibes.end}: ${share}%` }, teamFace(us()), h('div', { class: 'meter' }, h('i', { style: `width: ${share}%` })), h('span', {}, text.vibes.name));
}

export const outcome = (match: Match) => (match.winner === null ? 'A draw' : match.winner === match.state.user ? 'You win!' : 'Beaten this time');

const HITS = ['single', 'double', 'triple', 'homeRun'];
/**
 * How a match went, once everyone is at the pub. It keeps to a box on the right, so that the pub and whoever is singing can be seen.
 * The numbers take the place of what is in the box, and never cover any more than it does.
 */
export function summaryScreen(o: { match: Match; next: { label: string; run(): void }; onReport(): void; /** Where there is a microphone, and nobody has had their turn. The speakers answer to a tap. */ onSing?(): void; /** Has a button for it too. */ askToSing?: boolean; onHome?: { label: string; run(): void } }) {
  const { match } = o;
  const s = match.state;
  const user = s.user!;
  const team = s.teams[user];
  const ours = s.log.filter((e) => e.half === user);
  const count = (test: (e: (typeof ours)[number]) => boolean) => {
    const tally = new Map<string, number>();
    for (const e of ours) if (test(e)) tally.set(e.batter, (tally.get(e.batter) ?? 0) + 1);
    return [...tally].sort((a, b) => b[1] - a[1]);
  };
  const name = (id: string) => team.players[id].name;
  const hits = count((e) => HITS.includes(e.result))[0];
  const beamers = count((e) => e.result === 'homeRun');
  const longest = ours.filter((e) => HITS.includes(e.result)).sort((a, b) => (b.feet ?? 0) - (a.feet ?? 0))[0];
  const catches = s.log.filter((e) => e.half !== user && e.result === 'caught').length;
  const perfect = ours.filter((e) => e.rating === 'perfect').length;
  const fact = (label: string, value: string, short = false) => h('li', { class: short ? 'short' : undefined }, h('span', {}, label), h('b', {}, value));
  const { onSing, onHome, next } = o;
  const words = text.after;
  const box = h('div', { class: 'result' });
  const buttons = [small('Match report', o.onReport), small(words.numbers, () => numbers()), onSing && o.askToSing && small(text.karaoke.name, onSing), onHome && small(onHome.label, onHome.run)].filter((b) => b instanceof HTMLElement);
  const score = () => {
    box.replaceChildren(
      h('h1', {}, outcome(match)),
      h('dl', { class: 'final' }, ...s.teams.flatMap((t, i) => [h('dt', {}, t.name), h('dd', {}, `${match.score[i]}`)])),
      ...(match.ours === null ? [] : [vibesRow(vibesAtEnd(match))]),
      h('div', { class: buttons.length === 3 ? 'pair three' : 'pair' }, ...buttons),
      big(next.label, next.run),
    );
  };
  const numbers = () => {
    box.replaceChildren(
      lineScore(match),
      h('ul', { class: 'facts' },
        hits && fact('Most hits', `${name(hits[0])}, ${hits[1]}`),
        beamers.length > 0 && fact('Beamers', beamers.slice(0, 2).map(([id, n]) => (n > 1 ? `${name(id)} x${n}` : name(id))).join(', ') + (beamers.length > 2 ? ` and ${beamers.length - 2} more` : '')),
        longest && fact('Furthest hit', `${name(longest.batter)}, ${longest.feet} feet`),
        fact('Catches', `${catches}`, true),
        perfect > 0 && fact(text.perfectSwings, `${perfect}`, true),
        fact(text.fairPlay, `${match.fairPlay}/${rules.afterMatch.fairPlayScore.max}`, true),
      ),
      small('Back', score),
    );
  };
  score();
  return placed('pub', 'summary', backdrop('pub'), onSing && speakersButton(onSing), box);
}

export function pauseScreen(o: { onResume(): void; onHow(): void; onRules(): void; onSettings(): void; onQuit(): void; quitLabel: string }) {
  return screen('paused', h('h1', {}, 'Paused'), big('Carry on', o.onResume), h('div', { class: 'pair' }, small('How to play', o.onHow), small(text.rules.title, o.onRules), small('Settings', o.onSettings), small(o.quitLabel, o.onQuit)));
}

type Switch = 'effects' | 'music' | 'calm' | 'appeals';
export function settingsScreen(o: { now: Record<Switch, boolean>; onChange(what: Partial<Record<Switch, boolean>>): void; onLooks(): void; onRules(): void; /** Left out in the middle of a match. */ onTeam?(): void; /** As is this. */ onProgress?(): void; onBack(): void }) {
  const row = (id: Switch) => {
    const [name, about] = id === 'music' && isMadeUp() ? text.settings.musicAnywhere : text.settings[id];
    return h(
      'button',
      { class: 'choice switch', role: 'switch', 'aria-checked': `${o.now[id]}`, 'aria-label': name, onclick: () => o.onChange({ [id]: !o.now[id] }) },
      h('span', {}, name, h('small', {}, about)),
      h('b', {}, o.now[id] ? 'On' : 'Off'),
    );
  };
  return screen('board settings', h('div', { class: 'top' }, h('h1', {}, 'Settings'), small(text.rules.title, o.onRules), big('Done', o.onBack)), h('div', { class: 'switches' }, row('effects'), row('music'), row('calm'), row('appeals')), h('div', { class: 'end' }, h('div', {}, h('p', { class: 'blurb' }, text.settings.note), h('div', { class: 'foot' }, o.onTeam && h('button', { class: 'quiet', onclick: o.onTeam }, text.team.title), h('p', { class: 'version' }, text.settings.version.replace('{when}', __BUILD__)))), o.onProgress && small(text.progress.button, o.onProgress), small(isMadeUp() ? text.looks.own : text.settings.looks, o.onLooks)));
}
/** The session so far, best first. */
export type Tally = Record<Rating | 'miss', number>;
export function tallyLine(tally: Tally) {
  const swings = Object.values(tally).reduce((a, b) => a + b, 0);
  const words = (['perfect', 'excellent', 'good', 'ok', 'miss'] as const).filter((r) => tally[r]).map((r) => `${text.rating[r].replace('!', '')} ${tally[r]}`);
  return swings ? h('ul', { class: 'tally card' }, ...words.map((w) => h('li', {}, w))) : null;
}
export function againScreen(o: { tally: Tally; onAgain(): void; onChange(): void; onHome(): void }) {
  return h('div', { class: 'after screen' }, tallyLine(o.tally), small('Home', o.onHome), small('Change players', o.onChange), big('Go again', o.onAgain));
}
