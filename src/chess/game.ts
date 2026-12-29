import { makeSanAndPlay } from 'chessops/san';
import { INITIAL_FEN, epdOfFen, fenOf, legalMove, opposite, positionFromFen, turnOf, uciOf, type Color } from './core.ts';

export type Ply = {
  uci: string;
  san: string;
  /** Position after the move. */
  fen: string;
  /** Seconds left on the mover's clock, when the game was timed. */
  clock?: number | undefined;
};

export type GameLine = { startFen: string; plies: Ply[] };

export const newLine = (startFen = INITIAL_FEN): GameLine => ({ startFen, plies: [] });

/** Position after `ply` moves; 0 is the starting position. */
export const fenAt = (line: GameLine, ply: number): string =>
  ply <= 0 ? line.startFen : line.plies[ply - 1]!.fen;

export const lastFen = (line: GameLine) => fenAt(line, line.plies.length);

/** The move that led to a position. */
export const lastMoveAt = (line: GameLine, ply: number): { fen: string; uci: string } | null =>
  ply > 0 ? { fen: fenAt(line, ply - 1), uci: line.plies[ply - 1]!.uci } : null;

/** The clock a player had after their last move at this point, in milliseconds, for timed games. */
export function clockAt(line: GameLine, ply: number, color: Color): number | null {
  for (let i = Math.min(ply, line.plies.length) - 1; i >= 0; i--)
    if (sideAt(line, i) === color) {
      const { clock } = line.plies[i]!;
      return clock === undefined ? null : clock * 1000;
    }
  return null;
}

export const sideAt = (line: GameLine, ply: number): Color => turnOf(fenAt(line, ply));

export const epds = (line: GameLine): string[] => [
  epdOfFen(line.startFen),
  ...line.plies.map((ply) => epdOfFen(ply.fen)),
];

/** The ply for a move, or null when it is not legal. */
export function makePly(fen: string, uci: string): Ply | null {
  const pos = positionFromFen(fen);
  const move = legalMove(pos, uci);
  if (!move) return null;
  const normal = uciOf(pos, move);
  const san = makeSanAndPlay(pos, move);
  return { uci: normal, san, fen: fenOf(pos) };
}

export function extend(line: GameLine, ucis: readonly string[]): GameLine {
  const plies = [...line.plies];
  let fen = lastFen(line);
  for (const uci of ucis) {
    const ply = makePly(fen, uci);
    if (!ply) break;
    plies.push(ply);
    fen = ply.fen;
  }
  return { startFen: line.startFen, plies };
}

export type EndReason =
  | 'checkmate'
  | 'stalemate'
  | 'insufficient'
  | 'repetition'
  | 'fifty-moves'
  | 'resignation'
  | 'timeout'
  | 'agreement';

export type GameEnd = { winner: Color | null; reason: EndReason };

/** Why a game is a draw, for somebody who sees it for the first time. */
export const WHY_DRAWN: Partial<Record<EndReason, string>> = {
  stalemate: 'There is no legal move left, and the king is not in check. That is always a draw, however far ahead one side is.',
  repetition: 'The same position came up for the third time. That is a draw.',
  'fifty-moves': 'Fifty moves went by without a capture or a move of a pawn. That is a draw.',
  insufficient: 'What is left on the board is not enough for a checkmate. That is a draw.',
  timeout: 'The time ran out, but the other side has nothing left to give checkmate with.',
};

/** How the position on the board ends the game, if it does. */
export function endOf(line: GameLine): GameEnd | null {
  const fen = lastFen(line);
  const pos = positionFromFen(fen);
  if (pos.isCheckmate()) return { winner: opposite(pos.turn), reason: 'checkmate' };
  if (pos.isStalemate()) return { winner: null, reason: 'stalemate' };
  if (pos.isInsufficientMaterial()) return { winner: null, reason: 'insufficient' };
  if (pos.halfmoves >= 100) return { winner: null, reason: 'fifty-moves' };
  const now = epdOfFen(fen);
  if (epds(line).filter((epd) => epd === now).length >= 3)
    return { winner: null, reason: 'repetition' };
  return null;
}

export const resultOf = (end: GameEnd | null): string =>
  !end ? '*' : end.winner === 'white' ? '1-0' : end.winner === 'black' ? '0-1' : '1/2-1/2';

export const moveNumber = (line: GameLine, ply: number): number =>
  Number(fenAt(line, ply).split(' ')[5] ?? 1);

/** "12." for White's move, "12..." for Black's, for the move that starts at `ply`. */
export const moveLabel = (line: GameLine, ply: number): string =>
  `${moveNumber(line, ply)}${sideAt(line, ply) === 'white' ? '.' : '...'}`;
