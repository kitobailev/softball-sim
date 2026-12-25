import skillData from '../../data/skills.json';
import venues from '../../data/venues.json';
import type { Skills } from '../sim/config';
import { mvpOf, ourSide } from '../sim/facts';
import type { MatchState } from '../sim/match';
import { Chicken, chickenVibes, pub, type Evening, type Question } from '../sim/pub';
import { createRng } from '../sim/rng';
import { backdrop } from './art/places';
import { teamPhoto, type Ceremony } from './art/teamPhoto';
import { h } from './dom';
import { sharePicture } from './reportImage';
import { pubTonight } from './pubTonight';
import { big, placed, radios, small, vibesRow } from './screens';
import { put } from './seasonWords';
import { karaokeData } from '../sim/karaoke';
import { speakerSpots } from './tavern';
import { stage } from './view';
import { sound } from './Sound';
import { text } from './words';

const words = text.after;
export const skillName = (id: string) => skillData.skills.find((s) => s.id === id)!.name;

/** Who the other side picked, and the score. */
function caption(s: MatchState) {
  const side = ourSide(s);
  const runs = s.line.map((l) => l.reduce((a, b) => a + b, 0));
  const mvp = mvpOf(s, side);
  const [ours, theirs] = [runs[side], runs[1 - side]];
  return {
    title: words.results[ours > theirs ? 0 : ours < theirs ? 1 : 2],
    score: `${s.teams[side].name} ${runs[side]}, ${s.teams[1 - side].name} ${runs[1 - side]}`,
    mvp: mvp ? put(words.mvp, { name: s.teams[side].players[mvp].name }) : '',
  };
}
/** Everyone together at the park, as a print beside the buttons. The last button is the usual way on. day is such as '13 May'. */
export function photoScreen(match: MatchState, buttons: { label: string; run(): void }[], ceremony?: Ceremony, day?: string) {
  const { score, mvp, title } = caption(match);
  const share = small('Share', () => {
    share.disabled = true;
    sharePicture(photo, `${score}. ${mvp}`)
      .then((how) => (share.textContent = how === 'saved' ? 'Saved' : 'Share'))
      .catch(() => (share.textContent = 'Failed'))
      .finally(() => (share.disabled = false));
  });
  share.disabled = true;
  const photo = teamPhoto(match, { score, mvp, day }, () => (share.disabled = false), ceremony);
  const last = buttons.at(-1)!;
  return placed('pub', 'print', photo, h('div', { class: 'beside' }, h('h1', {}, title), share, ...buttons.slice(0, -1).map((b) => small(b.label, b.run)), big(last.label, last.run)));
}

const localPub = () => venues.venues.find((v) => v.id === pubTonight())!;
/** As people say it, and short enough for a heading. */
export const pubName = () => localPub().name.replace(/^The /, '');
/** Whether the pub has a front worth stopping to look at on the way in. */
export const pubHasFront = () => 'arrive' in localPub();
/** Outside, on the way in from a match. */
export function arriveScreen(o: { onIn(): void; onHome(): void; onSing?(): void }) {
  return placed(
    'pub',
    'home split front arrive',
    backdrop('pub'),
    o.onSing && speakersButton(o.onSing),
    h('div', { class: 'title' }, h('h1', {}, text.title), h('p', {}, pubName())),
    h('div', { class: 'col' }, big(words.goIn, o.onIn), small(words.goHome, o.onHome)),
  );
}
/** The speakers themselves, for anyone who goes straight for them. */
function speakersButton(run: () => void) {
  const el = h('button', { class: 'to-mic', 'aria-label': text.karaoke.about, onclick: run });
  const put = () => {
    const { speakers: [a, b], singer } = speakerSpots(stage);
    for (const [name, n] of Object.entries({ x: a.left, y: singer.top, w: b.left + b.width - a.left, h: b.top + b.height - singer.top })) el.style.setProperty(`--${name}`, `calc(${n.toFixed(1)} * var(--u))`);
  };
  put();
  const again = () => (el.isConnected ? put() : removeEventListener('stagechange', again));
  addEventListener('stagechange', again);
  return el;
}
/** Three or four things to do, each once a night, and a way home. */
export function pubScreen(o: { evening: Evening; vibes: number; mentor: string | null; onTip(): void; onQuiz(): void; onChicken(): void; /** Where there is a microphone. */ onSing?(): void; onDone(): void }) {
  const { evening: e, onSing } = o;
  const { results } = karaokeData;
  const cell = (name: string, about: string, run: (() => void) | null) => h('button', { class: 'choice cell', disabled: !run, onclick: run ?? undefined }, h('b', {}, name), h('span', {}, about));
  return placed(
    'pub',
    onSing ? 'home evening pub-inside with-mic' : 'home evening pub-inside',
    backdrop('pub'),
    onSing && e.karaoke === null && speakersButton(onSing),
    h('div', { class: 'top' }, h('h1', {}, pubName()), big(words.home, o.onDone)),
    h('div', { class: 'mood' }, vibesRow(o.vibes)),
    h('div', { class: onSing ? 'cells four' : 'cells' },
      onSing && cell(text.karaoke.name, e.karaoke === null ? text.karaoke.about : text.karaoke.done[results[e.karaoke].id as keyof typeof text.karaoke.done], e.karaoke === null ? onSing : null),
      o.mentor ? cell(words.tip, e.tip ? words.tipDone : put(words.tipAbout, { name: o.mentor }), e.tip ? null : o.onTip) : cell(words.tip, words.noTip, null),
      cell(words.quiz, e.quiz === null ? put(words.quizAbout, { n: `${pub.quiz.questions}` }) : put(words.quizDone, { n: `${e.quiz}`, of: `${pub.quiz.questions}` }), e.quiz === null ? o.onQuiz : null),
      cell(words.chicken, e.chicken === null ? words.chickenAbout : words.places[e.chicken - 1], e.chicken === null ? o.onChicken : null),
    ),
  );
}

