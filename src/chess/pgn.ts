import { ChildNode, Node, defaultGame, makePgn, parseComment, parsePgn, startingPosition, type PgnNodeData } from 'chessops/pgn';
import { makeSanAndPlay, parseSan } from 'chessops/san';
import type { Color, NewGame } from '../../shared/types.ts';
import { INITIAL_FEN, fenOf, uciOf } from './core.ts';
import type { GameLine, Ply } from './game.ts';

export type ImportedGame = {
  headers: Record<string, string>;
  white: string;
  black: string;
  result: string;
  playedOn: string | null;
  line: GameLine;
  /** Set when the text stopped making sense part-way; the moves before that are kept. */
  problem: string | null;
};

const STANDARD = new Set(['', 'standard', 'chess', 'from position', 'normal']);

const formatClock = (seconds: number) => {
  const whole = Math.max(0, seconds);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = Math.floor(whole % 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

const known = (value: string | undefined) => (value && !/^[?.*\s]+$/.test(value) ? value.trim() : null);

/** Reads every game in a PGN text. Games without moves are left out. */
export function importPgn(text: string): { games: ImportedGame[]; skipped: string[] } {
  const games: ImportedGame[] = [];
  const skipped: string[] = [];
  // chess.com's clipboard text sometimes carries non-breaking spaces and a byte-order mark.
  const clean = text.replace(/^\uFEFF/, '').replace(/\u00A0/g, ' ').trim();
  if (!clean) return { games, skipped };

  for (const game of parsePgn(clean, () => new Map())) {
    const headers = Object.fromEntries(game.headers);
    const white = known(headers['White']) ?? 'White';
    const black = known(headers['Black']) ?? 'Black';
    const title = `${white} vs ${black}`;
    const variant = (headers['Variant'] ?? '').toLowerCase();
    if (!STANDARD.has(variant)) {
      skipped.push(`${title}: ${headers['Variant']} is not supported, only standard chess.`);
      continue;
    }
    const start = startingPosition(game.headers);
    if (start.isErr) {
      skipped.push(`${title}: the starting position is not valid.`);
      continue;
    }
    const pos = start.unwrap();
    const line: GameLine = { startFen: game.headers.has('FEN') ? fenOf(pos) : INITIAL_FEN, plies: [] };
    let problem: string | null = null;
    for (const node of game.moves.mainline()) {
      const move = parseSan(pos, node.san);
      if (!move) {
        problem = `Move ${pos.fullmoves}${pos.turn === 'white' ? '.' : '...'}${node.san} is not legal, so the game stops there.`;
        break;
      }
      const uci = uciOf(pos, move);
      const san = makeSanAndPlay(pos, move);
      const clock = node.comments?.map((c) => parseComment(c).clock).find((c) => c !== undefined);
      line.plies.push({ uci, san, fen: fenOf(pos), clock });
    }
    if (!line.plies.length) {
      skipped.push(problem ? `${title}: ${problem}` : `${title}: there are no moves in it.`);
      continue;
    }
    games.push({
      headers,
      white,
      black,
      result: known(headers['Result']) ?? '*',
      playedOn: known(headers['UTCDate'] ?? headers['Date'])?.replaceAll('.', '-') ?? null,
      line,
      problem,
    });
  }
  return { games, skipped };
}

export type Branch = { fromPly: number; plies: Ply[]; label?: string };

/** Writes a PGN. Branches become variations of the main line. */
export function exportPgn(
  headers: Record<string, string>,
  line: GameLine,
  branches: readonly Branch[] = [],
): string {
  const game = defaultGame<PgnNodeData>(() => new Map(Object.entries(headers)));
  if (line.startFen !== INITIAL_FEN) {
    game.headers.set('SetUp', '1');
    game.headers.set('FEN', line.startFen);
  }
  const data = (ply: Ply): PgnNodeData =>
    ply.clock === undefined
      ? { san: ply.san }
      : { san: ply.san, comments: [`[%clk ${formatClock(ply.clock)}]`] };
  const append = (from: Node<PgnNodeData>, plies: readonly Ply[]) => {
    const nodes: Node<PgnNodeData>[] = [];
    for (const ply of plies) {
      const child = new ChildNode(data(ply));
      from.children.push(child);
      nodes.push(child);
      from = child;
    }
    return nodes;
  };
  const trunk = [game.moves, ...append(game.moves, line.plies)];
  for (const branch of branches) {
    if (!branch.plies.length || !trunk[branch.fromPly]) continue;
    const [first] = append(trunk[branch.fromPly]!, branch.plies);
    if (branch.label) (first as ChildNode<PgnNodeData>).data.startingComments = [branch.label];
  }
  return makePgn(game);
}

/** What the database stores for an imported game. */
export function toNewGame(game: ImportedGame, side: Color | null, opening: string | null): NewGame {
  return {
    source: 'imported',
    white: game.white,
    black: game.black,
    result: game.result,
    playedOn: game.playedOn,
    opening,
    plies: game.line.plies.length,
    side,
    pgn: exportPgn(game.headers, game.line),
    identity: [
      game.white,
      game.black,
      game.playedOn ?? '',
      game.line.startFen,
      game.line.plies.map((p) => p.uci).join(' '),
    ].join('|'),
  };
}

/** Works out which player is the user: a remembered name, or the one name in every game. */
export function detectSide(
  games: readonly ImportedGame[],
  names: readonly string[],
): { name: string | null; sideOf: (game: ImportedGame) => Color | null } {
  const mine = new Set(names.map((name) => name.toLowerCase()));
  let inferred: string | null = null;
  if (games.length > 1 && !games.some((g) => mine.has(g.white.toLowerCase()) || mine.has(g.black.toLowerCase()))) {
    const first = games[0]!;
    const common = [first.white, first.black].filter((name) =>
      games.every((g) => [g.white, g.black].some((n) => n.toLowerCase() === name.toLowerCase())),
    );
    if (common.length === 1 && !['white', 'black'].includes(common[0]!.toLowerCase())) {
      inferred = common[0]!;
      mine.add(inferred.toLowerCase());
    }
  }
  return {
    name: inferred,
    sideOf: ({ white, black }) => {
      const w = mine.has(white.toLowerCase());
      const b = mine.has(black.toLowerCase());
      return w === b ? null : w ? 'white' : 'black';
    },
  };
}
