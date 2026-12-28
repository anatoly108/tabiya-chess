import { X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer, request } from 'node:https';
import { connect as connectTo, createServer as createPlain, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL, afterAttempt, attempted, differences, finishedToo, further, mergeEntry, remembered, type Change, type DayOfTen, type Numbered, type SyncAnswer } from '../shared/changes.ts';
import { news, told, type Copy, type Moved } from '../shared/moved.ts';
import type { GameSummary, Mistake, NewGame, ReviewUpdate } from '../shared/types.ts';
import { Database } from '../server/db.ts';
import { agent } from '../server/login.ts';
import { PhoneAccess } from '../server/phone/access.ts';
import { TITLE, certificateFor, profile } from '../server/phone/certificate.ts';
import { homeAddress, isNear } from '../server/phone/network.ts';
import { Pairing, plain } from '../server/phone/pairing.ts';
import { createPhoneApi, waitingFor } from '../server/phone/site.ts';
import { startPage } from '../server/phone/start.ts';
import { freePort } from './ports.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('the rules both sides count with', () => {
  it('lets the newer result stand when an older one comes in later', () => {
    const now = Date.now();
    const solved = afterAttempt({ box: 0, dueAt: 0 }, true, now);
    expect(solved).toEqual({ box: 1, dueAt: now + 4 * HOUR });
    expect(afterAttempt(solved, false, now - HOUR)).toEqual(solved);
    expect(afterAttempt(solved, false, now + 1)).toEqual({ box: 0, dueAt: now + 1 });
    const missed = afterAttempt(solved, false, now + 1);
    expect(afterAttempt(missed, true, now)).toEqual(missed);
    expect(afterAttempt({ box: 5, dueAt: now + 21 * DAY }, true, now + DAY).box).toBe(5);
  });

  it('puts what is known about openings, patterns and lessons together, wherever it was learned', () => {
    expect(mergeEntry('openings', { runs: 5, last: 10 }, { runs: 3, last: 20 }, 20)).toEqual({ runs: 5, last: 20 });
    expect(mergeEntry('openings', { runs: 5, last: 30 }, { runs: 6, last: 20 }, 20)).toEqual({ runs: 6, last: 30 });
    expect(mergeEntry('openings', undefined, { runs: 1, last: 20 }, 20)).toEqual({ runs: 1, last: 20 });
    // Taken off the list on the phone, unless it was practised on the Mac since.
    expect(mergeEntry('openings', { runs: 5, last: 10 }, null, 20)).toBeUndefined();
    expect(mergeEntry('openings', { runs: 5, last: 30 }, null, 20)).toEqual({ runs: 5, last: 30 });
    expect(mergeEntry('patterns', { solved: ['a', 'b'], tries: 4 }, { solved: ['b', 'c'], tries: 3 }, 1)).toEqual({ solved: ['a', 'b', 'c'], tries: 4 });
    // The best result stays, and the day is the latest one.
    expect(mergeEntry('lessons', { right: 9, of: 10, last: 5 }, { right: 6, of: 10, last: 8 }, 8)).toEqual({ right: 9, of: 10, last: 8 });
    expect(mergeEntry('lessons', { right: 3, of: 5, last: 5 }, { right: 4, of: 5, last: 8 }, 8)).toEqual({ right: 4, of: 5, last: 8 });
  });

  const ten = (index: number, results: (boolean | null)[], more: Partial<DayOfTen> = {}): DayOfTen => ({ day: '2026-12-26', index, results, cards: ['a', 'b', 'c', 'd'], ...more });

  it('goes on with the ten of the day with everything that was done of them anywhere', () => {
    const early = ten(2, [true, false]);
    const late = ten(3, [true, false, true]);
    // Nothing to add to the newer one.
    expect(further(early, late)).toBe(late);
    expect(further(late, early)).toMatchObject({ index: 3, results: [true, false, true] });
    expect(further(late, ten(0, [], { day: '2026-12-27' }))?.day).toBe('2026-12-27');
    expect(further(null, early)).toBe(early);
    expect(further(early, undefined)).toBe(early);
    // One was skipped here and done there, and the other way round.
    const both = further(ten(3, [true, null, false], { ended: ['x', null, 'z'] }), ten(2, [null, true], { ended: [null, 'y'] }));
    expect(both).toMatchObject({ index: 3, results: [true, true, false], ended: ['x', 'y', 'z'] });
    // What was missed on one of them was found on the other, with the way it was found.
    const found = ten(2, [true, true], { ended: ['x', 'found'] });
    const missed = ten(3, [true, false, true], { ended: ['x', 'missed', 'z'] });
    expect(further(found, missed)).toMatchObject({ index: 3, results: [true, true, true], ended: ['x', 'found', 'z'] });
    expect(further(missed, { ...found, index: 3 })).toMatchObject({ results: [true, true, true], ended: ['x', 'found', 'z'] });
    expect(further(missed, further(found, missed))).toEqual(further(found, missed));
    // Whoever has gone back to one that is done stays there.
    expect(further(ten(3, [true, true, true]), ten(0, [true, true, true]))?.index).toBe(0);
    expect(further(ten(3, [null, null, null]), ten(0, [null, null, null]))?.index).toBe(0);
  });

  it('remembers a wrong try only for the exercise it belongs to', () => {
    expect(further(ten(1, [true]), ten(1, [true], { slipped: true }))?.slipped).toBe(true);
    // That one has been done on the other device since.
    expect(further(ten(2, [true, true]), ten(1, [true], { slipped: true }))).toMatchObject({ index: 2, slipped: false });
  });

  it('goes on with the ones somebody was at last, when each device has dealt its own', () => {
    const cards = ['e', 'f', 'g', 'h'];
    const mac = ten(2, [true, false], { at: 10 });
    const phone = ten(1, [true], { cards, at: 20 });
    expect(further(mac, phone)).toBe(phone);
    expect(further(phone, mac)).toBe(phone);
    expect(further({ ...mac, at: 30 }, phone)).toMatchObject({ index: 2, at: 30 });
    // Only looked at, however late. That would undo what was done with the others.
    const untouched = ten(0, [], { cards, at: 99 });
    expect(further(mac, untouched)).toBe(mac);
    expect(further(untouched, mac)).toBe(mac);
    expect(further(mac, { ...untouched, slipped: true })).toMatchObject({ cards, slipped: true });
    // Ten more, which may even be the same exercises, after the first ones.
    const through = ten(4, [true, true, false, true], { at: 10 });
    const more = ten(0, [], { round: 1, at: 11 });
    expect(further(through, more)).toBe(through);
    expect(further(through, { ...more, index: 1, results: [false] })).toMatchObject({ round: 1, results: [false] });
    // Two that nobody has begun yet: the newer ones.
    expect(further(ten(0, []), untouched)).toBe(untouched);
  });

  it('does not ask again what was done on the way, when the Mac had dealt others', () => {
    const cards = ['e', 'f', 'g', 'h'];
    /** The phone tells of every step, one after the other. */
    const steps = (count: number) => Array.from({ length: count + 1 }, (_, done) => ten(done, Array<boolean>(done).fill(true), { cards, at: 100 + done }));
    const home = (mac: DayOfTen, count: number) => steps(count).reduce<DayOfTen>((now, step) => further(now, step)!, mac);
    for (const mac of [ten(0, [], { at: 50 }), ten(1, [true], { at: 50 }), ten(4, [true, true, true, true], { at: 50 })]) {
      expect(home(mac, 4)).toMatchObject({ cards, index: 4, results: [true, true, true, true] });
      expect(home(mac, 1)).toMatchObject({ cards, index: 1, results: [true] });
      // Only looked at on the way.
      if (mac.index) expect(home(mac, 0)).toBe(mac);
    }
    // The Mac was used in the meantime, and its own go on.
    expect(home(ten(2, [true, true], { at: 200 }), 3)).toMatchObject({ cards: ['a', 'b', 'c', 'd'], index: 2 });
  });

  it('finds what is different, and only that', () => {
    const before = { settings: { sound: true, names: ['me'], chessCom: { name: 'me', since: 1 } }, openings: { italian: { runs: 1, last: 1 }, french: { runs: 2, last: 1 } }, patterns: {}, lessons: { 'game:opera': { right: 5, of: 9, last: 1 } } };
    expect(differences(before, structuredClone(before), 9)).toEqual([]);
    const after = { ...before, settings: { ...before.settings, sound: false, chessCom: null }, openings: { italian: { runs: 2, last: 9 } }, patterns: { fork: { solved: ['a'], tries: 1 } } };
    const changes = differences(before, after, 9);
    expect(changes).toEqual([
      { type: 'settings', values: { sound: false, chessCom: null }, at: 9 },
      { type: 'progress', key: 'openings', entries: { italian: { runs: 2, last: 9 }, french: null }, at: 9 },
      { type: 'progress', key: 'patterns', entries: { fork: { solved: ['a'], tries: 1 } }, at: 9 },
    ]);
    expect(changes.reduce<Record<string, unknown>>(remembered, before)).toEqual(after);
    // What came in from somewhere else in the meantime is still there.
    const meanwhile = remembered(before, { type: 'progress', key: 'openings', entries: { philidor: { runs: 1, last: 5 } }, at: 5 });
    expect(changes.reduce<Record<string, unknown>>(remembered, meanwhile)['openings']).toEqual({ ...after.openings, philidor: { runs: 1, last: 5 } });
  });

  it('leaves alone what a change does not speak of', () => {
    const memory = { settings: { mateLimit: 3, theme: 'dark' }, openings: { italian: { runs: 1, last: 1 } }, rules: 3 };
    const after = remembered(memory, { type: 'settings', values: { mateLimit: 2 }, at: 1 });
    expect(after['settings']).toEqual({ mateLimit: 2, theme: 'dark' });
    expect(after['openings']).toBe(memory.openings);
    expect(remembered(memory, { type: 'progress', key: 'openings', entries: { italian: null }, at: 2 })['openings']).toEqual({});
  });
});

