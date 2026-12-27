// Finding an opening by whatever somebody types.
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../src/data/repertoire.ts';
import { findOpenings, movesTyped } from '../src/play/openings.ts';
import { loadBook } from './helpers.ts';

const book = loadBook();
/** What comes up for a player of White, whose opponent has the black pieces, or the other way round. */
const search = (query: string, user: 'white' | 'black' = 'white') => {
  const found = findOpenings(query, LESSONS.filter(({ bot }) => bot !== user), book)!;
  return { lessons: found.lessons.map(({ name }) => name), book: found.book.map(({ name }) => name) };
};

describe('searching for an opening', () => {
  it('does not mind how it is spelled', () => {
    expect(search('sicillian').lessons).toContain('Sicilian Defense');
    expect(search('Petroff').lessons).toEqual(["Petrov's Defense"]);
    expect(search('carokan').lessons).toContain('Caro-Kann Defense');
    expect(search('grunfeld').lessons).toContain('Grünfeld Defense');
    expect(search('kid', 'black').lessons).toEqual(["King's Indian Defense"]);
    expect(search('spanish').lessons).toEqual(['Ruy Lopez']);
  });

  it('knows what people call it', () => {
    expect(search('scholars mate').book).toContain("King's Pawn Game: Wayward Queen Attack");
    expect(search('Scholar’s mate', 'black').lessons).toEqual(['Scholar\'s Mate attempt']);
  });

  it('takes the first moves instead of a name', () => {
    expect(movesTyped('1. e4 e5 nf3')?.map(({ san }) => san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(movesTyped('1.e4 e5 2.bc4 nf6 3.Nf3 bc5 4.0-0')?.map(({ san }) => san)).toEqual(['e4', 'e5', 'Bc4', 'Nf6', 'Nf3', 'Bc5', 'O-O']);
    expect(movesTyped('italian')).toBeNull();
    expect(movesTyped('e4 e4')).toBeNull();
    const { lessons, book } = search('e4 e5 nf3 nc6 bb5');
    expect(lessons).toEqual(['Ruy Lopez']);
    expect(book.every((name) => name.startsWith('Ruy Lopez'))).toBe(true);
    // Past the end of the book: the last opening on the way.
    expect(search('e4 e5 nf3 nc6 bb5 a6 ba4 nf6 a3 h6').book).toEqual(['Ruy Lopez: Morphy Defense']);
    // The book begins this one with the knight.
    expect(search('e4 d6 nf3 bg4').book).toEqual(['Zukertort Opening: Wade Defense']);
  });

  it('lists nothing twice, and nothing at all for nonsense', () => {
    for (const query of ['scotch', 'e4', 'gambit']) {
      const { lessons, book } = search(query);
      expect(new Set([...lessons, ...book]).size).toBe(lessons.length + book.length);
    }
    expect(search('qwertyuiop')).toEqual({ lessons: [], book: [] });
    expect(findOpenings('  ', LESSONS, book)).toBeNull();
  });
});

describe('openings of the user’s own', () => {
  it('come from both sides of the same moves', () => {
    const own = LESSONS.filter(({ id }) => id.startsWith('play-'));
    expect(own.length).toBeGreaterThan(8);
    for (const lesson of own) {
      const other = LESSONS.find(({ id }) => id === lesson.id.replace('play-', ''))!;
      expect(lesson.bot).not.toBe(other.bot);
      expect(lesson.moves).toEqual(other.moves);
      // What there is to know is written for the other side, not copied.
      expect(lesson.about).not.toBe(other.about);
    }
  });
});
