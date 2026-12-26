import type { Position } from 'chessops/chess';
import { ChildNode, Node, defaultGame, makePgn, parseComment, parsePgn, startingPosition, type PgnNodeData } from 'chessops/pgn';
import { makeSanAndPlay, parseSan } from 'chessops/san';
import type { Color, NewGame } from '../../shared/types.ts';
import type { Score } from '../review/score.ts';
import { parseFen } from 'chessops/fen';
import { INITIAL_FEN, fenOf, problemWith, uciOf } from './core.ts';
import type { GameLine, Ply } from './game.ts';

export type ImportedGame = {
  headers: Record<string, string>;
  white: string;
  black: string;
  result: string;
  playedOn: string | null;
  line: GameLine;
  /** What an engine thought after each move, when the text says so. */
  scores: (Score | null)[];
  /** What is written about each move, in words. */
  remarks: string[];
  /** The game as text, with its comments and variations. */
  pgn: string;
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

/** "2024.05.??" becomes "2024-05"; anything that is not a date is dropped. */
const dateOf = (value: string | undefined) => {
  const [, year, month, day] = /^\s*(\d{4})(?:[.\-/](\d{2}))?(?:[.\-/](\d{2}))?/.exec(value ?? '') ?? [];
  return year ? [year, month, month && day].filter(Boolean).join('-') : null;
};

const MOVE = /^(?:\d+\.+)?(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=?[QRBN])?|[O0]-[O0](?:-[O0])?)[+#]?[!?]*$/;
const BETWEEN_MOVES = /^(?:\d+\.*|\.+|\$\d+|[!?]+|1-0|0-1|1\/2-1\/2|\*)$/;

/**
 * What a pasted text is: games as chess programs write them, bare moves, one position (FEN), or only
 * a link to a game. An article that mentions a move here and there is none of these.
 */
export function kindOfText(text: string): 'games' | 'moves' | 'position' | 'link' | null {
  const plain = text.replace(/^\uFEFF/, '').trim();
  if (/^\s*\[\s*\w+\s+"/m.test(plain)) return 'games';
  if (/^(?:[pnbrqk1-8]+\/){7}[pnbrqk1-8]+(?:\s|$)/i.test(plain) && !plain.includes('\n')) return parseFen(plain).isOk ? 'position' : null;
  if (/^https?:\/\/\S+$/.test(plain)) return 'link';
  const words = plain
    .replace(/\{[^}]*\}|;.*$/gm, ' ')
    .split(/[\s()]+/)
    .filter((word) => word && !BETWEEN_MOVES.test(word));
  const moves = words.filter((word) => MOVE.test(word)).length;
  return moves >= 2 && moves * 3 >= words.length * 2 ? 'moves' : null;
}

/** The result, when the moves have ended the game by themselves. */
const endOf = (pos: Position) => (pos.isCheckmate() ? (pos.turn === 'white' ? '0-1' : '1-0') : pos.isStalemate() || pos.isInsufficientMaterial() ? '1/2-1/2' : null);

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
    // Bare moves come without names.
    const title = headers['White'] || headers['Black'] ? `${white} vs ${black}: ` : '';
    const variant = (headers['Variant'] ?? '').toLowerCase();
    if (!STANDARD.has(variant)) {
      skipped.push(`${title}${headers['Variant']} is not supported, only standard chess.`);
      continue;
    }
    const pos = startingPosition(game.headers).unwrap((start) => start, () => null);
    if (!pos || problemWith(fenOf(pos))) {
      skipped.push(`${title}The starting position is not valid.`);
      continue;
    }
    const line: GameLine = { startFen: game.headers.has('FEN') ? fenOf(pos) : INITIAL_FEN, plies: [] };
    const scores: (Score | null)[] = [];
    const remarks: string[] = [];
    let problem: string | null = null;
    for (const node of game.moves.mainline()) {
      const move = parseSan(pos, node.san);
      if (!move) {
        problem = `Move ${pos.fullmoves}${pos.turn === 'white' ? '.' : '...'}${node.san} is not legal, so the game stops there.`;
        break;
      }
      const uci = uciOf(pos, move);
      const san = makeSanAndPlay(pos, move);
      const said = node.comments?.map((comment) => parseComment(comment)) ?? [];
      const clock = said.find((c) => c.clock !== undefined)?.clock;
      const thought = said.find((c) => c.evaluation)?.evaluation;
      line.plies.push({ uci, san, fen: fenOf(pos), clock });
      scores.push(!thought ? null : 'mate' in thought ? { mate: thought.mate } : { cp: Math.round(thought.pawns * 100) });
      remarks.push(said.map(({ text }) => text).filter(Boolean).join(' '));
    }
    if (!line.plies.length) {
      skipped.push(`${title}${problem ?? 'There are no moves in it.'}`);
      continue;
    }
    // Pasted moves often come without a result, though the last one says it.
    const result = known(headers['Result']) ?? endOf(pos) ?? '*';
    if (result !== '*' && headers['Result'] !== result) {
      headers['Result'] = result;
      game.headers.set('Result', result);
    }
    games.push({
      headers,
      white,
      black,
      result,
      playedOn: dateOf(headers['UTCDate']) ?? dateOf(headers['Date']),
      line,
      scores,
      remarks,
      pgn: problem ? exportPgn(headers, line) : makePgn(game),
      problem,
    });
  }
  return { games, skipped };
}

/** Another way the game went, from the same starting position. */
export type Branch = { plies: readonly Ply[]; label?: string };

/**
 * Writes a PGN. Branches become variations, starting where they leave what is written already.
 * One that only plays on from the last move is left out: it would read as part of the game.
 */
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
  let end: Node<PgnNodeData> = game.moves;
  for (const ply of line.plies) {
    const child = new ChildNode(data(ply));
    end.children.push(child);
    end = child;
  }
  for (const { plies, label } of branches) {
    let node: Node<PgnNodeData> = game.moves;
    let shared = 0;
    for (; shared < plies.length; shared++) {
      const known = node.children.find((child) => child.data.san === plies[shared]!.san);
      if (!known) break;
      node = known;
    }
    if (shared === plies.length || node === end) continue;
    plies.slice(shared).forEach((ply, i) => {
      const child = new ChildNode(data(ply));
      if (i === 0 && label && node.children.length) child.data.startingComments = [label];
      node.children.push(child);
      node = child;
    });
  }
  return makePgn(game);
}

/** What the database stores for an imported game. */
export function toNewGame(game: ImportedGame, side: Color | null, opening: string | null): NewGame {
  return {
    source: 'imported',
    white: game.white.slice(0, 200),
    black: game.black.slice(0, 200),
    result: game.result.slice(0, 10),
    playedOn: game.playedOn,
    opening,
    plies: game.line.plies.length,
    side,
    pgn: game.pgn,
    identity: [
      game.white,
      game.black,
      game.playedOn ?? '',
      game.line.startFen,
      game.line.plies.map((p) => p.uci).join(' '),
    ].join('|'),
  };
}

/** Works out which player is the user: a remembered name, or else the one name in every game. */
export function detectSide(
  games: readonly ImportedGame[],
  names: readonly string[],
): { name: string | null; sideOf: (game: ImportedGame) => Color | null } {
  const mine = new Set(names.map((name) => name.toLowerCase()));
  let inferred: string | null = null;
  // Somebody whose name is known already is looking at the games of another player.
  if (games.length > 1 && !mine.size) {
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
