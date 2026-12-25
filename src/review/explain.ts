// What a move did, in one or two plain sentences, straight from the analysis.
import { opposite, sanLine, sanOf, turnOf } from '../chess/core.ts';
import { fenAt, type GameLine } from '../chess/game.ts';
import { describe, describeMove, materialSwing, pointsInWords } from '../chess/tactics.ts';
import type { Review } from './analyse.ts';

const NAME = { white: 'White', black: 'Black' };
/** How far ahead a promise about material may look. */
const AHEAD = 8;

/** What a line wins for the side to move, for the times its first move does nothing obvious. */
function payoff(fen: string, line: readonly string[]): string {
  const swing = materialSwing(fen, line.slice(0, AHEAD));
  return swing >= 2 ? `It wins ${pointsInWords(swing)} within a few moves.` : '';
}

export function explain(line: GameLine, review: Review, ply: number): string {
  const move = review.moves[ply]!;
  const played = line.plies[ply]!;
  const fen = fenAt(line, ply);
  const best = review.positions[ply]!.line;
  const next = review.positions[ply + 1]!.line;
  const answer = next[0];
  const them = NAME[opposite(turnOf(fen))];
  const previous = ply > 0 ? { fen: fenAt(line, ply - 1), uci: line.plies[ply - 1]!.uci } : null;
  const better = best[0] && best[0] !== played.uci ? sanOf(fen, best[0]) : null;
  const does = better ? (describeMove(fen, best[0]!, previous) ?? (payoff(fen, best) || describe(fen, best[0]!, previous))) : null;
  const betterText = better ? `Better was ${better}. ${does ?? ''}`.trim() : '';

  if (move.missedMate !== null) {
    const mate = sanLine(fen, best, move.missedMate * 2 - 1).join(' ');
    return `There was checkmate in ${move.missedMate}: ${mate}.`;
  }
  if (move.allowedMate !== null && answer) {
    const reply = sanOf(played.fen, answer);
    return move.allowedMate === 1
      ? `It allows ${reply}, checkmate. ${betterText}`
      : `It lets ${them} force checkmate in ${move.allowedMate}, starting with ${reply}. ${betterText}`;
  }
  switch (move.label) {
    case 'missed-chance':
      return `The move before was a mistake, and this let it go. ${betterText}`;
    case 'blunder':
    case 'mistake':
    case 'inaccuracy': {
      const why = answer ? (describeMove(played.fen, answer, { fen, uci: played.uci }) ?? payoff(played.fen, next)) : '';
      return why ? `${them} can answer ${sanOf(played.fen, answer!)}. ${why} ${betterText}` : betterText;
    }
    case 'brilliant':
      return `Gives up a piece, and it works. ${describe(fen, played.uci, previous) ?? ''}`.trim();
    case 'great':
      return `The only move that keeps this result. ${describe(fen, played.uci, previous) ?? ''}`.trim();
    case 'forced':
      return 'The only legal move.';
    default:
      return describe(fen, played.uci, previous) ?? '';
  }
}
