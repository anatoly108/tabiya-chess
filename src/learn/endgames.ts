// The endings everybody needs, as exercises that never run out: a new position every time, a
// defender who makes no mistakes, and a hint that follows the method a teacher would show.
import { attacks, kingAttacks } from 'chessops/attacks';
import { Board } from 'chessops/board';
import type { Role, Square } from 'chessops/types';
import { charToRole, makeSquare, parseSquare, squareFile, squareRank } from 'chessops/util';
import { fenAfter, legalMoves, positionFromFen, type Color } from '../chess/core.ts';
import { movesToWin } from '../chess/tables.ts';
import type { Mark } from '../look/pictures.ts';

export type Ending = {
  id: 'ladder' | 'queen' | 'rook' | 'pawn' | 'hold';
  name: string;
  about: string;
  /** What to reach. */
  goal: string;
  /** The method, step by step. */
  steps: string[];
  side: Color;
  /** For the picture in the list. */
  sample: string;
  deal: (random: Random) => string;
};
type Random = () => number;

const pick = <T>(random: Random, list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
const area = (files: string, ranks: string): Square[] => [...files].flatMap((file) => [...ranks].map((rank) => parseSquare(file + rank)!));

/** Puts pieces on squares from the given areas until the position is a good start. */
function dealFrom(random: Random, turn: 'w' | 'b', areas: [string, Square[]][], good: (fen: string) => boolean): string {
  for (;;) {
    const board = Board.empty();
    for (const [letter, squares] of areas)
      board.set(pick(random, squares), { role: charToRole(letter.toLowerCase())!, color: letter === letter.toUpperCase() ? 'white' : 'black' });
    if (board.occupied.size() !== areas.length) continue;
    const fen = `${placement(board)} ${turn} - - 0 1`;
    try {
      if (!positionFromFen(fen).isEnd() && good(fen)) return fen;
    } catch {
      // The side that is not to move is in check, or the kings touch.
    }
  }
}

function placement(board: Board): string {
  const letters: Record<Role, string> = { king: 'k', queen: 'q', rook: 'r', bishop: 'b', knight: 'n', pawn: 'p' };
  return Array.from({ length: 8 }, (_, i) =>
    Array.from({ length: 8 }, (_, file) => {
      const piece = board.get((7 - i) * 8 + file);
      return piece ? (piece.color === 'white' ? letters[piece.role].toUpperCase() : letters[piece.role]) : '1';
    })
      .join('')
      .replace(/1+/g, (run) => String(run.length)),
  ).join('/');
}

const MIDDLE = area('cdef', '3456');
const HOME = area('abcdefgh', '12');
const ANY = area('abcdefgh', '12345678');

/** Moves that keep the result, out of all there are. A position with a choice teaches something. */
const keeping = (fen: string) => {
  const moves = legalMoves(positionFromFen(fen));
  const won = movesToWin(fen) !== null;
  return { won, all: moves.length, good: moves.filter(({ uci }) => stillWon(fenAfter(fen, [uci])) === won).length };
};

/** Whether the pawn wins, also when it has just become a queen. */
function stillWon(fen: string): boolean {
  const pos = positionFromFen(fen);
  return !pos.isStalemate() && !pos.isInsufficientMaterial() && movesToWin(fen) !== null;
}

export const ENDINGS: Ending[] = [
  {
    id: 'ladder',
    name: 'Two rooks',
    about: 'The ladder. The first checkmate to learn, and the easiest to give.',
    goal: 'Give checkmate with the two rooks.',
    steps: [
      'Put one rook on the row in front of the king. The king cannot cross that line.',
      'Give check with the other rook on the king’s own row. The king has to step back.',
      'Now the first rook climbs past it. Like feet on a ladder.',
      'When the king walks up to a rook, run with that rook to the far side, along its row.',
    ],
    side: 'white',
    sample: '8/8/8/4k3/8/R7/1R6/6K1 w - - 0 1',
    deal: (random) => dealFrom(random, 'w', [['k', area('cdef', '456')], ['R', HOME], ['R', HOME], ['K', HOME]], () => true),
  },
  {
    id: 'queen',
    name: 'The queen',
    about: 'What you have when a pawn gets through. Watch out for stalemate.',
    goal: 'Give checkmate with king and queen.',
    steps: [
      'Put the queen a knight’s jump away from the king. She builds a box around it.',
      'Copy the king: whatever step it takes, the queen takes the same one. The box gets smaller.',
      'Once the king is on the edge, leave the queen on the row next to it. Always check that the king still has a square to go to, or it is stalemate.',
      'Bring your king. Then the queen gives checkmate right in front of theirs, protected by yours.',
    ],
    side: 'white',
    sample: '8/8/8/4k3/8/3Q4/8/6K1 w - - 0 1',
    deal: (random) => dealFrom(random, 'w', [['k', MIDDLE], ['Q', ANY], ['K', HOME]], (fen) => !capturable(fen)),
  },
  {
    id: 'rook',
    name: 'One rook',
    about: 'The rook builds the box, the king helps to close it.',
    goal: 'Give checkmate with king and rook.',
    steps: [
      'Put the rook on a line next to the king. That is a wall of its box.',
      'Make the box smaller whenever the rook is safe there.',
      'When it cannot get smaller, bring your king closer. The rook needs a protector.',
      'When the kings stand face to face with one square between them, give check from the side. Their king has to go back a row.',
      'On the edge it is the same: face to face, a check from the side, checkmate.',
    ],
    side: 'white',
    sample: '8/8/8/4k3/8/8/3R4/3K4 w - - 0 1',
    deal: (random) => dealFrom(random, 'w', [['k', MIDDLE], ['R', ANY], ['K', HOME]], (fen) => !capturable(fen)),
  },
  {
    id: 'pawn',
    name: 'King and pawn',
    about: 'One extra pawn is enough, if the king goes first.',
    goal: 'Bring the pawn to the other side.',
    steps: [
      'The king goes first, the pawn follows. Get your king in front of the pawn.',
      'Reach one of the marked squares with your king, and the pawn gets through.',
      'Stand face to face with their king, one square between you, when it is their turn. They have to step aside.',
      'If their king is too far away to catch the pawn, just run.',
    ],
    side: 'white',
    sample: '8/4k3/8/4K3/4P3/8/8/8 w - - 0 1',
    deal: (random) =>
      dealFrom(random, 'w', [['k', area('abcdefgh', '45678')], ['P', area('bcdefg', '2345')], ['K', area('abcdefgh', '1234567')]], (fen) => {
        const { won, all, good } = keeping(fen);
        // Won, but not with just any move.
        return won && good <= all / 2;
      }),
  },
  {
    id: 'hold',
    name: 'Against the pawn',
    about: 'You are a pawn down and still get half a point.',
    goal: 'Hold the draw. Do not let the pawn through.',
    steps: [
      'Stand in front of the pawn.',
      'When you have to go back, go straight back, not to the side.',
      'When their king steps forward, step in front of it, face to face.',
      'At the end there is no move left, and you are not in check: stalemate, a draw.',
    ],
    side: 'black',
    sample: '4k3/8/8/4K3/4P3/8/8/8 b - - 0 1',
    deal: (random) =>
      dealFrom(random, 'b', [['k', area('abcdefgh', '5678')], ['P', area('bcdefg', '3456')], ['K', area('abcdefgh', '234567')]], (fen) => {
        const { board } = positionFromFen(fen);
        const [pawn, king, lone] = [board.pawn.first()!, board.kingOf('white')!, board.kingOf('black')!];
        if (lone < pawn + 8 || Math.abs(squareFile(lone) - squareFile(pawn)) > 1 || distance(king, pawn) > 2) return false;
        const { won, all, good } = keeping(fen);
        // A draw, but only with care, and not by simply taking the pawn.
        return !won && good <= all / 2 && !takes(fen);
      }),
  },
];

/** The lone king could take a piece at once if it were to move. */
function capturable(fen: string): boolean {
  const { board } = positionFromFen(fen);
  const [mine, lone] = [board.kingOf('white')!, board.kingOf('black')!];
  return [...board.white.without(mine)].some(
    (square) => kingAttacks(lone).has(square) && !kingAttacks(mine).has(square) && !guardedBy(board, square),
  );
}
const guardedBy = (board: Board, square: Square) =>
  [...board.white.without(square)].some((from) => attacks(board.get(from)!, from, board.occupied).has(square));

const takes = (fen: string) => {
  const pos = positionFromFen(fen);
  return legalMoves(pos).some(({ uci }) => pos.board.has(parseSquare(uci.slice(2, 4))!));
};

// ---- What there is to see ----------------------------------------------------------------------

/**
 * The squares the lone king can walk to while the other pieces stay where they are: its box. A
 * piece it can take is a hole in the wall, so the walk ends there.
 */
export function boxOf(fen: string): Square[] {
  const { board } = positionFromFen(fen);
  const lone = board.kingOf('black')!;
  const occupied = board.occupied.without(lone);
  let closed = kingAttacks(board.kingOf('white')!);
  for (const square of board.white) if (board.getRole(square) !== 'king') closed = closed.union(attacks(board.get(square)!, square, occupied));
  const box = new Set<Square>([lone]);
  for (const square of box) for (const next of kingAttacks(square)) if (!closed.has(next) && !board.white.has(next)) box.add(next);
  return [...box];
}

/** Squares in front of the pawn that win the game for the king with it, as soon as it stands on one of them. */
export function keySquares(fen: string): Square[] {
  const { board } = positionFromFen(fen);
  const pawn = board.pawn.first();
  if (pawn === undefined) return [];
  const [file, rank] = [squareFile(pawn), squareRank(pawn)];
  const ahead = rank < 4 ? [rank + 2] : [rank + 1, rank + 2];
  return ahead
    .flatMap((to) => (to > 7 ? [] : [file - 1, file, file + 1].flatMap((f) => (f < 0 || f > 7 ? [] : [to * 8 + f]))))
    .filter((square) => holds(board, square));
}

/** Whether the pawn is safe and gets through with the king on `square` and the other side to move. */
function holds(from: Board, square: Square): boolean {
  const board = from.clone();
  board.take(board.kingOf('white')!);
  // The other king stands there, or right next to it. It counts for when that one has to leave.
  if (board.has(square) || kingAttacks(square).has(board.kingOf('black')!)) return true;
  board.set(square, { role: 'king', color: 'white' });
  return stillWon(`${placement(board)} b - - 0 1`);
}

/** What to mark on the board, and what it means. */
export function viewOf({ id }: Ending, fen: string): { squares: Record<string, Mark>; text: string } {
  if (id === 'pawn' || id === 'hold') {
    const keys = keySquares(fen);
    return {
      squares: Object.fromEntries(keys.map((square) => [makeSquare(square), id === 'pawn' ? 'chance' : 'danger'])),
      text: !keys.length ? '' : id === 'pawn' ? 'With your king on a marked square, the pawn gets through.' : 'Keep the white king off the marked squares.',
    };
  }
  const box = boxOf(fen);
  return {
    squares: Object.fromEntries(box.map((square) => [makeSquare(square), 'theirs1'])),
    text: `The black king’s box has ${box.length} ${box.length === 1 ? 'square' : 'squares'}.`,
  };
}

// ---- The defender --------------------------------------------------------------------------------

const middle = (square: Square) => Math.max(Math.abs(squareFile(square) - 3.5), Math.abs(squareRank(square) - 3.5));
const distance = (a: Square, b: Square) => Math.max(Math.abs(squareFile(a) - squareFile(b)), Math.abs(squareRank(a) - squareRank(b)));

/** The best of `list`, any of them when several are as good. */
function best<T>(list: readonly T[], worth: (item: T) => number, random: Random): T {
  const values = list.map(worth);
  const most = Math.max(...values);
  return pick(random, list.filter((_, i) => values[i] === most));
}

/** The toughest answer there is. `before` are the positions that were on the board already. */
export function replyTo({ id }: Ending, fen: string, before: readonly string[] = [], random: Random = Math.random): string {
  const pos = positionFromFen(fen);
  const moves = legalMoves(pos).map(({ uci }) => ({ uci, after: fenAfter(fen, [uci]) }));
  if (id === 'hold') {
    // Every defence holds, so the one that leaves the fewest is the hardest.
    const known = new Set(before.map(placeOf));
    return best(
      moves,
      ({ uci, after }) => {
        const next = positionFromFen(after);
        const answers = legalMoves(next);
        if (stillWon(after)) return 1000;
        if (!answers.length || !next.board.pawn.size()) return -1000;
        const holding = answers.map((answer) => fenAfter(after, [answer.uci])).filter((then) => !stillWon(then));
        // The pawn falls if some answer leaves no way to keep it.
        const falls = takes(after) || holding.some((then) => legalMoves(positionFromFen(then)).every((m) => takes(fenAfter(then, [m.uci]))));
        return (answers.length - holding.length) * 4 - holding.length - (known.has(placeOf(after)) ? 8 : 0) - (falls ? 50 : 0) + (uci[0] === uci[2] ? 0.5 : 0);
      },
      random,
    ).uci;
  }
  const taking = moves.find(({ uci }) => pos.board.has(parseSquare(uci.slice(2, 4))!));
  if (taking) return taking.uci;
  if (id === 'ladder') {
    const rooks = [...pos.board.rook];
    return best(
      moves,
      ({ uci, after }) => {
        const king = parseSquare(uci.slice(2, 4))!;
        return boxOf(after).length * 2 - Math.min(...rooks.map((rook) => distance(king, rook))) - middle(king);
      },
      random,
    ).uci;
  }
  return best(moves, ({ after }) => movesToWin(after) ?? 1000, random).uci;
}
const placeOf = (fen: string) => fen.split(' ').slice(0, 2).join(' ');

// ---- The teacher -----------------------------------------------------------------------------------

export type Advice = { uci: string; text: string };

/** The move the method asks for, and why. Null when there is nothing left to save. */
export function adviceFor({ id }: Ending, fen: string, before: readonly string[] = []): Advice | null {
  const pos = positionFromFen(fen);
  const { board } = pos;
  const mine = board.kingOf(pos.turn)!;
  const lone = board.kingOf('black')!;
  const moves = legalMoves(pos).map(({ uci }) => {
    const after = fenAfter(fen, [uci]);
    return { uci, after, from: parseSquare(uci.slice(0, 2))!, to: parseSquare(uci.slice(2, 4))!, next: positionFromFen(after) };
  });
  type Option = (typeof moves)[number];
  const mate = moves.find(({ next }) => next.isCheckmate());
  if (mate) return { uci: mate.uci, text: 'Checkmate. The king has no square left.' };
  const known = new Set(before.map(placeOf));

  if (id === 'hold') {
    const good = moves.filter(({ after }) => !stillWon(after));
    if (!good.length) return null;
    const pawn = board.pawn.first()!;
    const faced = ({ to }: Option) => faces(to, board.kingOf('white')!);
    const ahead = ({ to }: Option) => squareFile(to) === squareFile(pawn) && to > pawn;
    const move = best(good, (m) => (m.to === pawn ? 100 : 0) + (faced(m) ? 6 : 0) + (ahead(m) ? 4 : 0) - distance(m.to, pawn) - (known.has(placeOf(m.after)) ? 3 : 0), () => 0);
    return {
      uci: move.uci,
      text: move.to === pawn ? 'The pawn is alone. Take it.'
        : faced(move) ? (sameFile(move.to, board.kingOf('white')!) ? 'Face to face with the white king. Now it cannot step forward.' : 'Side by side, with one square between the kings. The white king cannot come any closer.')
        : ahead(move) ? (move.to > mine && sameFile(move.to, mine) ? 'Straight back, and still in front of the pawn.' : 'Stay in front of the pawn.')
        : 'The only way to stay close to the pawn.',
    };
  }

  if (id === 'pawn') {
    const good = moves.filter(({ after }) => stillWon(after));
    if (!good.length) return null;
    const pawn = board.pawn.first();
    // From a queen on the board it is the shortest way to mate that counts, until then the shortest to the queen.
    const move = best(good, ({ after, uci }) => -(uci.length > 4 ? (uci.endsWith('q') ? 0 : 1) : movesToWin(after)!), () => 0);
    const keys = keySquares(fen);
    return {
      uci: move.uci,
      text: move.uci.length > 4 ? 'The pawn becomes a queen.'
        : move.from === pawn ? (keys.includes(mine) ? 'Your king holds the way open. The pawn can come.' : 'Now the pawn goes. Their king has to react.')
        : keys.includes(move.to) ? 'Your king reaches a marked square. From here on the pawn cannot be stopped.'
        : faces(move.to, lone) ? 'Face to face, and it is their turn. They have to step aside.'
        : pawn !== undefined && squareRank(move.to) > squareRank(pawn) ? 'The king goes ahead of the pawn.'
        : 'Your king comes closer. It has to get in front of the pawn.',
    };
  }

  const size = boxOf(fen).length;
  const safe = moves
    .filter(({ next, after }) => !next.isStalemate() && !takes(after) && (id === 'ladder' || movesToWin(after) !== null))
    .map((m) => ({ ...m, box: boxOf(m.after).length }));
  if (!safe.length) return null;

  if (id === 'ladder') {
    const row = squareRank(lone);
    /** Rows left for the king, and how ready the rooks are to take the next one. */
    const read = (after: string) => {
      const next = positionFromFen(after);
      const rooks = [...next.board.rook];
      const checking = next.isCheck() && rooks.some((rook) => squareRank(rook) === row);
      const walls = rooks.map(squareRank).filter((r) => r < row);
      const wall = walls.length ? Math.max(...walls) : -1;
      const files = rooks.map(squareFile);
      const near = rooks.filter((rook) => Math.abs(squareFile(rook) - squareFile(lone)) < 3).length;
      return { checking, rows: 7 - (checking && wall === row - 1 ? row : wall), near, tangled: files[0] === files[1] };
    };
    const now = read(fen).rows;
    const move = best(
      safe.map((m) => ({ ...m, ...read(m.after) })),
      (m) => -m.rows * 100 - m.near * 12 - (m.tangled ? 15 : 0) - (m.from === mine ? 40 : 0) - (known.has(placeOf(m.after)) ? 60 : 0) + distance(m.to, lone),
      () => 0,
    );
    const rows = `${move.rows} ${move.rows === 1 ? 'row' : 'rows'}`;
    return {
      uci: move.uci,
      text: move.checking ? `Check on the king’s own row. The other rook holds the row in front of it, so it has to go back. ${rows} left.`
        : move.rows < now ? `The rook closes a row, and the king cannot cross it. ${rows} left for it.`
        : distance(move.from, lone) === 1 ? 'The king attacks this rook. Run to the far side, along the same row.'
        : 'Get the rooks ready first, far from the king and not in each other’s way.',
    };
  }

  const quickest = Math.min(...safe.map(({ after }) => movesToWin(after)!));
  // One move longer is fine when it makes the box smaller, because that is the method.
  const move = best(
    safe.filter((m) => movesToWin(m.after)! <= quickest + (m.box < size && !known.has(placeOf(m.after)) ? 2 : 0)),
    (m) => -m.box * 2 - movesToWin(m.after)! - distance(m.from === mine ? m.to : mine, lone) / 2,
    () => 0,
  );
  const name = id === 'queen' ? 'queen' : 'rook';
  return {
    uci: move.uci,
    text: move.from !== mine && move.next.isCheck() ? (faces(mine, lone) ? 'The kings stand face to face. A check from the side pushes theirs back.' : 'Check. The king has to leave this line.')
      : move.box < size ? `The box gets smaller, ${move.box} squares instead of ${size}${id === 'queen' && move.from !== mine && jump(move.to, lone) ? '. The queen stands a knight’s jump away from the king' : ''}.`
      : move.from === mine ? (safe.some(({ box }) => box < size) ? 'Bring your king closer. That is quicker now than a smaller box.' : 'The box cannot get smaller safely. Bring your king closer.')
      : move.box === size ? `A waiting move. The ${name} keeps the wall, and their king has to give way.`
      : `The ${name} looks for a safe place first.`,
  };
}

const sameFile = (a: Square, b: Square) => squareFile(a) === squareFile(b);
/** One square between the kings, in a straight line. */
const faces = (a: Square, b: Square) =>
  (squareFile(a) === squareFile(b) && Math.abs(squareRank(a) - squareRank(b)) === 2) ||
  (squareRank(a) === squareRank(b) && Math.abs(squareFile(a) - squareFile(b)) === 2);
const jump = (a: Square, b: Square) => Math.abs(squareFile(a) - squareFile(b)) * Math.abs(squareRank(a) - squareRank(b)) === 2;

// ---- The result --------------------------------------------------------------------------------------

export type Finish = { won: boolean; text: string };

const LONGEST = 50;
const HELD = 12;

/** Whether the exercise is over after a move of the user, `fen` being the position it led to. */
export function finishAfter({ id }: Ending, fen: string, moves: number): Finish | null {
  const pos = positionFromFen(fen);
  if (id === 'hold') {
    if (!pos.board.pawn.size()) return { won: true, text: 'The pawn is gone. Two kings alone are a draw.' };
    if (stillWon(fen)) return { won: false, text: 'Now the white king gets through, and the pawn becomes a queen.' };
    return moves >= HELD ? { won: true, text: 'White gets nowhere. That is a draw.' } : null;
  }
  if (pos.isCheckmate()) return { won: true, text: `Checkmate in ${moves} ${moves === 1 ? 'move' : 'moves'}.` };
  if (pos.isStalemate()) return { won: false, text: 'Stalemate. The king is not in check and has no move, so it is a draw.' };
  if (takes(fen)) {
    const taken = legalMoves(pos).map(({ uci }) => parseSquare(uci.slice(2, 4))!).find((square) => pos.board.has(square))!;
    return { won: false, text: `The king takes the ${pos.board.getRole(taken)} on ${makeSquare(taken)}. Nothing protected it.` };
  }
  if (id === 'pawn') {
    if (!pos.board.pawn.size()) {
      const made = pos.board.getRole([...pos.board.white].find((square) => !pos.board.king.has(square))!)!;
      return movesToWin(fen) === null ? { won: false, text: `A king and a ${made} cannot give checkmate. Turn the pawn into a queen.` } : { won: true, text: `A new ${made}. You know how to win from here.` };
    }
    if (!stillWon(fen)) return { won: false, text: 'The win is gone. Black can hold the draw now.' };
  }
  return moves >= LONGEST ? { won: false, text: 'That is fifty moves, and a draw. Look at the method again.' } : null;
}

/** After the answer of the other side: it may have nothing left to play with, or the user no move. */
export function finishAfterReply({ id }: Ending, fen: string): Finish | null {
  if (id !== 'hold') return null;
  const pos = positionFromFen(fen);
  if (pos.isStalemate()) return { won: true, text: 'Stalemate. You have no move and you are not in check, so it is a draw.' };
  return pos.board.pawn.size() ? null : { won: false, text: 'The pawn became a queen.' };
}
