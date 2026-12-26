import { readFileSync } from 'node:fs';
import { Book, type BookData } from '../src/chess/book.ts';
import { INITIAL_FEN, legalMoves, parseSanLine, positionFromFen, sanLine, sanOf } from '../src/chess/core.ts';
import { extend, newLine } from '../src/chess/game.ts';
import type { Said } from '../src/ui/MoveName.tsx';

export const loadBook = () =>
  new Book(JSON.parse(readFileSync('src/data/openings.json', 'utf8')) as BookData);

export const lineFromSan = (moves: string, startFen = INITIAL_FEN) => {
  const parsed = parseSanLine(startFen, moves.split(' ').filter(Boolean));
  if (!parsed) throw new Error(`Illegal test line: ${moves}`);
  return extend(newLine(startFen), parsed.map((m) => m.uci));
};

/** What a sentence says, without the lines that can be played after it. */
export const wordsOf = (said: Said) => said.map((part) => (typeof part === 'string' ? part : 'uci' in part ? sanOf(part.fen, part.uci) : 'line' in part ? '' : part.text)).join('').replace(/\s+/g, ' ').trimEnd();
/** The lines that can be played, as moves. */
export const linesOf = (said: Said) => said.flatMap((part) => (typeof part === 'object' && 'line' in part ? [sanLine(part.fen, part.line).join(' ')] : []));

/** The move written like this, with or without its + or #. */
export function uciOf(fen: string, san: string): string {
  const move = legalMoves(positionFromFen(fen)).find((m) => m.san.replace(/[+#]$/, '') === san.replace(/[+#]$/, ''));
  if (!move) throw new Error(`${san} is not legal in ${fen}`);
  return move.uci;
}
