// What a move did, in one or two plain sentences, straight from the analysis.
import { makeUci, parseSquare } from 'chessops/util';
import { COLOR_NAME, fenAfter, fenOf, legalMoves, opposite, positionFromFen, turnOf } from '../chess/core.ts';
import { extend, fenAt, lastMoveAt, newLine, type GameLine, type Ply } from '../chess/game.ts';
import { clearWin, describe, describeLine, describeTrouble, keeps } from '../chess/describe.ts';
import { PIECE, leavesFree, losesPiece, passMove, type Previous } from '../chess/tactics.ts';
import { VALUE, balance, takingOn } from '../chess/trades.ts';
import type { ArrowKind } from '../ui/Board.tsx';
import type { Said } from '../ui/MoveName.tsx';
import type { Review } from './analyse.ts';
import { leadOf, mateFor, turnaround, type Worth } from './score.ts';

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

/** A line with what `won` says after each move: how much more the side that begins has than before, in points. */
type Counted = (Ply & { won: number })[];

/** The engine may stop looking in the middle of a trade, so whatever both sides still take after the end of a line is part of it. */
function counted(fen: string, line: readonly string[]): Counted {
  const { plies } = extend(newLine(fen), line);
  const last = plies.at(-1);
  if (!last) return [];
  const rest = takingOn(positionFromFen(last.fen), parseSquare(last.uci.slice(2, 4)));
  const lead = (at: string) => balance(positionFromFen(at)) * (turnOf(fen) === 'white' ? 1 : -1);
  const before = lead(fen);
  return extend(newLine(fen), [...plies.map(({ uci }) => uci), ...rest.map(makeUci)]).plies.map((p) => ({ ...p, won: lead(p.fen) - before }));
}

const toPlay = (fen: string, moves: Counted, kind: ArrowKind): Said => (moves.length > 1 ? [' ', { text: 'Play it', fen, line: moves.map(({ uci }) => uci), kind }] : []);

/** The first `count` moves of a line, and those after them for as long as something is taken: a count in the middle of a trade says nothing. */
const upTo = (moves: Counted, count: number): Counted => moves.slice(0, moves.findIndex(({ won }, i) => i >= count && won === moves[i - 1]!.won) >>> 0);

/** The first moves of a line, to be played on the board one after the other. */
export const playIt = (fen: string, line: readonly string[], kind: ArrowKind, count = line.length): Said => toPlay(fen, upTo(counted(fen, line), count), kind);

/** Further than this nobody follows a line. */
const FAR = 7;
/** Moves that may still come until a trade is over. */
const TO_THE_END = 3;

/**
 * The same as far as it takes to see what the line is about: to the checkmate, or to where everything
 * it wins has been won for good. Nothing when the first move says it all.
 */
export function playedOut(fen: string, line: readonly string[], kind: ArrowKind): Said {
  const moves = counted(fen, line);
  const mate = moves.slice(0, FAR).findIndex(({ san }) => san.endsWith('#'));
  if (mate >= 0) return mate < 2 ? [] : toPlay(fen, moves.slice(0, mate + 1), kind);
  // What is left of it after everything that comes later.
  const kept = moves.map((_, i) => Math.min(...moves.slice(i).map(({ won }) => won)));
  const most = Math.max(0, ...kept.slice(0, FAR));
  if (!most) return [];
  const first = kept.indexOf(most);
  // A pawn more or less makes no difference, as long as nothing is taken right after.
  const end = moves.findIndex(({ won }, i) => i >= first && won <= most + 1 && won === (moves[i + 1]?.won ?? won));
  // When some of it is lost again much later, that is another story.
  const shown = end < 0 || end - first > TO_THE_END ? upTo(moves, first + 1) : moves.slice(0, end + 1);
  return shown.length > 2 ? toPlay(fen, shown, kind) : [];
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

/** For a good move that does nothing in particular. The next moves show what it is meant for. */
export function quietly(fen: string, line: readonly string[]): Said {
  const after = fenAfter(fen, line.slice(0, 1));
  const check = positionFromFen(after).isCheck();
  if (line.length < 3) return [check ? 'Gives check.' : 'A quiet move that keeps everything together.'];
  return [check ? 'Gives check. It goes on with ' : 'A quiet move. It goes on with ', ...movesOf(after, line.slice(1), 4, 'idea'), '.', ...playIt(fen, line, 'idea', 5)];
}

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
      ? [`It lets ${them} force checkmate in ${mateIn}: `, ...movesOf(after, next, length, 'threat'), '.', ...playIt(after, next.slice(0, length), 'threat')]
      : [`It lets ${them} force checkmate in ${mateIn}, starting with `, reply, '.', ...playedOut(after, next, 'threat')];
  }
  const why = describeTrouble(after, next, { fen, uci }, lead);
  return why ? [...sentences([`${them} can answer `, reply, '.'], pointing(after, next[0], why)), ...playedOut(after, next, 'threat')] : [];
}

