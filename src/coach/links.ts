// Finds the moves in the coach's answer and works out the position each one belongs to, so
// they can be shown on the board. Anything that is not legal stays plain text.
import { parseSan, makeSanAndPlay } from 'chessops/san';
import { fenOf, positionFromFen, uciOf } from '../chess/core.ts';

export type LinkedMove = {
  text: string;
  uci: string;
  before: string;
  after: string;
  /** How the move is reached: a starting position and every move from there, this one included. */
  from: string;
  line: string[];
};
export type Piece = string | LinkedMove;

const MOVE = /(\d+)(\.{1,3}|…)\s?(?=[KQRBNOa-h])|\b(O-O-O|O-O|0-0-0|0-0|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h](?:x[a-h])?[1-8](?:=[QRBN])?)([+#])?(?![A-Za-z0-9])/g;

export function linkMoves(text: string, starts: readonly string[]): Piece[] {
  const out: Piece[] = [];
  const reachable = [...starts];
  const paths = new Map<string, { from: string; line: string[] }>();
  let current: string | null = null;
  let from = 0;
  let number: { value: number; black: boolean } | null = null;
  let last = 0;
  const push = (piece: Piece) => {
    if (typeof piece === 'string' && typeof out.at(-1) === 'string') out[out.length - 1] += piece;
    else if (piece !== '') out.push(piece);
  };

  for (const match of text.matchAll(MOVE)) {
    if (match[1]) {
      number = { value: Number(match[1]), black: match[2] !== '.' };
      from = match.index;
      last = match.index + match[0].length;
      continue;
    }
    const san = match[3]!.replaceAll('0', 'O') + (match[4] ?? '');
    const end = match.index + match[0].length;
    // A bare square such as "e5" is usually a place, not a pawn move, unless a number leads it.
    const numbered = number !== null && match.index === last;
    const line = current !== null && /^[\s,]*$/.test(text.slice(last, match.index));
    if (/^[a-h][1-8]$/.test(match[3]!) && !numbered && !line) {
      number = null;
      continue;
    }
    const tryFrom = (fen: string): LinkedMove | null => {
      const pos = positionFromFen(fen);
      if (numbered && (pos.fullmoves !== number!.value || (pos.turn === 'black') !== number!.black)) return null;
      const move = parseSan(pos, san.replace(/[+#]$/, ''));
      if (!move) return null;
      const uci = uciOf(pos, move);
      makeSanAndPlay(pos, move);
      const path = paths.get(fen) ?? { from: fen, line: [] };
      return {
        text: text.slice(numbered ? from : match.index, end),
        uci,
        before: fen,
        after: fenOf(pos),
        from: path.from,
        line: [...path.line, uci],
      };
    };
    const candidates = [...(line || numbered ? [current] : []), ...starts, current, ...reachable].filter(
      (fen): fen is string => fen !== null,
    );
    let linked: LinkedMove | null = null;
    for (const fen of candidates) if ((linked = tryFrom(fen))) break;
    if (linked) {
      const begins = numbered ? from : match.index;
      const written = out.reduce((n, p) => n + (typeof p === 'string' ? p : p.text).length, 0);
      push(text.slice(written, begins));
      push(linked);
      current = linked.after;
      reachable.unshift(linked.after);
      if (!starts.includes(linked.after)) paths.set(linked.after, { from: linked.from, line: linked.line });
    } else current = null;
    number = null;
    last = end;
  }
  const written = out.reduce((n, p) => n + (typeof p === 'string' ? p : p.text).length, 0);
  push(text.slice(written));
  return out;
}