const game = (identity: string): NewGame => ({
  source: 'imported', white: 'me', black: 'them', result: '0-1', playedOn: '2026-12-01', opening: null, plies: 20, side: 'white', pgn: '1. e4 *', identity,
});
const review = (plies: number[]): ReviewUpdate => ({
  review: { version: 1 },
  strength: 700,
  accuracy: { white: 70, black: 80 },
  counts: { missedMates: 1, blunders: 0, misses: 0 },
  mistakes: plies.map((ply) => ({ ply, kind: 'missed-mate', fen: `fen ${ply}`, played: 'g1f3', best: 'h5f7', line: ['h5f7'], mateIn: 1 })),
});

describe('what went across', () => {
  const at = 5;
  const empty: Copy = { games: [], mistakes: [], done: [], memory: {} };

  it('tells what was done on the phone', () => {
    expect(told([])).toEqual([]);
    expect(
      told([
        { type: 'attempt', kind: 'blunder', fen: 'a', solved: false, at },
        { type: 'attempt', kind: 'blunder', fen: 'b', solved: true, at },
        { type: 'done', key: 'blunder|b', card: {}, outcome: 'clean', at },
        // A solved pattern is both.
        { type: 'done', key: 'fork|1', card: {}, outcome: 'clean', at },
        { type: 'progress', key: 'patterns', entries: { fork: {} }, at },
        { type: 'progress', key: 'openings', entries: { italian: {} }, at },
        { type: 'progress', key: 'openings', entries: { italian: {} }, at },
        { type: 'settings', values: { mateLimit: 2, hardcore: true }, at },
      ]),
    ).toEqual([
      { what: 'done', n: 2, which: ['blunder|b', 'fork|1'] },
      { what: 'tried', n: 1, which: ['blunder|a'] },
      { what: 'openings', n: 1, which: ['italian'] },
      { what: 'settings', n: 1 },
    ]);
  });

  it('tells what the Mac had, and not what came from the phone itself', () => {
    const games = (['a', 'b', 'c', 'd', 'e', 'f'] as const).map((id) => ({ id, reviewed: true, strength: 1 }) as GameSummary);
    expect(news(empty, { ...empty, games })).toEqual([{ what: 'games', n: 6, which: ['a', 'b', 'c', 'd', 'e'] }]);
    expect(news({ ...empty, games: [{ ...games[0]!, reviewed: false }, games[1]!, games[2]!] }, { ...empty, games: [games[0]!, { ...games[1]!, strength: 2 }] })).toEqual([
      { what: 'reviewed', n: 2, which: ['a', 'b'] },
      { what: 'gone', n: 1, which: ['c'] },
    ]);
    const today: DayOfTen = { day: '2026-12-27', index: 1, results: [true], cards: [{ from: 'game' }] };
    const memory = { today, openings: { italian: { runs: 1, last: 2 } }, patterns: { fork: { solved: ['1'], tries: 1 } }, settings: { mateLimit: 3, theme: 'dark' } };
    // The same, only written down in another order.
    const again = { settings: { theme: 'light', mateLimit: 3 }, patterns: { fork: { tries: 1, solved: ['1'] } }, openings: { italian: { last: 2, runs: 1 } }, today: { cards: [{ from: 'game' }], results: [true], index: 1, day: '2026-12-27' } };
    expect(news({ ...empty, memory }, { ...empty, memory: again })).toEqual([]);
    expect(news({ ...empty, memory }, { ...empty, memory: { ...memory, settings: { mateLimit: 2 }, patterns: { fork: { solved: ['1', '2'], tries: 1 } } } })).toEqual([{ what: 'patterns', n: 1, which: ['fork|2'] }, { what: 'settings', n: 1 }]);
  });
});

