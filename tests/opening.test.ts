// What a review says about the opening of a game.
import { expect, it } from 'vitest';
import type { Color } from '../shared/types.ts';
import { importPgn } from '../src/chess/pgn.ts';
import { loadBook } from '../src/play/openings.ts';
import type { Review } from '../src/review/analyse.ts';
import { answerTo, askAbout, openingIn } from '../src/review/opening.ts';
import { lineFromSan, wordsOf } from './helpers.ts';
import { reviewedGame, type Thought } from './reviewed.ts';

const book = await loadBook();
const seen = (moves: string, side: Color | null) => openingIn(lineFromSan(moves), book, side);

it('is named by the last position that has a name, and begins with the turn of the user', () => {
  expect(seen('e4 d6 Nf3 Bg4 Bc4 c6 O-O', 'white')).toMatchObject({ name: 'Zukertort Opening: Wade Defense', ply: 4, turn: 4, against: true, lesson: null });
  expect(seen('e4 d6 Nf3 Bg4 Bc4 c6 O-O', 'black')).toMatchObject({ turn: 5, against: false });
  expect(seen('a3', 'white')?.name).toBe("Anderssen's Opening");
  expect(openingIn(lineFromSan(''), book, 'white')).toBeNull();
});

it('is something to play against when the other side chose it', () => {
  const asked = (moves: string, side: Color | null) => askAbout(seen(moves, side)!);
  expect(asked('e4 c6', 'white')).toBe('How do I play against the Caro-Kann Defense?');
  expect(asked('e4 c6', 'black')).toBe('How do I play the Caro-Kann Defense?');
  expect(asked('e4 e5 Qh5', 'black')).toBe("How do I play against the King's Pawn Game: Wayward Queen Attack?");
  expect(asked('e4 e5 Nf3 Nf6', 'white')).toBe("How do I play against Petrov's Defense?");
  expect(asked('e4 e5 Nf3 Nc6 Bc4 Bc5', null)).toBe('What is the idea of the Italian Game: Giuoco Piano?');
});

it('has the lesson for the side of the user', () => {
  expect(seen('e4 e5 Nf3 d6', 'white')?.lesson?.id).toBe('philidor');
  expect(seen('e4 e5 Nf3 d6', null)?.lesson).toBeNull();
});

it('says what the best answer is, and what was played', () => {
  const said = (moves: string, turn: number, thoughts: Record<number, Thought>, ply = turn) => {
    const game = reviewedGame(moves, 'white', thoughts);
    return wordsOf(answerTo(importPgn(game.pgn).games[0]!.line, game.review as Review, { ply, turn }));
  };
  const best = { cp: 110, line: 'd4 e6 h3 Bxf3' };
  expect(said('e4 d6 Nf3 Bg4 Bc4 c6', 4, { 4: best, 5: { cp: 20, line: 'e6' } })).toMatch(/^The best move is d4\. Takes space in the centre .*You played Bc4\. That is weaker\.$/s);
  expect(said('e4 d6 Nf3 Bg4 d4 e6', 4, { 4: best })).toMatch(/You played it\.$/);
  expect(said('e4 d6 Nf3 Bg4', 4, {})).toBe('');
  // When the other side moves first from the named position, that move is said as well.
  expect(said('e4 d6 Nf3 Bg4 d4 e6', 4, { 4: best }, 3)).toMatch(/^After Bg4 the best move is d4\. /);
});
