// What a move did, in one or two plain sentences, straight from the analysis.
import { COLOR_NAME, fenAfter, fenOf, legalMoves, positionFromFen, turnOf } from '../chess/core.ts';
import { extend, fenAt, lastMoveAt, newLine, type GameLine } from '../chess/game.ts';
import { clearWin, describe, describeTrouble, keeps } from '../chess/describe.ts';
import { passMove, type Previous } from '../chess/tactics.ts';
import type { ArrowKind } from '../ui/Board.tsx';
import type { Said } from '../ui/MoveName.tsx';
import type { Review } from './analyse.ts';
import { leadOf, turnaround, type Worth } from './score.ts';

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

const passed = (fen: string): string | null => {
  const pos = passMove(positionFromFen(fen));
  return pos && fenOf(pos);
};

/** A sentence about a move, in which the checkmate it names can be pointed at: one it threatens, allows or stops. */
export function pointing(fen: string, uci: string, text: string | null): Said {
  const [, before, san, rest] = text?.match(/^(.*checkmate with )(\S+#)(.*)$/s) ?? [];
  if (!text || !san) return text ? [text] : [];
  const after = fenAfter(fen, [uci]);
  const from = before!.startsWith('Stops') ? passed(fen) : /allows [^.]*$/.test(before!) ? after : passed(after);
  const mate = from && legalMoves(positionFromFen(from)).find((move) => move.san === san);
  return mate ? [before!, { fen: from, uci: mate.uci, kind: before!.startsWith('Threatens') ? 'hint' : 'threat' }, rest!] : [text];
}

/** What a move is good for, with the line that follows it. `lead` is how far ahead it leaves whoever plays it. */
export const tells = (fen: string, line: readonly string[], previous?: Previous, lead?: number): Said =>
  line[0] ? pointing(fen, line[0], describe(fen, line, previous, lead)) : [];

/**
 * What the other side does about a wrong move. `next` is their best play, `mateIn` how soon it is
 * checkmate, and `lead` how far ahead they are after the move.
 */
export function trouble(fen: string, uci: string, next: readonly string[], mateIn: number | null, lead?: number): Said {
  if (!next[0]) return [];
  const after = fenAfter(fen, [uci]);
  const reply = { fen: after, uci: next[0], kind: 'threat' as const };
  const them = COLOR_NAME[turnOf(after)];
  if (mateIn === 1) return ['It allows ', reply, ', checkmate.'];
  if (mateIn !== null) {
    const length = mateIn * 2 - 1;
    return mateIn <= 3 && next.length >= length
      ? [`It lets ${them} force checkmate in ${mateIn}: `, ...movesOf(after, next, length, 'threat'), '.']
      : [`It lets ${them} force checkmate in ${mateIn}, starting with `, reply, '.'];
  }
  const why = describeTrouble(after, next, { fen, uci }, lead);
  return why ? sentences([`${them} can answer `, reply, '.'], pointing(after, next[0], why)) : [];
}

/**
 * A piece that a move gives away, or that could have been had instead, although it hardly matters for
 * the result: whoever is far ahead or far behind has the same chances with one piece less.
 */
export function overlooked(fen: string, best: Worth, made: Worth, previous: Previous): { said: Said; lost: boolean } | null {
  const [uci, ...next] = made.line;
  const [better] = best.line;
  if (!uci || !better || better === uci) return null;
  const [most, lead] = [leadOf(best.score, turnOf(fen)), leadOf(made.score, turnOf(fen))];
  if (keeps(fen, best.line, previous, most) - keeps(fen, made.line, previous, lead) < 3) return null;
  const after = fenAfter(fen, [uci]);
  const loses = next[0] ? clearWin(after, next, { fen, uci }, -lead) : null;
  if (loses) return { said: sentences([`${COLOR_NAME[turnOf(after)]} can answer `, { fen: after, uci: next[0]!, kind: 'threat' }, '.'], loses, HARMLESS), lost: true };
  const wins = clearWin(fen, best.line, previous, most);
  return wins ? { said: sentences(['There was more: ', { fen, uci: better, kind: 'best' }, '.'], wins), lost: false } : null;
}
const HARMLESS = 'It hardly changes who is winning, but it was avoidable.';

/** The same for a move of a game. */
export const overlookedAt = (line: GameLine, positions: readonly Worth[], ply: number) =>
  overlooked(fenAt(line, ply), positions[ply]!, { score: positions[ply + 1]!.score, line: [line.plies[ply]!.uci, ...positions[ply + 1]!.line] }, lastMoveAt(line, ply));

/** What was wrong with a move of the game: the answer to it, or else how it changed the game, and how that would go on. */
export function whatWentWrong(line: GameLine, review: Review, ply: number): Said {
  const fen = fenAt(line, ply);
  const [before, after] = [review.positions[ply]!, review.positions[ply + 1]!];
  const why = trouble(fen, line.plies[ply]!.uci, after.line, review.moves[ply]!.allowedMate, -leadOf(after.score, turnOf(fen)));
  if (why.length) return why;
  const next = fenAt(line, ply + 1);
  const on: Said = after.line.length ? [`${COLOR_NAME[turnOf(next)]} goes on with `, ...movesOf(next, after.line, 3, 'threat'), '.'] : [];
  return sentences(turnaround(before.score, after.score, turnOf(fen)), on);
}

/** The move that would have been better, and what it does. */
export const betterWas = (fen: string, best: readonly string[], previous: Previous, lead?: number): Said =>
  sentences(['Better was ', { fen, uci: best[0]!, kind: 'best' }, '.'], tells(fen, best, previous, lead));

export function explain(line: GameLine, review: Review, ply: number): Said {
  const move = review.moves[ply]!;
  const played = line.plies[ply]!;
  const fen = fenAt(line, ply);
  const { line: best, score: before } = review.positions[ply]!;
  const { line: next, score: after } = review.positions[ply + 1]!;
  const previous = lastMoveAt(line, ply);
  const leads = { best: leadOf(before, turnOf(fen)), played: leadOf(after, turnOf(fen)) };
  const did = () => tells(fen, [played.uci, ...next], previous, leads.played);
  const better: Said = best[0] && best[0] !== played.uci ? betterWas(fen, best, previous, leads.best) : [];

  if (move.missedMate !== null)
    return sentences([`There was checkmate in ${move.missedMate}: `, ...movesOf(fen, best, move.missedMate * 2 - 1, 'best'), '.']);
  if (move.allowedMate !== null) return sentences(whatWentWrong(line, review, ply), better);
  switch (move.label) {
    case 'missed-chance':
      return sentences('The move before was a mistake, and this let it go.', better);
    case 'inaccuracy': {
      const small = move.before - move.after < 5 ? overlookedAt(line, review.positions, ply) : null;
      return sentences(small?.said ?? whatWentWrong(line, review, ply), better);
    }
    case 'blunder':
    case 'mistake':
      return sentences(whatWentWrong(line, review, ply), better);
    case 'brilliant':
      return sentences('Gives up a piece, and it works.', did());
    case 'great':
      return sentences('The only move that keeps this result.', did());
    case 'forced':
      return ['The only legal move.'];
    case 'good':
      return sentences(did(), overlookedAt(line, review.positions, ply)?.said ?? null);
    default:
      return sentences(did());
  }
}
