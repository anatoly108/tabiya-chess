// Picks beginner-friendly pattern puzzles from the CC0 Lichess puzzle database.
// Usage: node scripts/build-puzzles.ts <lichess_db_puzzle.csv, or the first part of it>
import { createReadStream, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { attacks, between, ray } from 'chessops/attacks';
import type { Chess } from 'chessops/chess';
import type { NormalMove, Role } from 'chessops/types';
import { parseUci } from 'chessops/util';
import { positionFromFen } from '../src/chess/core.ts';

const PER_THEME = 90;
const THEMES = [
  'mateIn1', 'mateIn2', 'mateIn3', 'backRankMate', 'smotheredMate',
  'hangingPiece', 'fork', 'pin', 'skewer', 'discoveredAttack', 'trappedPiece',
];
const MAX_RATING: Record<string, number> = { mateIn3: 1500, smotheredMate: 1500, skewer: 1400, discoveredAttack: 1400, trappedPiece: 1500 };

const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };
const guarded = (pos: Chess, square: number) => {
  const piece = pos.board.get(square)!;
  return pos.kingAttackers(square, piece.color, pos.board.occupied).nonEmpty();
};

/**
 * The database tags a puzzle when a theme shows up anywhere in it. A beginner needs the very first
 * move to be the idea, so that is checked on the board where it can be.
 */
const SHOWS: Record<string, (before: Chess, after: Chess, move: NormalMove, next: NormalMove | undefined) => boolean> = {
  // The piece can be taken, and nothing takes back.
  hangingPiece: (before, _after, { to }) => before.board.has(to) && !guarded(before, to),
  // The piece that moved attacks two things worth taking, and then takes one.
  fork: (_before, after, { to }, next) => {
    const piece = after.board.get(to)!;
    const targets = [...attacks(piece, to, after.board.occupied)].filter((square) => {
      const target = after.board.get(square);
      return target && target.color !== piece.color && target.role !== 'pawn' &&
        (VALUE[target.role] > VALUE[piece.role] || !guarded(after, square));
    });
    return targets.length > 1 && next?.from === to && targets.includes(next.to);
  },
  // The first piece in the line steps aside, and the one behind it is taken.
  skewer: (_before, after, { to }, next) =>
    next?.from === to && after.board.has(next.to) &&
    [...between(to, next.to)].filter((square) => after.board.has(square)).length === 1,
  // Leaving a line opens it for another piece, which then takes something on it.
  discoveredAttack: (_before, after, { from, to }, next) =>
    next !== undefined && next.from !== to && next.from !== from && after.board.has(next.to) &&
    ray(next.from, next.to).has(from) && between(next.from, next.to).has(from),
};

function shows(theme: string, fen: string, moves: string): boolean {
  const check = SHOWS[theme];
  if (!check) return true;
  const [lead, first, , next] = moves.split(' ').map((uci) => parseUci(uci) as NormalMove);
  const before = positionFromFen(fen);
  before.play(lead!);
  const after = before.clone();
  after.play(first!);
  return check(before, after, first!, next);
}

type Puzzle = [id: string, fen: string, moves: string, rating: number];
const pools = new Map<string, Puzzle[]>(THEMES.map((theme) => [theme, []]));

const rows = createInterface({ input: createReadStream(process.argv[2]!) });
let first = true;
for await (const row of rows) {
  if (first) { first = false; continue; }
  const [id, fen, moves, rating, deviation, popularity, plays, themes] = row.split(',');
  if (!themes || Number(deviation) > 90 || Number(popularity) < 90 || Number(plays) < 800) continue;
  const tags = themes.split(' ');
  for (const theme of THEMES) {
    if (!tags.includes(theme) || Number(rating) > (MAX_RATING[theme] ?? 1200)) continue;
    // Tactics that end in checkmate belong with the checkmates. The rest stay short.
    const tactic = !/mate/i.test(theme);
    if (tactic && (tags.includes('mate') || !(tags.includes('short') || tags.includes('oneMove')))) continue;
    if (shows(theme, fen!, moves!)) {
      pools.get(theme)!.push([id!, fen!, moves!, Number(rating)]);
    }
  }
}

const used = new Set<string>();
const out: Record<string, Puzzle[]> = {};
// Rare themes choose first so a shared puzzle does not leave them short.
for (const [theme, pool] of [...pools].sort((a, b) => a[1].length - b[1].length)) {
  const free = pool.filter(([id]) => !used.has(id)).sort((a, b) => a[3] - b[3]);
  const count = Math.min(PER_THEME, free.length);
  // Spread evenly over the rating range, easiest first.
  out[theme] = Array.from({ length: count }, (_, i) => free[Math.floor((i * free.length) / count)]!);
  for (const [id] of out[theme]) used.add(id);
  console.log(theme, pool.length, '→', count, `(${out[theme][0]?.[3]}–${out[theme].at(-1)?.[3]})`);
}
writeFileSync('src/data/puzzles.json', JSON.stringify(Object.fromEntries(THEMES.map((t) => [t, out[t]]))));
