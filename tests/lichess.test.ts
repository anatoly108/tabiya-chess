import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { roundPgn } from './round.ts';

type Lichess = typeof import('../server/lichess.ts');
let lichess: Lichess;
let asked: string[];
let busy: number;
let most: number;
/** What Lichess answers to a path, as text or as a status. */
let answers: Record<string, string | number>;

const event = (id: string, name: string, tier: number, rounds: { round?: object; roundToLink?: object }, format = '9-round Swiss') => ({
  tour: { id, name, url: `https://lichess.org/broadcast/x/${id}`, tier, dates: [1, 2], info: { format, tc: '15 min', location: 'Somewhere', players: 'Berg, Holm' } },
  ...rounds,
});
const round = (name: string, state: 'live' | 'over' | 'soon', startsAt = 1) => ({ id: 'abcdefgh', name, startsAt, ...(state === 'live' ? { ongoing: true } : state === 'over' ? { finished: true } : {}) });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 26, 12));
  asked = [];
  busy = most = 0;
  answers = {};
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const path = url.replace('https://lichess.org/api/broadcast', '');
    asked.push(path);
    // Nothing about the user goes along.
    expect(init.headers).toEqual({ 'User-Agent': 'Tabiya (local chess trainer)' });
    most = Math.max(most, ++busy);
    await new Promise((resolve) => setTimeout(resolve, 5));
    busy--;
    const answer = answers[path] ?? 404;
    return typeof answer === 'number' ? new Response('', { status: answer }) : new Response(answer);
  });
  // The memory of what was asked before belongs to the module.
  vi.resetModules();
  lichess = await import('../server/lichess.ts');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);

test('sorts what is on, what comes and what is over, the strongest first', async () => {
  answers['/top'] = JSON.stringify({
    active: [
      event('aaaaaaaa', 'Village Open', 3, { round: round('Round 2', 'live') }),
      event('bbbbbbbb', 'Between rounds', 5, { round: round('Round 4', 'soon', 50), roundToLink: round('Round 3', 'over') }),
      event('cccccccc', 'Machines', 5, { round: round('Round 1', 'live') }, '16-engine double round-robin'),
      event('dddddddd', 'Also strong', 5, { round: round('Round 1', 'live') }),
      event('eeeeeeee', 'Starts later', 5, { round: round('Round 1', 'soon', 90) }),
      event('ffffffff', 'Starts first', 5, { round: round('Round 1', 'soon', 40) }),
      event('gggggggg', 'All played', 4, { round: round('Round 9', 'over') }),
    ],
    past: { currentPageResults: [event('hhhhhhhh', 'Last week', 5, { round: round('Final', 'over') })] },
  });
  const { now, soon, over } = await lichess.tournaments();
  expect(now.map((t) => t.name)).toEqual(['Also strong', 'Between rounds', 'Village Open']);
  // The round to look at is the last one played, and the next one is told apart.
  expect(now[1]).toMatchObject({ round: { name: 'Round 3', state: 'over' }, next: { name: 'Round 4', startsAt: 50 } });
  expect(soon.map((t) => t.name)).toEqual(['Starts first', 'Starts later']);
  expect(over.map((t) => t.name)).toEqual(['Last week', 'All played']);
});

test('calls every round by the same name, whatever the organisers call it', async () => {
  const names = ['Ronda 5', 'Round 5 | Group Phase', '5. Runde', 'Round 5', 'Final | Game 2', 'Tour final', '3 dage'];
  answers['/aaaaaaaa'] = JSON.stringify({
    tour: event('aaaaaaaa', 'Village Open', 3, {}).tour,
    rounds: names.map((name) => round(name, 'over')),
    group: { name: 'Village', tours: [{ id: 'aaaaaaaa', name: 'Open | Boards 1-4' }] },
  });
  const { rounds, parts } = await lichess.tournament('aaaaaaaa');
  expect(rounds.map((r) => r.name)).toEqual(['Round 5', 'Round 5, Group Phase', 'Round 5', 'Round 5', 'Final, Game 2', 'Tour final', '3 dage']);
  expect(parts[0]!.name).toBe('Open, Boards 1-4');
});