export type Overlooked = {
  said: Said;
  /** The move gives the piece away. Otherwise it leaves one that could have been had. */
  lost: boolean;
  /** One capture is all it takes, so there was no need to look far. */
  plain: boolean;
};

/** How much worse a move has to be, in pawns, before a piece that is lost with it counts: the best move may lose the same piece. */
const MATTERS = 0.95;
/** So much worse that a piece which is simply taken was no sacrifice, even if it comes back some moves later. */
const HURTS = 2;

/**
 * A piece that a move gives away, or that could have been had instead, although it hardly matters for
 * the result: whoever is far ahead or far behind has the same chances with one piece less.
 */
export function overlooked(fen: string, best: Worth, made: Worth, previous: Previous): Overlooked | null {
  const [uci, ...next] = made.line;
  const [better] = best.line;
  const side = turnOf(fen);
  // Nobody counts pieces when it is checkmate either way.
  if (!uci || !better || better === uci || mateFor(made.score, side) !== null || mateFor(best.score, opposite(side)) !== null) return null;
  const [most, lead] = [leadOf(best.score, side), leadOf(made.score, side)];
  const worse = most - lead;
  if (worse < MATTERS) return null;
  // One capture is all it takes.
  const plain = losesPiece(fen, uci, next[0]);
  const gives = plain && !losesPiece(fen, better, best.line[1]);
  const less = keeps(fen, best.line, previous, most) - keeps(fen, made.line, previous, lead);
  if (gives ? less < PIECE && worse < HURTS : less < VALUE.knight) return null;
  const after = fenAfter(fen, [uci]);
  const loses = next[0] ? (clearWin(after, next, { fen, uci }, -lead) ?? (gives ? describeLine(after, next.slice(0, 1), { fen, uci }) : null)) : null;
  if (loses) return { said: sentences([`${COLOR_NAME[turnOf(after)]} can answer `, { fen: after, uci: next[0]!, kind: 'threat' }, '.'], loses, HARMLESS), lost: true, plain };
  const wins = clearWin(fen, best.line, previous, most);
  return wins ? { said: sentences(['There was more: ', { fen, uci: better, kind: 'best' }, '.'], wins), lost: false, plain: leavesFree(fen, uci, better) } : null;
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
  const on: Said = after.line.length ? [`${COLOR_NAME[turnOf(next)]} goes on with `, ...movesOf(next, after.line, 3, 'threat'), '.', ...playIt(next, after.line, 'threat', 3)] : [];
  return sentences(turnaround(before.score, after.score, turnOf(fen)), on);
}

/** The move that would have been better, and what it does. */
export const betterWas = (fen: string, best: readonly string[], previous: Previous, lead?: number): Said => [
  ...sentences(['Better was ', { fen, uci: best[0]!, kind: 'best' }, '.'], tells(fen, best, previous, lead)),
  ...playedOut(fen, best, 'best'),
];

/** What went wrong and what was better, each on its own line. */
const apart = (wrong: Said, better: Said): Said => (wrong.length && better.length ? [...wrong, '\n', ...better] : [...wrong, ...better]);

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
    return [`There was checkmate in ${move.missedMate}: `, ...movesOf(fen, best, move.missedMate * 2 - 1, 'best'), '.', ...playIt(fen, best.slice(0, move.missedMate * 2 - 1), 'best')];
  if (move.allowedMate !== null) return apart(whatWentWrong(line, review, ply), better);
  switch (move.label) {
    case 'missed-chance':
      return apart(['The move before was a mistake, and this let it go.'], better);
    case 'good':
    case 'inaccuracy':
    case 'mistake': {
      const small = move.before - move.after < 5 ? overlookedAt(line, review.positions, ply) : null;
      if (small?.lost) return apart(small.said, better);
      // A chance that was let go says already what was better.
      return small || move.label === 'good' ? sentences(did(), small?.said ?? null) : apart(whatWentWrong(line, review, ply), better);
    }
    case 'blunder':
      return apart(whatWentWrong(line, review, ply), better);
    case 'brilliant':
      return sentences('Gives up a piece, and it works.', did());
    case 'great':
      return sentences('The only move that keeps this result.', did());
    case 'forced':
      return ['The only legal move.'];
    default:
      return sentences(did());
  }
}
