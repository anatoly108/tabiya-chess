// What openings are called, how they go, and where they came up in the user's own games.
import { describe, expect, it } from 'vitest';
import type { Color, GameSummary } from '../shared/types.ts';
import { LESSONS } from '../src/data/repertoire.ts';
import { familiesOf, gamesWith, keyFor, keyIn, lessonsOn, lineFor, metAs, namesOf, pageOf, tally, variationsOf } from '../src/openings/names.ts';
import { findOpenings } from '../src/play/openings.ts';
import { sideOf } from '../src/practice/heart.ts';
import { loadBook } from './helpers.ts';

const book = loadBook();
const all = book.all();
let n = 0;
const game = (opening: string | null, side: Color | null = 'white', result = '1-0'): GameSummary => ({
  id: `game-${++n}`, source: 'imported', addedAt: n, white: 'a', black: 'b', result, playedOn: null, opening, plies: 40, side, ratings: { white: null, black: null }, control: null, reviewed: false, strength: 0, accuracy: null, counts: null,
});
const sans = (key: string) => lineFor(key, all)?.plies.map(({ san }) => san).join(' ');

describe('openings from the user’s games', () => {
  const games = [
    game('Italian Game: Giuoco Piano', 'white', '0-1'),
    game('Scandinavian Defense', 'white'),
    game('Italian Game'),
    game('Italian Game: Giuoco Piano', 'white', '1/2-1/2'),
    game('Italian Game: Two Knights Defense, Knight Attack'),
    game("Van't Kruijs Opening", 'black', '0-1'),
    game('Italian Game: Hungarian Defense', 'black'),
    game(null),
    game('Italian Game', null),
  ];

  it('are all there, the most frequent first, with their variations', () => {
    const white = metAs('white', games);
    expect(white.map(({ name, games: own }) => [name, own.length])).toEqual([['Italian Game', 4], ['Scandinavian Defense', 1]]);
    expect(white[0]!.variations.map(({ name, games: own }) => [name, own.length])).toEqual([['Italian Game: Giuoco Piano', 2], ['Italian Game: Two Knights Defense, Knight Attack', 1]]);
    expect(tally(white[0]!.games)).toBe('2 won, 1 drawn, 1 lost');
    expect(white[1]!.variations).toEqual([]);
    // One name alone needs no list of its own. The first one in the list was played last.
    expect(metAs('black', games).map(({ name }) => name)).toEqual(["Van't Kruijs Opening", 'Italian Game: Hungarian Defense']);
    expect(metAs('white', [])).toEqual([]);
  });

  it('are counted with everything that belongs to them, for one side', () => {
    expect(gamesWith(['Italian Game'], 'white', games)).toHaveLength(4);
    expect(gamesWith(['Italian Game: Two Knights Defense'], 'white', games)).toHaveLength(1);
    expect(gamesWith(['Italian Game: Giuoco Pianissimo', 'Italian Game: Giuoco Piano'], 'white', games)).toHaveLength(2);
    expect(gamesWith(['Italian'], 'white', games)).toHaveLength(0);
  });
});

describe('an opening', () => {
  it('goes by its lesson, for the side that has one, or by its name in the book', () => {
    expect(keyFor('Italian Game', 'black', all)).toBe('italian');
    expect(keyFor('Italian Game', 'white', all)).toBe('book:Italian Game');
    expect(keyFor('Italian Game: Giuoco Piano', 'white', all)).toBe('giuoco-piano');
    // A lesson that also covers this one is about another line.
    expect(keyFor('Italian Game: Giuoco Pianissimo', 'white', all)).toBe('book:Italian Game: Giuoco Pianissimo');
    expect(sans('book:Italian Game: Giuoco Pianissimo')).toBe('e4 e5 Nf3 Nc6 Bc4 Bc5 d3');
    expect(sans('italian')).toBe(LESSONS.find(({ id }) => id === 'italian')!.moves.join(' '));
    expect(lineFor('book:Nothing', all)).toBeNull();
    expect(lineFor('book:Italian Game', all)).toBe(lineFor('book:Italian Game', all));
  });

  it('has moves to show for every name in the book, and for every family', () => {
    for (const { name } of [...all, ...familiesOf(all)]) for (const side of ['white', 'black'] as const) expect(lineFor(keyFor(name, side, all), all)?.plies.length, name).toBeGreaterThan(0);
  });

  it('has an address in plain letters that leads back to it', () => {
    expect(pageOf('caro-kann', 'white')).toBe('/learn/openings/caro-kann');
    expect(pageOf("book:Italian Game: Two Knights Defense, Modern Bishop's Opening", 'black')).toBe('/learn/openings/book:italian-game-two-knights-defense-modern-bishops-opening?side=black');
    const addresses = all.map(({ name }) => pageOf(`book:${name}`, 'white'));
    // No two names have the same one, so it is enough to go back from some of them.
    expect(new Set(addresses).size).toBe(all.length);
    for (let i = 0; i < all.length; i += 40) expect(keyIn(new URL(addresses[i]!, 'http://x').pathname.split('/')[3]!, all)).toBe(`book:${all[i]!.name}`);
    // With a full stop in it, the server would take it for a file.
    expect(addresses.filter((address) => address.includes('.'))).toEqual([]);
    expect(keyIn('caro-kann', all)).toBe('caro-kann');
    expect(keyIn('book:nonsense', all)).toBeNull();
  });

  it('knows its lessons: the one about it, or those about its parts and about what it is a part of', () => {
    const ids = (name: string, side: Color) => lessonsOn([name], side).map(({ id }) => id);
    expect(ids('Italian Game', 'black')).toEqual(['italian']);
    expect(ids('Italian Game', 'white')).toEqual(['giuoco-piano', 'two-knights', 'play-fried-liver']);
    expect(ids('Caro-Kann Defense: Two Knights Attack', 'white')).toEqual(['caro-kann']);
    expect(ids('Polish Opening', 'white')).toEqual([]);
    for (const lesson of LESSONS) expect(lessonsOn(namesOf(lesson.id), sideOf(lesson))).toContain(lesson);
  });

  it('branches into its variations, one level at a time', () => {
    const italian = variationsOf('Italian Game', all);
    expect(italian[0]).toEqual({ name: 'Italian Game: Two Knights Defense', label: 'Two Knights Defense', size: 41 });
    expect(new Set(italian.map(({ label }) => label)).size).toBe(italian.length);
    expect(variationsOf('Italian Game: Two Knights Defense', all).map(({ label }) => label)).toContain('Fried Liver Attack');
    // All of them together are all there are.
    expect(italian.reduce((sum, { size }) => sum + size, 0)).toBe(all.filter(({ name }) => /^Italian Game[:,]/.test(name)).length);
    expect(variationsOf('Italian Game: Paris Defense', all)).toEqual([]);
    for (const { name } of familiesOf(all)) for (const one of variationsOf(name, all)) expect(all.some((opening) => opening.name === one.name), one.name).toBe(true);
  });

  it('is not left out of a search without a word about it', () => {
    const found = findOpenings('sicilian', [], book)!;
    expect(found.book).toHaveLength(60);
    expect(found.more).toBe(all.filter(({ name }) => /sicilian/i.test(name)).length - 60);
    expect(findOpenings('polish gambit', [], book)!.more).toBe(0);
  });
});