export function tipScreen(o: { mentor: string; skills: (keyof Skills)[]; pupils: { id: string; name: string }[]; onDone(who: string, skill: keyof Skills): void; onBack(): void }) {
  const skills = o.skills.map((id) => ({ id, name: skillName(id) }));
  let [skill, who] = [skills[0], o.pupils[0]];
  return placed(
    'pub',
    'home evening asking',
    backdrop('pub'),
    h('div', { class: 'card' },
      h('p', {}, put(words.tipAsk, { name: o.mentor })),
      radios(words.skill, 'levels two', skills, skill, (x) => (skill = x)),
      h('p', {}, words.pupil),
      radios(words.pupil, 'levels', o.pupils, who, (x) => (who = x)),
    ),
    h('div', { class: 'answers' }, small('Back', o.onBack), big(words.pass, () => o.onDone(who.id, skill.id))),
  );
}

/** General questions, or some about one part of the rule book. Both are worth the same. */
export function roundScreen(o: { section: string; onGeneral(): void; onRules(): void; onBack(): void }) {
  return placed('pub', 'home evening asking', backdrop('pub'), h('div', { class: 'card' }, h('h2', {}, words.quiz), h('p', {}, put(words.round, { section: o.section }))), h('div', { class: 'answers three' }, small('Back', o.onBack), small(words.rulesRound, o.onRules), small(words.general, o.onGeneral)));
}
export function quizScreen(questions: Question[], onDone: (right: number) => void, /** Such as which part of the rule book. */ title?: string) {
  let at = 0;
  let right = 0;
  const card = h('div', { class: 'card', 'aria-live': 'polite' });
  const answers = h('div', { class: 'answers three' });
  const ask = () => {
    const q = questions[at];
    card.replaceChildren(h('h2', {}, `${title ? `${title}: ` : ''}${put(words.question, { n: `${at + 1}`, of: `${questions.length}` })}`), h('p', {}, q.ask));
    answers.replaceChildren(...q.answers.map((a) => small(a, () => {
      const good = a === q.right;
      if (good) right++;
      sound.play(good ? 'run' : 'drop');
      at++;
      card.replaceChildren(h('h2', {}, good ? words.right : words.wrong), h('p', {}, good ? (q.why ? '' : q.ask) : put(words.answer, { answer: q.right })), ...(q.why ? [h('p', { class: 'blurb' }, `${q.why} ${put(text.call.rule, { n: q.rule!.split(' ')[0] })}.`)] : []));
      answers.replaceChildren(big(at < questions.length ? words.next : words.finish, () => (at < questions.length ? ask() : onDone(right))));
    })));
  };
  ask();
  return placed('pub', 'home evening asking', backdrop('pub'), card, answers);
}

/** A cluck goes round the table. Tap when it reaches you, and only then. */
export function chickenScreen(o: { names: string[]; onDone(place: number): void; onBack(): void }) {
  const game = new Chicken(o.names.length, createRng(Date.now()));
  // Clockwise from the person, who sits at the bottom: up the left side and back down the right.
  const seats = o.names.map((name, i) => h('div', { class: 'seat', 'data-seat': `${i}` }, h('b', {}, i ? name : words.you), h('span', {})));
  const say = h('p', { class: 'say', role: 'status' }, words.chickenHow);
  const table = h('div', { class: 'table' }, ...seats, say);
  const button = h('button', { class: 'go', type: 'button' }, words.start);
  const back = small('Back', o.onBack);
  let clucked = false;
  let going = false;
  const draw = () =>
    seats.forEach((el, i) => {
      const on = going && game.at === i;
      el.classList.toggle('on', on);
      el.classList.toggle('out', game.out[i]);
      el.lastElementChild!.textContent = game.out[i] ? words.out : on && (i || clucked) ? words.cluck : '';
    });
  const over = () => {
    going = false;
    const place = game.place!;
    draw();
    sound.play(place === 1 ? 'win' : 'lose');
    say.textContent = put(chickenVibes(place) ? words.goodPlace : words.badPlace, { place: words.places[place - 1] });
    button.textContent = 'Carry on';
    button.onclick = () => o.onDone(place);
  };
  const lose = () => {
    game.slip();
    over();
  };
  const beat = () => {
    clucked = false;
    if (game.at) sound.play('cluck');
    draw();
    setTimeout(() => {
      if (!going || !el.isConnected) return;
      if (game.at === 0 && !clucked) return lose();
      const { lost, turned } = game.next();
      say.textContent = lost !== null ? put(words.lost, { name: o.names[lost] }) : turned ? words.turned : say.textContent;
      if (game.place) over();
      else beat();
    }, game.beat * 1000);
  };
  button.onclick = () => {
    if (!going) {
      going = true;
      back.remove();
      say.textContent = '';
      button.textContent = words.cluck;
      return beat();
    }
    if (game.at !== 0) return lose();
    if (clucked) return;
    clucked = true;
    sound.play('cluck');
    draw();
  };
  const el = placed('pub', 'home evening chicken', backdrop('pub'), table, h('div', { class: 'row' }, back, button));
  return el;
}
