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

/**
 * Reads an answer paragraph by paragraph. What one says goes on in the next, so the reader keeps
 * its place. The first of `starts` is the position the question is about.
 */
export function moveReader(starts: readonly string[]): (paragraph: string) => Piece[] {
  const [root, ...others] = starts;
  const reachable: string[] = [];
  const paths = new Map<string, { from: string; line: string[] }>();
  /** Where the last move led, or null when it could not be placed. */
  let current: string | null = null;

  return (text) => {
    const out: Piece[] = [];
    let from = 0;
    let number: { value: number; black: boolean } | null = null;
    /** Where the last move or move number ended. */
    let last: number | null = null;
    let written = 0;
    const push = (piece: Piece) => {
      if (piece === '') return;
      written += (typeof piece === 'string' ? piece : piece.text).length;
      out.push(piece);
    };

    for (const match of text.matchAll(MOVE)) {
      const end = match.index + match[0].length;
      const follows: boolean = last !== null && /^[\s,]*$/.test(text.slice(last, match.index));
      if (match[1]) {
        number = { value: Number(match[1]), black: match[2] !== '.' };
        from = match.index;
        last = end;
        continue;
      }
      const san = match[3]!.replaceAll('0', 'O') + (match[4] ?? '');
      const numbered = number !== null && match.index === last;
      // A bare square such as "e5" is usually a place, not a pawn move, unless it is part of a line.
      if (/^[a-h][1-8]$/.test(match[3]!) && !numbered && !(follows && current)) {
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
      // In "9.Qd2 Nd4" the second move only makes sense after the first, so when that one could not
      // be placed this one cannot either.
      const lost = follows && !numbered && current === null;
      const candidates: (string | null | undefined)[] = lost
        ? []
        : follows || numbered
          ? [current, root, ...reachable, ...others]
          : [root, current, ...reachable, ...others];
      let linked: LinkedMove | null = null;
      for (const fen of candidates) if (fen && (linked = tryFrom(fen))) break;
      if (linked) {
        push(text.slice(written, numbered ? from : match.index));
        push(linked);
        reachable.unshift(linked.after);
        if (!starts.includes(linked.after)) paths.set(linked.after, { from: linked.from, line: linked.line });
      }
      current = linked?.after ?? null;
      number = null;
      last = end;
    }
    push(text.slice(written));
    return out;
  };
}
