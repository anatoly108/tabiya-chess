// King and one piece against a lone king, solved completely. Starting from every checkmate (or safe
// promotion), the solver walks backwards move by move, so it knows for each position whether it is
// won and how far away the end is.
import { attacks, kingAttacks, pawnAttacks } from 'chessops/attacks';
import { SquareSet } from 'chessops/squareSet';
import { positionFromFen } from './core.ts';

export type Solo = 'queen' | 'rook' | 'pawn';

/** Moves of either side until checkmate, or until a pawn becomes a queen. */
type Table = { white: Uint8Array; black: Uint8Array };
const NOT_WON = 255;

const at = (king: number, lone: number, piece: number) => (king * 64 + lone) * 64 + piece;

function solve(role: Solo): Table {
  const size = 64 ** 3;
  const white = new Uint8Array(size).fill(NOT_WON);
  const black = new Uint8Array(size).fill(NOT_WON);
  /** Moves of the lone king that do not lose yet. */
  const left = new Uint8Array(size);
  const piece = { role, color: 'white' as const };
  const seen = (from: number, occupied: SquareSet) => (role === 'pawn' ? pawnAttacks('white', from) : attacks(piece, from, occupied));
  const possible = (king: number, lone: number, x: number) =>
    king !== lone && king !== x && lone !== x && !kingAttacks(king).has(lone) && (role !== 'pawn' || (x > 7 && x < 56));

  /** What was decided last: positions won with White to move, and lost with Black to move. */
  let wonAt: number[] = [];
  let lostAt: number[] = [];
  for (let king = 0; king < 64; king++)
    for (let x = 0; x < 64; x++) {
      const without = SquareSet.fromSquare(king);
      const reach = king === x ? SquareSet.empty() : seen(x, without);
      const guarded = kingAttacks(king).has(x);
      for (let lone = 0; lone < 64; lone++) {
        if (!possible(king, lone, x)) continue;
        const index = at(king, lone, x);
        const ways = kingAttacks(lone).diff(kingAttacks(king));
        // The lone king does not hide the squares behind it.
        const free = ways.diff(reach).without(x);
        if (ways.has(x) && !guarded) left[index] = 255;
        else if (free.nonEmpty()) left[index] = free.size();
        else if (reach.has(lone)) {
          black[index] = 0;
          lostAt.push(index);
        } else left[index] = 255;
        if (role === 'pawn' && x >= 48 && king !== x + 8 && lone !== x + 8 && !reach.has(lone) && (!kingAttacks(lone).has(x + 8) || kingAttacks(king).has(x + 8))) {
          white[index] = 1;
          wonAt.push(index);
        }
      }
    }

  for (let distance = 1; lostAt.length || wonAt.length; distance += 2) {
    const won: number[] = distance === 1 ? wonAt : [];
    const win = (king: number, lone: number, x: number) => {
      const index = at(king, lone, x);
      if (!possible(king, lone, x) || white[index] !== NOT_WON) return;
      if (seen(x, SquareSet.fromSquare(king)).has(lone)) return;
      white[index] = distance;
      won.push(index);
    };
    for (const index of lostAt) {
      const [king, lone, x] = [index >> 12, (index >> 6) & 63, index & 63];
      for (const from of kingAttacks(king)) win(from, lone, x);
      if (role === 'pawn') {
        win(king, lone, x - 8);
        if (x >> 3 === 3 && king !== x - 8 && lone !== x - 8) win(king, lone, x - 16);
      } else for (const from of attacks(piece, x, SquareSet.fromSquare(king).with(lone))) win(king, lone, from);
    }
    const lost: number[] = [];
    for (const index of won) {
      const [king, lone, x] = [index >> 12, (index >> 6) & 63, index & 63];
      for (const from of kingAttacks(lone)) {
        const before = at(king, from, x);
        if (!possible(king, from, x) || left[before] === 255 || --left[before]!) continue;
        black[before] = distance + 1;
        lost.push(before);
      }
    }
    lostAt = lost;
    wonAt = [];
  }
  return { white, black };
}

const tables = new Map<Solo, Table>();

/**
 * How many moves of either side it takes the player with the piece to win, or null when the
 * position is a draw. Only for a king and one queen, rook or pawn against a king.
 */
export function movesToWin(fen: string): number | null {
  const { board, turn } = positionFromFen(fen);
  const x = board.occupied.diff(board.king).singleSquare();
  if (x === undefined) return null;
  const { role, color } = board.get(x)!;
  if (role !== 'queen' && role !== 'rook' && role !== 'pawn') return null;
  // The table is made for White; for Black the board is turned over.
  const turned = color === 'white' ? 0 : 56;
  const index = at(board.kingOf(color)! ^ turned, board.kingOf(color === 'white' ? 'black' : 'white')! ^ turned, x ^ turned);
  if (!tables.has(role)) tables.set(role, solve(role));
  const distance = tables.get(role)![turn === color ? 'white' : 'black'][index]!;
  return distance === NOT_WON ? null : distance;
}
