import { readFileSync } from 'node:fs';
import { Book, type BookData } from '../src/chess/book.ts';
import { INITIAL_FEN, parseSanLine } from '../src/chess/core.ts';
import { extend, newLine } from '../src/chess/game.ts';

export const loadBook = () =>
  new Book(JSON.parse(readFileSync('src/data/openings.json', 'utf8')) as BookData);

export const lineFromSan = (moves: string, startFen = INITIAL_FEN) => {
  const parsed = parseSanLine(startFen, moves.split(' ').filter(Boolean));
  if (!parsed) throw new Error(`Illegal test line: ${moves}`);
  return extend(newLine(startFen), parsed.map((m) => m.uci));
};
