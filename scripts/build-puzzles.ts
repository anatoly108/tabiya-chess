// Picks beginner-friendly pattern puzzles from the CC0 Lichess puzzle database.
// Usage: node scripts/build-puzzles.ts <lichess_db_puzzle.csv, or the first part of it> [where to write them]
import { createReadStream, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { attacks, between, kingAttacks, ray } from 'chessops/attacks';
import type { Chess } from 'chessops/chess';
import type { NormalMove, Role } from 'chessops/types';
import { opposite, parseUci, squareFile, squareRank } from 'chessops/util';
import { positionFromFen } from '../src/chess/core.ts';
import { MATES } from '../src/data/mates.ts';

const PER_THEME = 90;
const THEMES = [
  'mateIn1', 'mateIn2', 'mateIn3', 'backRankMate', 'smotheredMate',
  'hangingPiece', 'fork', 'pin', 'skewer', 'discoveredAttack', 'trappedPiece',
];
/** Checkmate patterns for the gallery. They choose after the others, which therefore stay as they are. */
const PER_MATE = 40;
const NAMED = MATES.map(({ id }) => id).filter((id) => !THEMES.includes(id));
const MAX_RATING: Record<string, number> = { mateIn3: 1500, smotheredMate: 1500, skewer: 1400, discoveredAttack: 1400, trappedPiece: 1500 };

const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };
/** The pieces that protect the one on a square. */
const helpers = (pos: Chess, square: number) => [...pos.kingAttackers(square, pos.board.getColor(square)!, pos.board.occupied)];
const guarded = (pos: Chess, square: number) => helpers(pos, square).length > 0;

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

/** What the position at the end has to look like. The database names some patterns more loosely than the lessons do. */
const SHAPES: Record<string, (mated: Chess, to: number) => boolean> = {
  // The king between two pieces of its own, and a queen that gives check.
  epauletteMate: (pos, to) => {
    const king = pos.board.kingOf(pos.turn)!;
    const own = (square: number) => kingAttacks(king).has(square) && pos.board.getColor(square) === pos.turn;
    return pos.board.getRole(to) === 'queen' && [1, 8].some((step) => own(king - step) && own(king + step));
  },
  // Rook and queen: one gives check from right next to the king, the other protects it.
  killBoxMate: (pos, to) => {
    const other = { rook: 'queen', queen: 'rook' }[pos.board.getRole(to) as string];
    return kingAttacks(pos.board.kingOf(pos.turn)!).has(to) && helpers(pos, to).some((square) => pos.board.getRole(square) === other);
  },
  // One bishop gives check, the other covers squares the king could go to.
  doubleBishopMate: (pos, to) => {
    const { board } = pos;
    const king = board.kingOf(pos.turn)!;
    if (board.getRole(to) !== 'bishop') return false;
    const open = [...kingAttacks(king)].filter((square) => board.getColor(square) !== pos.turn);
    return [...board.pieces(opposite(pos.turn), 'bishop')].some(
      (square) => square !== to && open.some((way) => attacks(board.get(square)!, square, board.occupied.without(king)).has(way)),
    );
  },
  // The queen right next to the king, protected.
  helperMate: (pos, to) => {
    const king = pos.board.kingOf(pos.turn)!;
    return pos.board.getRole(to) === 'queen' && kingAttacks(king).has(to) && guarded(pos, to) && !SHAPES['scholarsMate']!(pos, to);
  },
  // The same on f7 or f2, with the king still at home.
  scholarsMate: (pos, to) => {
    const king = pos.board.kingOf(pos.turn)!;
    const [home, weak] = pos.turn === 'black' ? [60, 53] : [4, 13];
    return king === home && to === weak && pos.board.getRole(to) === 'queen';
  },
  // Check along the edge, and one more rook or queen that covers the whole line next to it.
  ladderMate: (pos, to) => {
    const king = pos.board.kingOf(pos.turn)!;
    const heavy = (square: number) => ['rook', 'queen'].includes(pos.board.getRole(square) ?? '');
    if (!heavy(to) || kingAttacks(king).has(to)) return false;
    return [squareRank, squareFile].some((lineOf) => {
      const line = lineOf(king);
      if (lineOf(to) !== line || (line !== 0 && line !== 7)) return false;
      const next = line ? 6 : 1;
      const ways = [...kingAttacks(king)].filter((square) => lineOf(square) === next);
      return [...pos.board[opposite(pos.turn)]].some(
        (square) => square !== to && heavy(square) && lineOf(square) === next && !ways.includes(square) &&
          ways.every((way) => !pos.board.has(way) && attacks(pos.board.get(square)!, square, pos.board.occupied).has(way)),
      );
    });
  },
};

/** Patterns the database has no name for, told by the position alone. */
const NAMELESS = ['helperMate', 'scholarsMate', 'ladderMate'];

function ends(theme: string, fen: string, moves: string): boolean {
  const pos = positionFromFen(fen);
  const all = moves.split(' ').map((uci) => parseUci(uci) as NormalMove);
  for (const move of all) pos.play(move);
  return pos.isCheckmate() && (SHAPES[theme]?.(pos, all.at(-1)!.to) ?? true);
}

type Puzzle = [id: string, fen: string, moves: string, rating: number];
const pools = new Map<string, Puzzle[]>(THEMES.map((theme) => [theme, []]));
const mates = new Map<string, Puzzle[]>(NAMED.map((theme) => [theme, []]));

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
  // Short enough to see the picture at the end from the start.
  if (Number(rating) > 1500 || !tags.some((tag) => /^mateIn[123]$/.test(tag))) continue;
  const named = NAMED.filter((theme) => tags.includes(theme));
  // One puzzle shows one pattern. Whatever has a name of its own is not a plain protected queen.
  const fits = named.length ? named : tags.includes('backRankMate') || tags.includes('smotheredMate') ? [] : NAMELESS;
  if (named.length > 1) continue;
  for (const theme of fits) if (ends(theme, fen!, moves!)) mates.get(theme)!.push([id!, fen!, moves!, Number(rating)]);
}

const used = new Set<string>();
const out: Record<string, Puzzle[]> = {};
/** Rare themes choose first so a shared puzzle does not leave them short. */
function pick(from: Map<string, Puzzle[]>, most: number) {
  for (const [theme, pool] of [...from].sort((a, b) => a[1].length - b[1].length)) {
    const free = pool.filter(([id]) => !used.has(id)).sort((a, b) => a[3] - b[3]);
    const count = Math.min(most, free.length);
    // Spread evenly over the rating range, easiest first.
    out[theme] = Array.from({ length: count }, (_, i) => free[Math.floor((i * free.length) / count)]!);
    for (const [id] of out[theme]) used.add(id);
    console.log(theme, pool.length, '→', count, `(${out[theme][0]?.[3]}–${out[theme].at(-1)?.[3]})`);
  }
}
pick(pools, PER_THEME);
pick(mates, PER_MATE);
writeFileSync(process.argv[3] ?? 'src/data/puzzles.json', JSON.stringify(Object.fromEntries([...THEMES, ...NAMED].map((t) => [t, out[t]]))));
