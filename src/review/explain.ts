// What a move did, in one or two plain sentences, straight from the analysis.
import { fenAfter, opposite, sanLine, sanOf, turnOf } from '../chess/core.ts';
import { fenAt, type GameLine } from '../chess/game.ts';
import { describeMove } from '../chess/tactics.ts';
import type { Review } from './analyse.ts';

const NAME = { white: 'White', black: 'Black' };

export function explain(line: GameLine, review: Review, ply: number): string {
  const move = review.moves[ply]!;
  const played = line.plies[ply]!;
  const fen = fenAt(line, ply);
  const best = review.positions[ply]!.line;
  const answer = review.positions[ply + 1]!.line[0];
  const them = NAME[opposite(turnOf(fen))];
  const better = best[0] && best[0] !== played.uci ? sanOf(fen, best[0]) : null;
  const betterDoes = better ? describeMove(fen, best[0]!) : null;
  const betterText = better ? `Better was ${better}. ${betterDoes ?? ''}`.trim() : '';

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
      const does = answer ? describeMove(played.fen, answer) : null;
      const reply = answer && does ? `${them} can answer ${sanOf(played.fen, answer)}. ${does} ` : '';
      return reply + betterText;
    }
    case 'brilliant':
      return `Gives up a piece, and it works. ${describeMove(fen, played.uci) ?? ''}`.trim();
    case 'great':
      return `The only move that keeps this result. ${describeMove(fen, played.uci) ?? ''}`.trim();
    case 'forced':
      return 'The only legal move.';
    default:
      return describeMove(fen, played.uci) ?? '';
  }
}

/** The best line as the reader would play it through, for the board. */
export const bestAfter = (line: GameLine, review: Review, ply: number) => {
  const best = review.positions[ply]!.line;
  return best[0] ? fenAfter(fenAt(line, ply), [best[0]]) : null;
};