describe('a phone and the Mac', () => {
  let db: Database;
  let pairing: Pairing;
  let api: ReturnType<typeof createPhoneApi>;
  beforeEach(() => {
    db = new Database(':memory:');
    pairing = new Pairing();
    api = createPhoneApi(db, pairing);
  });
  afterEach(() => db.close());

  const post = (path: string, body: unknown, key?: string) =>
    api.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key && { Authorization: `Bearer ${key}` }) }, body: JSON.stringify(body) });
  const connect = async () => {
    const response = await post('/api/pair', { code: pairing.show(), name: 'iPhone' });
    expect(response.status).toBe(200);
    return ((await response.json()) as { key: string }).key;
  };
  const number = (changes: Change[], from = 1) => changes.map((change, i): Numbered => ({ ...change, n: from + i }));
  const sync = async (key: string, changes: Numbered[] = [], have: Record<string, string> = {}) => {
    const response = await post('/api/sync', { protocol: PROTOCOL, changes, have }, key);
    expect(response.status).toBe(200);
    return (await response.json()) as SyncAnswer;
  };

  it('are connected with the code that the Mac shows, and with nothing else', async () => {
    expect((await post('/api/pair', { code: 'ABCDEFGH', name: 'iPhone' })).status).toBe(403);
    const code = pairing.show();
    expect((await post('/api/pair', { code: `${code.slice(1)}A`, name: 'iPhone' })).status).toBe(403);
    // However it was typed.
    const response = await post('/api/pair', { code: ` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `, name: 'iPhone' });
    const { key } = (await response.json()) as { key: string };
    expect(key.length).toBeGreaterThan(40);
    expect(db.listPhones()).toMatchObject([{ name: 'iPhone', synced: null }]);
    expect((await post('/api/sync', { protocol: PROTOCOL, changes: [], have: {} })).status).toBe(401);
    expect((await post('/api/sync', { protocol: PROTOCOL, changes: [], have: {} }, 'something else')).status).toBe(401);
    await sync(key);
    expect(db.listPhones()[0]!.synced).toBeGreaterThan(0);
    db.removePhone(db.listPhones()[0]!.id);
    expect((await post('/api/sync', { protocol: PROTOCOL, changes: [], have: {} }, key)).status).toBe(401);
  });

  it('shows a new code after an hour, and after many wrong ones', () => {
    const now = Date.now();
    const code = pairing.show(now);
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
    expect(pairing.show(now + 50 * 60_000)).toBe(code);
    expect(pairing.accepts(code, now + 100 * 60_000)).toBe(true);
    expect(pairing.accepts(code, now + 111 * 60_000)).toBe(false);
    const next = pairing.show(now + 111 * 60_000);
    expect(next).not.toBe(code);
    for (let i = 0; i < 30; i++) expect(pairing.accepts('wrong', now + 112 * 60_000)).toBe(false);
    expect(pairing.accepts(next, now + 112 * 60_000)).toBe(false);
    expect(plain('ab-cd 23')).toBe('ABCD23');
  });

  it('have the same exercises, and only what is new is sent again', async () => {
    const { id } = db.addGame(game('a'));
    db.saveReview(id, review([4, 6]));
    const key = await connect();
    const first = await sync(key);
    expect(Object.keys(first.parts).sort()).toEqual(['done', 'game:' + id, 'games', 'memory', 'mistakes'].sort());
    expect(first.parts['mistakes']).toEqual(db.listMistakes());
    expect(first.parts[`game:${id}`]).toEqual(db.getGame(id));
    expect((await sync(key, [], first.stamps)).parts).toEqual({});

    const other = db.addGame(game('b')).id;
    const second = await sync(key, [], first.stamps);
    expect(Object.keys(second.parts).sort()).toEqual(['games', `game:${other}`].sort());
    db.setSide(id, 'black');
    expect(Object.keys((await sync(key, [], second.stamps)).parts).sort()).toEqual(['games', `game:${id}`].sort());
    db.deleteGame(id);
    expect((await sync(key, [], second.stamps)).stamps[`game:${id}`]).toBeUndefined();
  });

  it('count what was done on the phone once, however often it is sent', async () => {
    const { id } = db.addGame(game('a'));
    const twin = db.addGame(game('b')).id;
    db.saveReview(id, review([4, 6]));
    db.saveReview(twin, review([4]));
    const key = await connect();
    const at = Date.now() - HOUR;
    const card = { from: 'game', mistake: { fen: 'fen 4' } };
    const changes = number([
      { type: 'attempt', kind: 'missed-mate', fen: 'fen 4', solved: true, at },
      { type: 'done', key: 'missed-mate|fen 4', card, outcome: 'clean', at },
      { type: 'done', key: 'missed-mate|fen 4', card, outcome: 'helped', at: at + 5 },
      { type: 'progress', key: 'patterns', entries: { fork: { solved: ['x1'], tries: 1 } }, at },
      { type: 'settings', values: { mateLimit: 2, hardcore: true }, at },
    ]);
    const { applied } = await sync(key, changes);
    expect(applied).toBe(5);
    expect((await sync(key, changes)).applied).toBe(5);
    expect(db.listMistakes().map(({ fen, box, dueAt }) => [fen, box, dueAt])).toEqual([['fen 6', 0, 0], ['fen 4', 1, at + 4 * HOUR]]);
    expect(db.listDone()).toEqual([{ key: 'missed-mate|fen 4', card, times: 2, at: at + 5, outcome: 'helped' }]);
    expect(db.readMemory()).toMatchObject({ patterns: { fork: { solved: ['x1'], tries: 1 } }, settings: { mateLimit: 2, hardcore: true } });

    // The rest follows, together with one that was sent before.
    const next = await sync(key, [...changes.slice(4), ...number([{ type: 'done', key: 'fork|x1', card: { from: 'pattern' }, outcome: 'clean', at }], 6)]);
    expect(next.applied).toBe(6);
    expect(db.listDone().map(({ key }) => key)).toEqual(['missed-mate|fen 4', 'fork|x1']);
    // Another phone counts from the beginning.
    const another = await connect();
    expect((await sync(another, number([{ type: 'done', key: 'fork|x1', card: { from: 'pattern' }, outcome: 'clean', at }]))).applied).toBe(1);
    expect(db.listDone().find((one) => one.key === 'fork|x1')?.times).toBe(2);
  });

  it('come to the same result', async () => {
    const { id } = db.addGame(game('a'));
    db.saveReview(id, review([4, 6, 8]));
    const key = await connect();
    const { parts } = await sync(key);
    const at = Date.now();
    const changes: Change[] = [
      { type: 'attempt', kind: 'missed-mate', fen: 'fen 4', solved: true, at },
      { type: 'done', key: 'missed-mate|fen 4', card: { from: 'game' }, outcome: 'clean', at },
      { type: 'attempt', kind: 'missed-mate', fen: 'fen 6', solved: false, at: at + 1 },
      { type: 'done', key: 'missed-mate|fen 6', card: { from: 'game' }, outcome: 'shown', at: at + 1 },
      { type: 'attempt', kind: 'missed-mate', fen: 'fen 4', solved: true, at: at + 2 },
      { type: 'progress', key: 'lessons', entries: { 'mate:back': { right: 1, of: 1, last: at } }, at },
      { type: 'today', today: { day: '2026-12-26', index: 1, results: [true], cards: [{ from: 'game' }] }, at },
    ];
    let mistakes = parts['mistakes'] as Mistake[];
    let done = parts['done'] as ReturnType<Database['listDone']>;
    let memory = parts['memory'] as Record<string, unknown>;
    for (const change of changes) {
      if (change.type === 'attempt') mistakes = attempted(mistakes, change);
      else if (change.type === 'done') done = finishedToo(done, change);
      else memory = remembered(memory, change);
    }
    await sync(key, number(changes));
    const byId = (list: Mistake[]) => list.toSorted((a, b) => a.id.localeCompare(b.id));
    expect(byId(db.listMistakes())).toEqual(byId(mistakes));
    expect(db.listDone()).toEqual(done);
    expect(db.readMemory()).toEqual(memory);
  });

  it('leaves out what makes no sense, or what a phone has no business with, and nothing else', async () => {
    const said = vi.spyOn(console, 'error').mockReturnValue();
    const key = await connect();
    db.writeMemory('settings', { names: ['me'] });
    const changes = [
      { n: 1, at: 1, type: 'progress', key: 'rules', entries: {} },
      { n: 2, at: 1, type: 'settings', values: { mateLimit: 99 } },
      { n: 3, at: 1, type: 'settings', values: { mateLimit: 2, names: ['somebody else'] } },
      { n: 4, at: 1, type: 'something from a newer app' },
      { n: 5, at: 1, type: 'settings', values: { hardcore: 'very' } },
    ];
    // It does not hold up the others, and is not sent again.
    expect((await sync(key, changes as unknown as Numbered[])).applied).toBe(5);
    expect(db.readMemory()).toEqual({ settings: { names: ['me'], mateLimit: 2 } });
    expect(said).toHaveBeenCalledTimes(4);
    said.mockRestore();
    expect((await post('/api/sync', { protocol: PROTOCOL, changes: [{ n: 0 }], have: {} }, key)).status).toBe(400);
    expect((await post('/api/sync', { protocol: PROTOCOL + 1, changes: [], have: {} }, key)).status).toBe(409);
    expect((await api.request('/api/sync', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: 'nonsense' })).status).toBe(400);
    for (const path of ['/api/coach', '/api/games', '/api/chatgpt/sign-in', '/api/memory']) expect((await api.request(path)).status).toBe(404);
  });

  it('count a result also when a longer look has found another kind of mistake there', async () => {
    const { id } = db.addGame(game('a'));
    const other = (kind: 'blunder' | 'missed-mate') => ({ ...review([4]), mistakes: review([4]).mistakes.map((mistake) => ({ ...mistake, kind })) });
    db.saveReview(id, other('blunder'));
    const key = await connect();
    db.saveReview(id, other('missed-mate'));
    const at = Date.now();
    await sync(key, number([{ type: 'attempt', kind: 'blunder', fen: 'fen 4', solved: true, at }]));
    expect(db.listMistakes()).toMatchObject([{ kind: 'missed-mate', box: 1, dueAt: at + 4 * HOUR }]);
  });

  it('tell a page that is open on the Mac when something new has come', async () => {
    const key = await connect();
    const lesson = number([{ type: 'progress', key: 'lessons', entries: { 'mate:back': { right: 1, of: 1, last: 5 } }, at: 5 }]);
    await sync(key);
    expect(db.brought).toBe(0);
    await sync(key, lesson);
    const { brought } = db;
    expect(brought).toBeGreaterThan(0);
    // The answer was lost, so it comes again.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await sync(key, lesson);
    expect(db.brought).toBe(brought);
  });

  it('show what went across, and whether the phone has everything', async () => {
    const { id } = db.addGame(game('a'));
    db.saveReview(id, review([4]));
    const key = await connect();
    const phone = db.listPhones()[0]!.id;
    const end = (meeting: number, came: Moved[], by = key) => post(`/api/sync/${meeting}`, { came }, by);
    expect(waitingFor(db, phone)).toEqual({ waiting: null });
    const first = await sync(key);
    // It has only said that it is there, and not yet that it has kept everything.
    expect(waitingFor(db, phone)).toEqual({ waiting: null });
    await end(first.meeting!, [{ what: 'games', n: 1, which: [id] }]);
    expect(waitingFor(db, phone)).toEqual({ waiting: { games: 0, other: false } });
    db.writeMemory('rules', 7);
    expect(waitingFor(db, phone)).toEqual({ waiting: { games: 0, other: false } });
    expect(db.listMeetings()).toMatchObject([{ phone, sent: [], came: [{ what: 'games', n: 1, which: [id] }] }]);

    db.addGame(game('b'));
    expect(waitingFor(db, phone)).toEqual({ waiting: { games: 1, other: true } });
    const at = Date.now();
    const second = await sync(key, number([{ type: 'attempt', kind: 'missed-mate', fen: 'fen 4', solved: true, at }, { type: 'done', key: 'missed-mate|fen 4', card: { from: 'game' }, outcome: 'clean', at }]), first.stamps);
    expect(db.listMeetings()[0]).toMatchObject({ sent: [{ what: 'done', n: 1, which: ['missed-mate|fen 4'] }], came: [] });
    await end(second.meeting!, []);
    expect(waitingFor(db, phone)).toEqual({ waiting: { games: 0, other: false } });

    // When nothing went across there is nothing to show, and what is there still counts.
    for (let i = 0; i < 3; i++) await end((await sync(key, [], second.stamps)).meeting!, []);
    expect(db.listMeetings()).toHaveLength(2);
    expect(waitingFor(db, phone)).toEqual({ waiting: { games: 0, other: false } });
    // It is nobody else's business.
    const other = await connect();
    await end(second.meeting!, [{ what: 'today', n: 1 }], other);
    expect((await end(second.meeting!, [], 'nobody')).status).toBe(401);
    expect(db.listMeetings()).toHaveLength(2);
    db.removePhone(phone);
    expect(db.listMeetings()).toEqual([]);
  });

  it('keep the last thirty times that something went across', async () => {
    const key = await connect();
    for (let i = 1; i <= 34; i++) await post(`/api/sync/${(await sync(key)).meeting}`, { came: [{ what: 'games', n: i }] }, key);
    const list = db.listMeetings();
    expect(list).toHaveLength(30);
    expect([list[0]!.came[0]!.n, list.at(-1)!.came[0]!.n]).toEqual([34, 5]);
  });

  it('say how far a new phone has come, and are not confused by one that is connected', async () => {
    const steps: string[] = [];
    api = createPhoneApi(db, pairing, (step) => steps.push(step));
    await api.request('/api/hello');
    expect(steps).toEqual([]);
    await api.request('/api/hello?new');
    await connect();
    expect(steps).toEqual(['trusted', 'connected']);
  });
});

