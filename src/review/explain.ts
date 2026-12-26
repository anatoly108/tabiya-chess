// What a move did, in one or two plain sentences, straight from the analysis.
import { fenAfter, turnOf } from '../chess/core.ts';
import { extend, fenAt, lastMoveAt, newLine, type GameLine } from '../chess/game.ts';
import { clearWin, describe, describeTrouble, keeps, type Previous } from '../chess/tactics.ts';
import type { ArrowKind } from '../ui/Board.tsx';
import type { Said } from '../ui/MoveName.tsx';
import type { Review } from './analyse.ts';
import { turnaround } from './score.ts';

const NAME = { white: 'White', black: 'Black' };

/** Puts a space between sentences and leaves out the empty ones. */
export const sentences = (...all: (Said | string | null)[]): Said =>
  all
    .map((said) => (typeof said === 'string' ? [said] : (said ?? [])).filter((part) => part !== ''))
    .filter((said) => said.length)
    .flatMap((said, i) => (i ? [' ', ...said] : said));

/** The moves of a line one after the other, each to be pointed at. */
export function movesOf(fen: string, line: readonly string[], count: number, kind: ArrowKind): Said {
  const { plies } = extend(newLine(fen), line.slice(0, count));
  return plies.flatMap((p, i): Said => [...(i ? [' '] : []), { fen: plies[i - 1]?.fen ?? fen, uci: p.uci, kind }]);
}

/** What the other side does about a wrong move. `next` is their best play, `mateIn` how soon it is checkmate. */
export function trouble(fen: string, uci: string, next: readonly string[], mateIn: number | null): Said {
  if (!next[0]) return [];
  const after = fenAfter(fen, [uci]);
  const reply = { fen: after, uci: next[0], kind: 'threat' as const };
  const them = NAME[turnOf(after)];
  if (mateIn === 1) return ['It allows ', reply, ', checkmate.'];
  if (mateIn !== null) {
    const length = mateIn * 2 - 1;
    return mateIn <= 3 && next.length >= length
      ? [`It lets ${them} force checkmate in ${mateIn}: `, ...movesOf(after, next, length, 'threat'), '.']
      : [`It lets ${them} force checkmate in ${mateIn}, starting with `, reply, '.'];
  }
  const why = describeTrouble(after, next, { fen, uci });
  return why ? sentences([`${them} can answer `, reply, '.'], why) : [];
}

/**
 * A piece that was left on the board, or given away, although it hardly mattered for the result.
 * Nobody blames a move for that, but it is worth seeing.
 */
function overlooked(fen: string, best: readonly string[], played: readonly string[], previous: Previous): { left: Said; lost: boolean } | null {
  const [uci, ...next] = played;
  if (!uci || !best[0] || best[0] === uci || keeps(fen, best, previous) - keeps(fen, played, previous) < 3) return null;
  const after = fenAfter(fen, [uci]);
  const loses = next[0] ? clearWin(after, next, { fen, uci }) : null;
  if (loses)
    return {
      left: sentences([`${NAME[turnOf(after)]} can answer `, { fen: after, uci: next[0]!, kind: 'threat' }, '.'], loses, 'It hardly changes who is winning, but it was avoidable.'),
      lost: true,
    };
  const wins = clearWin(fen, best, previous);
  return wins ? { left: sentences(['There was more: ', { fen, uci: best[0], kind: 'best' }, '.'], wins), lost: false } : null;
}

/** What was wrong with a move of the game: the answer to it, or else how it changed the game. */
export function whatWentWrong(line: GameLine, review: Review, ply: number): Said {
  const fen = fenAt(line, ply);
  const [before, after] = [review.positions[ply]!, review.positions[ply + 1]!];
  const why = trouble(fen, line.plies[ply]!.uci, after.line, review.moves[ply]!.allowedMate);
  return why.length ? why : [turnaround(before.score, after.score, turnOf(fen))];
}

export function explain(line: GameLine, review: Review, ply: number): Said {
  const move = review.moves[ply]!;
  const played = line.plies[ply]!;
  const fen = fenAt(line, ply);
  const { line: best } = review.positions[ply]!;
  const { line: next } = review.positions[ply + 1]!;
  const previous = lastMoveAt(line, ply);
  const did = () => describe(fen, [played.uci, ...next], previous);
  const better: Said =
    best[0] && best[0] !== played.uci
      ? sentences(['Better was ', { fen, uci: best[0], kind: 'best' }, '.'], describe(fen, best, previous))
      : [];

  if (move.missedMate !== null)
    return sentences([`There was checkmate in ${move.missedMate}: `, ...movesOf(fen, best, move.missedMate * 2 - 1, 'best'), '.']);
  if (move.allowedMate !== null) return sentences(whatWentWrong(line, review, ply), better);
  switch (move.label) {
    case 'missed-chance':
      return sentences('The move before was a mistake, and this let it go.', better);
    case 'blunder':
    case 'mistake':
    case 'inaccuracy':
      return sentences(whatWentWrong(line, review, ply), better);
    case 'brilliant':
      return sentences('Gives up a piece, and it works.', did());
    case 'great':
      return sentences('The only move that keeps this result.', did());
    case 'forced':
      return ['The only legal move.'];
    case 'excellent':
    case 'good': {
      const found = overlooked(fen, best, [played.uci, ...next], previous);
      return found ? sentences(found.lost ? null : did(), found.left) : sentences(did());
    }
    default:
      return sentences(did());
  }
}
