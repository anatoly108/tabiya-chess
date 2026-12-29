// Why a move of a game went wrong. The review of one game and the page about all of them count alike.
import { fenAt, type GameLine } from '../chess/game.ts';
import { leavesFree, losesPiece, materialSwing } from '../chess/tactics.ts';
import { MATE_HORIZON, type Label, type Review } from './analyse.ts';

/**
 * Why a move was a mistake. The first three are things the opponent could do next, the three after
 * them things the user could have done.
 */
export const CAUSES = ['hang', 'trick', 'mated', 'free', 'chance', 'mate', 'other'] as const;
export type CauseId = (typeof CAUSES)[number];
const THEIRS: ReadonlySet<CauseId> = new Set<CauseId>(['hang', 'trick', 'mated']);
export const isTheirs = (cause: CauseId) => THEIRS.has(cause);

export type Slip = {
  cause: CauseId;
  /** Winning chances it cost, 0 to 100. */
  cost: number;
  ply: number;
  /** The position before the move, and the move. */
  fen: string;
  uci: string;
  /** What was better. */
  better: string | null;
  /** The other side's best play after it. */
  reply: string[];
  /** How long the checkmate was that the user missed, or walked into. */
  mateIn: number | null;
  /** The piece that could be taken was put there by this very move. */
  moved: boolean;
};

const SLIPS: ReadonlySet<Label> = new Set<Label>(['mistake', 'blunder', 'missed-chance', 'missed-mate']);

/** Why a move went wrong, or null when it did not. A small mistake counts when it was about a whole piece. */
export function slipAt(line: GameLine, review: Review, ply: number): Slip | null {
  const move = review.moves[ply]!;
  const small = move.label === 'inaccuracy';
  if (!small && !SLIPS.has(move.label)) return null;
  const { uci } = line.plies[ply]!;
  const fen = fenAt(line, ply);
  const best = review.positions[ply]!.line;
  const reply = review.positions[ply + 1]!.line;
  const better = best[0] && best[0] !== uci ? best[0] : null;
  const cause = ((): CauseId => {
    if (move.missedMate !== null) return 'mate';
    // One that is far away says less than what is lost on the way there.
    if (move.allowedMate !== null && move.allowedMate <= MATE_HORIZON) return 'mated';
    if (losesPiece(fen, uci, reply[0])) return 'hang';
    if (leavesFree(fen, uci, best[0])) return 'free';
    const comesTo = materialSwing(fen, [uci, ...reply]);
    if (comesTo <= -2) return 'trick';
    if (better && materialSwing(fen, best) - Math.max(0, comesTo) >= 2) return 'chance';
    return 'other';
  })();
  if (small && cause !== 'hang' && cause !== 'free') return null;
  return {
    cause,
    cost: Math.max(0, move.before - move.after),
    ply,
    fen,
    uci,
    better,
    reply,
    mateIn: cause === 'mate' ? move.missedMate : cause === 'mated' ? move.allowedMate : null,
    moved: cause === 'hang' && reply[0]!.slice(2, 4) === uci.slice(2, 4),
  };
}