test('asks one thing at a time, and nothing twice', async () => {
  answers['/aaaaaaaa'] = JSON.stringify({ tour: event('aaaaaaaa', 'Village Open', 3, {}).tour, rounds: [round('Round 1', 'over'), round('Round 2', 'soon')], group: null });
  answers['/round/bbbbbbbb.pgn'] = roundPgn();
  const [first, again, pgn] = await Promise.all([lichess.tournament('aaaaaaaa'), lichess.tournament('aaaaaaaa'), lichess.roundPgn('bbbbbbbb')]);
  expect(first).toEqual(again);
  expect(first.rounds.map((r) => r.state)).toEqual(['over', 'soon']);
  expect(pgn).toContain('gameTrap');
  expect(asked).toEqual(['/aaaaaaaa', '/round/bbbbbbbb.pgn']);
  expect(most).toBe(1);
});

test('looks again until the round is over, and keeps it from then on', async () => {
  const page = (state: 'live' | 'over') => JSON.stringify({ tour: event('aaaaaaaa', 'Village Open', 3, {}).tour, rounds: [round('Round 1', state)], group: null });
  const pgns = () => asked.filter((path) => path.endsWith('.pgn')).length;
  answers['/aaaaaaaa'] = page('live');
  answers['/round/abcdefgh.pgn'] = roundPgn();
  await lichess.tournament('aaaaaaaa');
  await lichess.roundPgn('abcdefgh');
  await lichess.roundPgn('abcdefgh');
  expect(pgns()).toBe(1);
  // Every game so far has a result, but there may be more to come.
  later(0.5);
  answers['/round/abcdefgh.pgn'] = roundPgn().replaceAll('*', '1-0');
  expect(await lichess.roundPgn('abcdefgh')).not.toContain('"*"');
  later(2);
  await lichess.roundPgn('abcdefgh');
  expect(pgns()).toBe(3);
  // What was fetched before the end is not the last word.
  answers['/aaaaaaaa'] = page('over');
  await lichess.tournament('aaaaaaaa');
  later(0.5);
  await lichess.roundPgn('abcdefgh');
  expect(pgns()).toBe(4);
  later(60);
  await lichess.roundPgn('abcdefgh');
  expect(pgns()).toBe(4);
});

test('stays quiet for a minute when Lichess asks for it', async () => {
  answers['/round/bbbbbbbb.pgn'] = roundPgn();
  await lichess.roundPgn('bbbbbbbb');
  later(1);
  answers['/round/bbbbbbbb.pgn'] = 429;
  // What is known already is better than nothing.
  expect(await lichess.roundPgn('bbbbbbbb')).toContain('gameTrap');
  await expect(lichess.tournament('aaaaaaaa')).rejects.toThrow('Lichess asks for a short break. Try again in a minute.');
  expect(asked).toHaveLength(2);
  later(1.1);
  await expect(lichess.tournament('aaaaaaaa')).rejects.toThrow('Lichess does not have this tournament.');
  expect(asked).toHaveLength(3);
});

test('says what is wrong instead of breaking', async () => {
  answers['/aaaaaaaa'] = '<html>';
  await expect(lichess.tournament('aaaaaaaa')).rejects.toThrow('Lichess sent something this app cannot read.');
  answers['/search?q=nobody%20%26%20co'] = 500;
  await expect(lichess.findTournaments('nobody & co')).rejects.toThrow('Lichess did not answer. Try again in a few minutes.');
  await expect(lichess.tournament('../user')).rejects.toThrow();
  expect(asked).toEqual(['/aaaaaaaa', '/search?q=nobody%20%26%20co']);
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
  await expect(lichess.tournaments()).rejects.toThrow('Lichess could not be reached. Check your internet connection.');
});