describe('the door for phones', () => {
  let directory: string;
  let db: Database;
  let phone: PhoneAccess;
  let port: number;
  const before = process.env['TABIYA_DATA_DIR'];
  /** The first line of the answer to a request that no browser would make. */
  const raw = (to: number, line: string) =>
    new Promise<string>((resolve, reject) => {
      const socket = connectTo(to, '127.0.0.1', () => socket.write(`${line}\r\nHost: localhost\r\nConnection: close\r\n\r\n`));
      let text = '';
      socket.on('data', (data) => (text += data)).on('end', () => resolve(text.split('\r\n')[0]!)).on('error', reject);
    });
  beforeEach(async () => {
    directory = mkdtempSync(join(tmpdir(), 'tabiya-door-test-'));
    // With a folder of its own it never touches what starts at the login.
    process.env['TABIYA_DATA_DIR'] = directory;
    db = new Database(':memory:');
    port = await freePort();
    phone = new PhoneAccess(db, port, 'localhost');
  });
  afterEach(async () => {
    await phone.end();
    db.close();
    if (before === undefined) delete process.env['TABIYA_DATA_DIR'];
    else process.env['TABIYA_DATA_DIR'] = before;
    rmSync(directory, { recursive: true, force: true });
  });

  it('is shut until it is opened, and stands no odd request can bring down', async () => {
    expect(await phone.status(true)).toMatchObject({ on: false, start: null, problem: null, meetings: [] });
    await expect(raw(port + 1, 'GET / HTTP/1.1')).rejects.toThrow();
    await phone.turn(true);
    // The page to begin with is only there while a phone is being set up.
    expect(await phone.status(false)).toMatchObject({ on: true, start: null });
    await expect(raw(port + 2, 'GET / HTTP/1.1')).rejects.toThrow();
    const { start } = await phone.status(true);
    expect(start?.url).toBe(`http://localhost:${port + 2}/?c=${start?.code}`);
    expect(await raw(port + 2, 'GET / HTTP/1.1')).toContain('200');
    for (const path of ['//', '/%', '/../../etc/passwd', 'http://[', '*']) expect(await raw(port + 2, `GET ${path} HTTP/1.1`), path).toMatch(/ 40[04] /);
    expect(await raw(port + 2, 'GET /?c=%22%3E%3Cscript%3E HTTP/1.1')).toContain('200');
    expect(await phone.status(true)).toMatchObject({ on: true, step: 'opened' });
    await phone.turn(false);
    expect(await phone.status(true)).toMatchObject({ on: false, start: null, step: 'none' });
    await expect(raw(port + 1, 'GET / HTTP/1.1')).rejects.toThrow();
  });

  it('answers also when it is shut again while it is still opening', async () => {
    await phone.turn(true);
    const waiting = phone.status(true);
    await phone.turn(false);
    expect(await waiting).toMatchObject({ start: null });
    expect(await phone.status(true)).toMatchObject({ on: false, problem: null });
    await phone.turn(true);
    expect((await phone.status(true)).start?.code).toHaveLength(8);
  });

  it('says when another program is in the way, and opens once it is gone', async () => {
    const other = createPlain();
    await new Promise<void>((resolve) => void other.listen(port + 1, '127.0.0.1', resolve));
    await phone.turn(true);
    expect(await phone.status(false)).toMatchObject({ on: false, problem: `Another program uses port ${port + 1}.` });
    await new Promise((resolve) => other.close(resolve));
    // As after the next start of the server, or half a minute later.
    await phone.resume();
    expect(await phone.status(false)).toMatchObject({ on: true, problem: null });

    const second = createPlain();
    await new Promise<void>((resolve) => void second.listen(port + 2, '127.0.0.1', resolve));
    expect(await phone.status(true)).toMatchObject({ on: true, start: null, problem: `Another program uses port ${port + 2}.` });
    await new Promise((resolve) => second.close(resolve));
    const { problem, start } = await phone.status(true);
    expect(problem).toBeNull();
    expect(start?.code).toHaveLength(8);
  });
});

