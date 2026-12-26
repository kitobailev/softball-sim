import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { matchTuning } from '../src/sim/config';
import { Match } from '../src/sim/match';
import { newSeason } from '../src/sim/season';
import { opposition, ourSquad } from '../src/sim/team';
import { Phone, putIn } from './phone';

/** Every kind of old save there is, each off a real phone. */
const OLD = readdirSync('tests/saves').map((name) => [name.replace('.json', ''), JSON.parse(readFileSync(`tests/saves/${name}`, 'utf8')) as Record<string, unknown>] as const);
const phoneWith = (what: Record<string, unknown>, room?: number) => new Phone(new Map(Object.entries(what).map(([k, v]) => [`softball.${k}`, JSON.stringify(v)])), room);
const open = (phone: Phone) => {
  putIn(phone);
  return import('../src/state/backup');
};
const save = (data: unknown, version = 14) => JSON.stringify({ version, data });
const match = () => Match.create(ourSquad('basemakers'), opposition(matchTuning.opponents[0]), 5, { user: 0 });
/** A phone with something of everything. */
const full = () => {
  const half = match();
  for (let i = 0; i < 9; i++) half.simulateAtBat();
  const done = match().simulate();
  const data = { 'seen.matches': 4, difficulty: 'league', settings: { music: false }, match: half.state, 'match.over': { story: { match: done.state }, sung: false }, season: newSeason(3), 'season.album': [{ fixture: {}, match: done.state }], 'season.medals': [{ number: 1, medals: [{ id: 'mvp', n: 2, names: ['Will'] }] }], looks: { will: { hair: 'bald' } }, legends: { team: 'basemakers', met: ['andy'], earned: [] }, 'team.the-crabs.season': newSeason(4, 2, 'the-crabs') };
  return phoneWith(Object.fromEntries(Object.entries(data).map(([k, v]) => [k, { version: 14, data: v }])));
};
/** Someone who knew how it is made has changed it. */
async function forge(change: (b: { version: number; made: string; saves: Record<string, unknown> }) => void) {
  const { savesHere } = await open(full());
  const plain = { version: 14, made: '2026-12-26T12:00:00.000Z', saves: savesHere() as Record<string, unknown> };
  change(plain);
  const body = `p${Buffer.from(JSON.stringify(plain)).toString('base64')}`;
  const sum = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))).subarray(0, 8).toString('hex');
  return `SOFTBALL1.${sum}.${body}`;
}
let phone: Phone;
beforeEach(() => (phone = full()));
afterEach(() => vi.unstubAllGlobals());

describe('a backup', () => {
  it('holds everything, and brings it all back exactly on another phone', async () => {
    const { pack, asFile } = await open(phone);
    const file = asFile(await pack(), '26 December 2026');
    const other = new Phone();
    const b = await open(other);
    const back = await b.unpack(file);
    if (typeof back === 'string') throw new Error(back);
    expect(b.contents(back.saves)).toMatchObject({ team: 'Basemakers', matches: 4, season: { number: 1, week: 1 }, album: 1, medals: 1, legends: 1, looks: 1, others: ['The Crabs'] });
    expect(await b.restore(back)).toBe(true);
    const { 'softball.undo': _, ...now } = other.all();
    expect(now).toEqual(phone.all());
  });
  it('survives being pasted through a message that breaks up the lines', async () => {
    const { pack, unpack } = await open(phone);
    const code = await pack();
    expect(await unpack(`Here you go\r\n${code.replace(/.{60}/g, '$&\r\n')}`)).toMatchObject({ version: 14 });
  });
  it.each(OLD)('from %s still opens', async (_, saves) => {
    const { pack, unpack, savesHere } = await open(phoneWith(saves));
    const back = await unpack(await pack());
    expect(back).toMatchObject({ saves: savesHere() });
  });
  it('leaves out what could not be read, and the last one that was undone', async () => {
    phone.setItem('softball.season.unreadable', 'x');
    phone.setItem('softball.undo', 'x');
    const { savesHere } = await open(phone);
    expect(Object.keys(savesHere()).filter((k) => /undo|unreadable/.test(k))).toEqual([]);
  });
});

describe('a backup with something wrong with it', () => {
  it('is turned away if any of it is missing or changed', async () => {
    const { pack, unpack } = await open(phone);
    const code = await pack();
    for (const at of [12, 20, 40, code.length >> 1, code.length - 9]) expect(await unpack(code.slice(0, at) + (code[at] === 'b' ? 'c' : 'b') + code.slice(at + 1)), `${at}`).toBe('damaged');
    for (const part of [0.1, 0.5, 0.99]) expect(await unpack(code.slice(0, code.length * part))).toBe('damaged');
    for (const other of ['', 'hello', '{"version":14}', '\u0000\u0001']) expect(await unpack(other)).toBe('notOne');
  });
  it('is turned away if it is from a newer version', async () => {
    const newer = await forge((b) => (b.version = 99));
    expect(await (await open(phone)).unpack(newer)).toBe('newer');
  });
  it.each<[string, (s: Record<string, any>) => void]>([
    ['a match with nobody in it', (s) => (s.match = save({ teams: [], log: [] }))],
    ['a match somewhere that does not exist', (s) => (s.match = save({ ...JSON.parse(s.match).data, venue: 'the-moon' }))],
    ['a line-up of people who are not there', (s) => (s.lineup = save({ ...ourSquad('basemakers'), batting: ['nobody'] }))],
    ['a season with a made-up team', (s) => (s.season = save({ ...JSON.parse(s.season).data, leagues: [['nobody']] }))],
    ['a season that is a word', (s) => (s.season = save('hello'))],
    ['a career without a player', (s) => (s.career = save({ team: 'basemakers' }))],
    ['a version there never was', (s) => (s.season = save({}, 0))],
    ['something that is not a save', (s) => (s.season = 'not json')],
    ['an album of nothing', (s) => (s['season.album'] = save([null]))],
    ['a team there is not', (s) => (s.team = save('nobody'))],
    ['nothing at all', (s) => Object.keys(s).forEach((k) => delete s[k])],
  ])('is turned away if it has %s', async (_, change) => {
    const forged = await forge((b) => change(b.saves));
    expect(await (await open(phone)).unpack(forged)).toBe('damaged');
  });
  it('does not bring in anything the game does not keep', async () => {
    const forged = await forge((b) => Object.assign(b.saves, { 'something.else': save(1), 'team.nobody.season': save({}) }));
    const back = await (await open(phone)).unpack(forged);
    expect(Object.keys((back as { saves: object }).saves).filter((k) => /else|nobody/.test(k))).toEqual([]);
  });
});

describe('bringing one back', () => {
  it('can be undone, once', async () => {
    const { pack, unpack } = await open(phoneWith({ difficulty: { version: 14, data: 'finals' } }));
    const back = await unpack(await pack());
    const before = phone.all();
    const b = await open(phone);
    expect(b.canUndo()).toBe(false);
    await b.restore(back as never);
    expect(Object.keys(b.savesHere())).toEqual(['difficulty']);
    expect(await b.undo()).toBe(true);
    expect(phone.all()).toEqual(before);
    expect(b.canUndo()).toBe(false);
  });
  it('leaves everything as it was if there is no room', async () => {
    const { pack, unpack } = await open(phone);
    const back = await unpack(await pack());
    const small = phoneWith({ difficulty: { version: 14, data: 'finals' }, season: { version: 14, data: newSeason(8) } }, 8000);
    const before = small.all();
    const b = await open(small);
    expect(await b.restore(back as never)).toBe(false);
    expect(small.all()).toEqual(before);
  });
});
