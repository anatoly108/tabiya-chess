// What a move did, in one or two plain sentences, straight from the analysis.
import { makeUci, parseSquare } from 'chessops/util';
import { COLOR_NAME, fenAfter, fenOf, legalMoves, opposite, positionFromFen, turnOf } from '../chess/core.ts';
import { WHY_DRAWN, endOf, extend, fenAt, lastMoveAt, newLine, type EndReason, type GameLine, type Ply } from '../chess/game.ts';
import { clearWin, comesTrue, describe, describeLine, describeTrouble, keeps } from '../chess/describe.ts';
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

/** Where the count stands still after so many moves, and what is `left` of it later on. In the middle of a trade it says nothing. */
function rests(moves: Counted): { end: number; won: number; left: number }[] {
  const still = moves.flatMap(({ won }, i) => (won === (moves[i + 1]?.won ?? won) ? [{ end: i + 1, won }] : []));
  return still.map((rest, i) => ({ ...rest, left: Math.min(...still.slice(i).map(({ won }) => won)) }));
}

/** So many moves may still come until something that has been won is lost again. Any later, that is another story. */
const SOON = 5;

/** The first `count` moves of a line, and those after them until a trade is over, or a piece that was won is lost again. */
function upTo(moves: Counted, count: number): Counted {
  const [next, ...later] = rests(moves).filter(({ end }) => end >= count);
  const lasts = [next, ...later].find((rest) => rest && (rest.won < PIECE || rest.won <= rest.left + 1));
  return moves.slice(0, (lasts && lasts.end <= count + SOON ? lasts : next)?.end);
}

/** The first moves of a line, to be played on the board one after the other. */
export const playIt = (fen: string, line: readonly string[], kind: ArrowKind, count = line.length): Said => toPlay(fen, upTo(counted(fen, line), count), kind);

/** Further than this nobody follows a line, unless it ends with checkmate. */
const FAR = 7;

/**
 * The same as far as it takes to see what the line is about: to the checkmate, or to where everything
 * it wins has been won for good. Nothing when the first move says it all. What it promises, `by` so
 * many points, may take longer.
 */
export function playedOut(fen: string, line: readonly string[], kind: ArrowKind, by?: number): Said {
  const moves = counted(fen, line);
  const mate = moves.slice(0, line.length).findIndex(({ san }) => san.endsWith('#'));
  // One that the other side gives in the end is nothing to look forward to.
  if (mate >= 0) return mate < 2 || mate % 2 ? [] : toPlay(fen, moves.slice(0, mate + 1), kind);
  const near = rests(moves).filter(({ end }) => end <= FAR);
  const most = Math.max(0, ...near.map(({ left }) => left));
  const shown = most ? upTo(moves, near.find(({ left }) => left === most)!.end) : [];
  if (shown.length > 2) return toPlay(fen, shown, kind);
  const kept = by === undefined ? undefined : rests(moves).find(({ end, won }) => end > 1 && won >= by);
  return kept ? toPlay(fen, moves.slice(0, kept.end), kind) : [];
}

/** Whether something is said about the moves to come. */
const promises = (said: Said): boolean => said.some((part) => typeof part === 'string' && /within a few moves|Checkmate follows/.test(part));

/** What is said about the first move of a line, with the moves that show it. */
export const inFull = (said: Said, fen: string, line: readonly string[], kind: ArrowKind, previous?: Previous, lead?: number): Said => [
  ...said,
  ...playedOut(fen, line, kind, promises(said) ? comesTrue(fen, line, previous, lead) : undefined),
];

/** The same, but the moves come only with a promise: of a move that was good, there is nothing else to prove. */
export const proved = (said: Said, fen: string, line: readonly string[], kind: ArrowKind, previous?: Previous, lead?: number): Said =>
  promises(said) ? inFull(said, fen, line, kind, previous, lead) : said;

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
  return why ? inFull(sentences([`${them} can answer `, reply, '.'], pointing(after, next[0], why)), after, next, 'threat', { fen, uci }, lead) : [];
}

/** The rule that makes a draw of the last move of a game. */
function drawnBy(line: GameLine, ply: number): EndReason | null {
  const end = ply === line.plies.length - 1 ? endOf(line) : null;
  return end && !end.winner ? end.reason : null;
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
  if (loses) {
    const said = sentences([`${COLOR_NAME[turnOf(after)]} can answer `, { fen: after, uci: next[0]!, kind: 'threat' }, '.'], loses, HARMLESS);
    return { said: proved(said, after, next, 'threat', { fen, uci }, -lead), lost: true, plain };
  }
  const wins = clearWin(fen, best.line, previous, most);
  if (!wins) return null;
  const said = sentences(['There was more: ', { fen, uci: better, kind: 'best' }, '.'], wins);
  return { said: proved(said, fen, best.line, 'best', previous, most), lost: false, plain: leavesFree(fen, uci, better) };
}
const HARMLESS = 'It hardly changes who is winning, but it was avoidable.';

/** The same for a move of a game. */
export const overlookedAt = (line: GameLine, positions: readonly Worth[], ply: number) =>
  overlooked(fenAt(line, ply), positions[ply]!, { score: positions[ply + 1]!.score, line: [line.plies[ply]!.uci, ...positions[ply + 1]!.line] }, lastMoveAt(line, ply));

/** What was wrong with a move of the game: the answer to it, or else how it changed the game, and how that would go on. */
export function whatWentWrong(line: GameLine, review: Review, ply: number): Said {
  const fen = fenAt(line, ply);
  const [before, after] = [review.positions[ply]!, review.positions[ply + 1]!];
  const next = fenAt(line, ply + 1);
  const them = COLOR_NAME[turnOf(next)];
  const changed = turnaround(before.score, after.score, turnOf(fen));
  const drawn = drawnBy(line, ply);
  if (drawn) return sentences(changed, WHY_DRAWN[drawn]!);
  // The engine sees that a position would come back, but its line does not show it.
  const [reply] = after.line;
  if (reply && leadOf(after.score, 'white') === 0 && endOf(extend({ ...line, plies: line.plies.slice(0, ply + 1) }, [reply]))?.reason === 'repetition')
    return sentences(changed, [`${them} can answer `, { fen: next, uci: reply, kind: 'threat' }, '. Then the same position is on the board for the third time, and that is a draw.']);
  const why = trouble(fen, line.plies[ply]!.uci, after.line, review.moves[ply]!.allowedMate, -leadOf(after.score, turnOf(fen)));
  if (why.length) return why;
  const on: Said = reply ? [`${them} goes on with `, ...movesOf(next, after.line, 3, 'threat'), '.', ...playIt(next, after.line, 'threat', 3)] : [];
  return sentences(changed, on);
}

/** The move that would have been better, and what it does. */
export const betterWas = (fen: string, best: readonly string[], previous: Previous, lead?: number): Said =>
  inFull(sentences(['Better was ', { fen, uci: best[0]!, kind: 'best' }, '.'], tells(fen, best, previous, lead)), fen, best, 'best', previous, lead);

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
  const drawn = drawnBy(line, ply);
  const did = () => {
    const all = [played.uci, ...next];
    const said = proved(tells(fen, all, previous, leads.played), fen, all, 'best', previous, leads.played);
    // Of a stalemate the move itself tells already.
    return drawn && drawn !== 'stalemate' ? sentences(said, WHY_DRAWN[drawn]!) : said;
  };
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