describe('the certificate', () => {
  let directory: string;
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'tabiya-certificate-test-'));
  });
  afterEach(() => rmSync(directory, { recursive: true, force: true }));

  it('is what an iPhone asks for, and good for one name only', async () => {
    const folder = join(directory, 'phone');
    const { cert, root } = await certificateFor(folder, 'tabiya.local');
    const [server, authority] = [new X509Certificate(cert), new X509Certificate(root)];
    expect(server.subjectAltName).toBe('DNS:tabiya.local');
    expect(server.checkHost('tabiya.local')).toBe('tabiya.local');
    expect(server.keyUsage).toEqual(['1.3.6.1.5.5.7.3.1']);
    expect(server.checkIssued(authority) && server.verify(authority.publicKey)).toBe(true);
    expect((server.validToDate.getTime() - server.validFromDate.getTime()) / DAY).toBeLessThanOrEqual(825);
    expect(authority.ca).toBe(true);
    expect(authority.subject).toBe(`CN=${TITLE}`);
    // Critical, and with the one name it may be used for.
    expect(authority.toString()).toBeTruthy();
    expect(Buffer.from(root).includes(Buffer.from('tabiya.local'))).toBe(true);
    for (const file of ['root.key', 'server.key']) expect(statSync(join(folder, file)).mode & 0o777).toBe(0o600);
    expect(statSync(folder).mode & 0o777).toBe(0o700);
  });

  it('stays the same until it runs out, and then the phone does not have to trust anything new', async () => {
    const first = await certificateFor(directory, 'tabiya.local');
    expect(await certificateFor(directory, 'tabiya.local')).toEqual(first);
    const later = await certificateFor(directory, 'tabiya.local', Date.now() + 760 * DAY);
    expect(later.cert).not.toBe(first.cert);
    expect(later.root).toEqual(first.root);
    expect((await certificateFor(directory, 'other.local')).root).not.toEqual(first.root);
  });

  it('is trusted by whoever trusts its root', async () => {
    const { key, cert, root } = await certificateFor(directory, 'localhost');
    const server = createServer({ key, cert }, (_, response) => void response.end('hello'));
    await new Promise<void>((resolve) => void server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const ask = (ca?: string) =>
      new Promise<string>((resolve) => {
        const sent = request({ host: '127.0.0.1', servername: 'localhost', port, path: '/', ...(ca && { ca }) }, (response) => {
          response.resume();
          resolve(String(response.statusCode));
        });
        sent.on('error', (error: NodeJS.ErrnoException) => resolve(error.code ?? error.message));
        sent.end();
      });
    expect(await ask(new X509Certificate(root).toString())).toBe('200');
    expect(await ask()).not.toBe('200');
    server.close();
  });

  it('comes to the phone as a profile with the root in it, and no key', async () => {
    const { root } = await certificateFor(directory, 'tabiya.local');
    const text = profile(root, 'tabiya.local');
    expect(Buffer.from(/<data>(.+)<\/data>/.exec(text)![1]!, 'base64')).toEqual(root);
    expect(text).toContain('com.apple.security.root');
    expect(text).not.toContain('PRIVATE');
    expect(text).not.toContain(readFileSync(join(directory, 'root.key'), 'utf8').split('\n')[1]!);
  });
});

