// Maia-3, a network trained on millions of games between people. It does not look for the best
// move: it says how likely players of a given rating are to choose each one. This file turns a
// position into its input and its output into moves; running it is up to the caller.
// https://arxiv.org/abs/2409.20553, https://github.com/CSSLab/maia-platform-frontend
import type { Position } from 'chessops/chess';
import type { Role } from 'chessops/types';
import { legalMoves, positionFromFen } from '../chess/core.ts';

export const SQUARES = 64;
const PIECES: Role[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
/** Six kinds of piece for the side to move, then six for the other. */
export const PLANES = 12;
const MOVES = 4352;

/** Boards one after the other, with the rating of the player to move and of the opponent for each. */
export type MaiaInput = { boards: Float32Array; self: Float32Array; other: Float32Array };
/** Raw scores: `MOVES` moves for each board, and three outcomes: loss, draw and win for the side to move. */
export type MaiaOutput = { moves: Float32Array; outcomes: Float32Array };

export type HumanMove = { uci: string; san: string; /** 0 to 1; all moves together make 1. */ share: number };
export type HumanView = {
  /** Every legal move, the likeliest first. */
  moves: HumanMove[];
  /** How the game ends for the side to move, 0 to 1, when players like these play on. A draw counts half. */
  chance: number;
};

/** The network only knows White to move, so for Black the board is turned upside down. */
const seen = (square: number, black: boolean) => (black ? square ^ 56 : square);

function indexOf(uci: string, black: boolean): number {
  const square = (at: number) => seen('abcdefgh'.indexOf(uci[at]!) + 8 * (Number(uci[at + 1]) - 1), black);
  const [from, to] = [square(0), square(2)];
  return uci.length < 5 ? from * SQUARES + to : 4096 + ((from & 7) * 8 + (to & 7)) * 4 + 'qrbn'.indexOf(uci[4]!);
}

export function encode(fen: string, ratings: readonly number[], against: readonly number[] = ratings): MaiaInput {
  const pos = positionFromFen(fen);
  const black = pos.turn === 'black';
  const board = new Float32Array(SQUARES * PLANES);
  for (const [square, { role, color }] of pos.board)
    board[seen(square, black) * PLANES + PIECES.indexOf(role) + (color === pos.turn ? 0 : PIECES.length)] = 1;
  const boards = new Float32Array(board.length * ratings.length);
  ratings.forEach((_, i) => boards.set(board, i * board.length));
  return { boards, self: Float32Array.from(ratings), other: Float32Array.from(against) };
}

const softmax = (scores: number[]) => {
  const top = Math.max(...scores);
  const powers = scores.map((score) => Math.exp(score - top));
  const total = powers.reduce((a, b) => a + b, 0);
  return powers.map((power) => power / total);
};

/** One view for each rating the input was made with. */
export function decode(pos: Position, { moves: scores, outcomes }: MaiaOutput): HumanView[] {
  const black = pos.turn === 'black';
  const legal = legalMoves(pos);
  return Array.from({ length: outcomes.length / 3 }, (_, i) => {
    const shares = softmax(legal.map(({ uci }) => scores[i * MOVES + indexOf(uci, black)]!));
    const [, draw, win] = softmax([...outcomes.subarray(i * 3, i * 3 + 3)]) as [number, number, number];
    return {
      moves: legal.map((move, k) => ({ ...move, share: shares[k]! })).sort((a, b) => b.share - a.share),
      chance: win + draw / 2,
    };
  });
}