describe('the home network', () => {
  it('lets in addresses from the home, and no others', () => {
    for (const address of ['192.168.1.20', '::ffff:192.168.1.20', '10.0.0.3', '172.20.10.2', '169.254.3.4', '127.0.0.1']) expect(isNear(address), address).toBe(true);
    for (const address of ['8.8.8.8', '172.32.0.1', '192.169.1.1', '::1', '::ffff:8.8.8.8', '2001:db8::1', undefined, '', 'nonsense']) expect(isNear(address), address).toBe(false);
  });

  const six = (address: string) => ({ address, internal: false, family: 'IPv6' as const, netmask: '', mac: '', cidr: null, scopeid: 0 });

  it('lets in the newer addresses only from right next door', () => {
    const own = { en0: [six('2001:db8:1:2::5')], utun4: [six('2001:db8:9:9::5')] };
    for (const address of ['2001:db8:1:2:aaaa::7', 'fe80::1%en0', 'FE80::1']) expect(isNear(address, own), address).toBe(true);
    for (const address of ['2001:db8:1:3::7', '2001:db8:9:9::7', '2a00::1']) expect(isNear(address, own), address).toBe(false);
  });

  it('is found on the hotspot of an iPhone, whichever addresses that gives', () => {
    const four = (address: string) => ({ address, internal: false, family: 'IPv4' as const, netmask: '', mac: '', cidr: null });
    expect(homeAddress({ en0: [six('fe80::1'), four('172.20.10.3'), six('2001:db8::5')] })).toBe('172.20.10.3');
    // The mobile network has the newer addresses only.
    expect(homeAddress({ en0: [six('fe80::1'), six('2001:db8::5'), four('192.0.0.2')] })).toBe('2001:db8::5');
    expect(homeAddress({ en0: [six('fe80::1'), six('2001:db8::5')] })).toBe('2001:db8::5');
    // A cable to nowhere is no network.
    expect(homeAddress({ en5: [six('fe80::1')] })).toBeNull();
  });

  it('finds the address that the router gave to this Mac', () => {
    const one = (address: string, internal = false) => ({ address, internal, family: 'IPv4' as const, netmask: '', mac: '', cidr: null });
    expect(homeAddress({ lo0: [one('127.0.0.1', true)], utun4: [one('10.8.0.2')], en0: [one('192.168.1.5')] })).toBe('192.168.1.5');
    expect(homeAddress({ en5: [one('169.254.9.9')], en0: [one('192.168.1.5')] })).toBe('192.168.1.5');
    expect(homeAddress({ utun4: [one('10.8.0.2')] })).toBeNull();
    expect(homeAddress({ en0: [one('80.12.3.4')] })).toBeNull();
  });
});

describe('what the Mac writes for others to read', () => {
  it('puts the code into the page that a new phone opens, and nothing that could run', () => {
    const text = startPage('https://tabiya.local:4641', 'ABCD2345');
    expect(text).toContain("'/?c=ABCD2345'");
    expect(text).toContain('Certificate Trust Settings');
  });

  it('is kept running by macOS, with the node that is there now', () => {
    const text = agent('/opt/some & where/bin/node');
    expect(text).toContain('<string>/opt/some &amp; where/bin/node</string><string>server/start.ts</string>');
    expect(text).toContain('<key>NO_OPEN</key>');
    expect(text).toContain('<key>KeepAlive</key><true/>');
    expect(text).toContain('<key>TABIYA_KEPT</key>');
  });
});
