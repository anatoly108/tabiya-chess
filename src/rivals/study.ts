// Reads a player's games and works out how they play: their openings, what they like to do and what
// they overlook. Only the board is needed for this, no engine, so sixty games take a few seconds.
import type { Position } from 'chessops/chess';
import { isNormal, type NormalMove } from 'chessops/types';
import { makeUci, parseUci } from 'chessops/util';
import type { Color } from '../../shared/types.ts';
import { epdOfFen, opposite, positionFromFen, turnOf } from '../chess/core.ts';
import { fenAt, type GameLine } from '../chess/game.ts';
import type { ImportedGame } from '../chess/pgn.ts';
import { VALUE, exchange, loosePieces } from '../chess/tactics.ts';

export type Speed = 'bullet' | 'blitz' | 'rapid' | 'daily';

/** Something they did, out of the times they could have. */
export type Tally = { yes: number; of: number };
export const HABITS = ['queen', 'castle', 'trade', 'check', 'free', 'hang', 'mate'] as const;
export type HabitId = (typeof HABITS)[number];

/** A move to look at on the board. */
export type Example = { fen: string; uci: string };
export type Ending = 'mate' | 'resign' | 'time' | 'other';

export type Study = {
  version: 1;
  /** As it is written on chess.com. */
  name: string;
  games: number;
  speed: Speed;
  from: string | null;
  to: string | null;
  rating: number | null;
  record: { won: number; drawn: number; lost: number };
  /** What they played in positions from the first moves: position, then move, then how often. */
  book: Record<string, Record<string, number>>;
  /** Their openings with each colour, the most frequent first, as moves in UCI. */
  lines: Record<Color, OpeningLine[]>;
  habits: Record<HabitId, Tally>;
  /** Latest first. */
  examples: Record<HabitId, Example[]>;
  wins: Record<Ending, number>;
  losses: Record<Ending, number>;
  /** Seconds they usually take for a move, when the games were timed. */
  pace: number | null;
};
export type OpeningLine = { moves: string[]; games: number; score: number };

const BOOK_PLIES = 16;
const EXAMPLES = 6;

/** chess.com's own limits, for a game as long as 40 moves. */
export function speedOf(control: string | undefined): Speed {
  if (control?.includes('/')) return 'daily';
  const [initial = 0, increment = 0] = (control ?? '').split('+').map(Number);
  const total = initial + 40 * increment;
  return total < 180 ? 'bullet' : total < 600 ? 'blitz' : 'rapid';
}

export const sideOf = (game: ImportedGame, name: string): Color | null => {
  const mine = name.toLowerCase();
  return game.white.toLowerCase() === mine ? 'white' : game.black.toLowerCase() === mine ? 'black' : null;
};

const endingOf = (termination = ''): Ending =>
  /checkmate/i.test(termination) ? 'mate' : /resign/i.test(termination) ? 'resign' : /time/i.test(termination) ? 'time' : 'other';

/** Moves in UCI, and always a queen for a pawn that gets to the end. */
type Look = {
  mates: string[];
  checks: Set<string>;
  /** Trades of pieces that cost and win nothing. */
  trades: Set<string>;
  /** Captures that win a piece, taking back aside. */
  free: Set<string>;
};

/** Everything on offer for the side to move that says something about a player. */
function offers(pos: Position, recapture: number | null): Look {
  const me = pos.turn;
  const look: Look = { mates: [], checks: new Set(), trades: new Set(), free: new Set() };
  for (const [from, squares] of pos.allDests())
    for (const to of squares) {
      const move: NormalMove = pos.board.pawn.has(from) && (to < 8 || to > 55) ? { from, to, promotion: 'queen' } : { from, to };
      const key = makeUci(move);
      const next = pos.clone();
      next.play(move);
      if (next.isCheck()) {
        look.checks.add(key);
        if (next.isCheckmate()) look.mates.push(key);
      }
      const victim = pos.board.get(to);
      if (!victim || victim.color === me || to === recapture) continue;
      const gain = VALUE[victim.role] - exchange(next, to, opposite(me));
      if (gain >= 2) look.free.add(key);
      else if (gain === 0 && VALUE[victim.role] >= 3) look.trades.add(key);
    }
  return look;
}

export const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? null;

const empty = <T>(make: () => T) => Object.fromEntries(HABITS.map((id) => [id, make()])) as Record<HabitId, T>;
const noEnds = (): Record<Ending, number> => ({ mate: 0, resign: 0, time: 0, other: 0 });

/** Seconds spent on each of a side's moves. */
export function secondsPerMove(line: GameLine, side: Color, control: string | undefined): number[] {
  const [initial = 0, increment = 0] = (control ?? '').split('+').map(Number);
  let left = initial;
  const spent: number[] = [];
  line.plies.forEach(({ clock }, ply) => {
    if (turnOf(fenAt(line, ply)) !== side || clock === undefined || !left) return;
    spent.push(Math.max(0, left + increment - clock));
    left = clock;
  });
  return spent;
}

export type Note = { id: HabitId; yes: boolean; example?: Example | undefined };

/** What one game says about a player's habits: every chance they had, and whether they took it. */
export function habitsIn(line: GameLine, side: Color, startsNormally: boolean): Note[] {
  const notes: Note[] = [];
  const note = (id: HabitId, yes: boolean, example?: Example) => notes.push({ id, yes, example });
  let moves = 0;
  let queen: Example | null = null;
  let castled: Example | null = null;
  let before: { to: number; took: boolean } | null = null;
  line.plies.forEach(({ uci, san }, ply) => {
    const fen = fenAt(line, ply);
    const move = parseUci(uci);
    if (!move || !isNormal(move)) return;
    const pos = positionFromFen(fen);
    const took = pos.board.occupied.has(move.to) && !san.startsWith('O');
    if (pos.turn === side) {
      const here = { fen, uci };
      moves++;
      if (moves <= 5 && !queen && pos.board.getRole(move.from) === 'queen' && !took) queen = here;
      if (moves <= 12 && san.startsWith('O')) castled = here;

      const key = makeUci(move.promotion ? { ...move, promotion: 'queen' } : move);
      const look = offers(pos, before?.took ? before.to : null);
      const mated = look.mates.includes(key);
      if (look.mates.length) note('mate', mated, mated ? undefined : { fen, uci: look.mates[0]! });
      else {
        if (look.checks.size) note('check', look.checks.has(key), look.checks.has(key) ? here : undefined);
        if (look.trades.size) note('trade', look.trades.has(key), look.trades.has(key) ? here : undefined);
        if (look.free.size) note('free', look.free.has(key), look.free.has(key) ? undefined : { fen, uci: [...look.free][0]! });
      }
      const next = pos.clone();
      next.play(move);
      if (!next.isEnd()) {
        const loose = loosePieces(next, side).find((piece) => piece.gain >= 2);
        note('hang', loose !== undefined, loose && here);
      }
    }
    before = { to: move.to, took };
  });
  if (startsNormally && moves >= 5) note('queen', queen !== null, queen ?? undefined);
  if (startsNormally && (castled || moves >= 12)) note('castle', castled !== null, castled ?? undefined);
  return notes;
}

/** `games` in any order; those the player did not take part in are left out. */
export async function studyPlayer(
  name: string,
  games: readonly ImportedGame[],
  onProgress?: (done: number, total: number) => void | Promise<void>,
): Promise<Study | null> {
  const played = games
    .flatMap((game) => {
      const side = sideOf(game, name);
      return side && game.line.plies.length > 1 ? [{ game, side }] : [];
    })
    .sort((a, b) => stamp(b.game).localeCompare(stamp(a.game)));
  const latest = played[0];
  if (!latest) return null;

  const study: Study = {
    version: 1,
    name: latest.game[latest.side],
    games: played.length,
    speed: speedOf(latest.game.headers['TimeControl']),
    from: played.at(-1)!.game.playedOn,
    to: latest.game.playedOn,
    rating: Number(latest.game.headers[latest.side === 'white' ? 'WhiteElo' : 'BlackElo']) || null,
    record: { won: 0, drawn: 0, lost: 0 },
    book: {},
    lines: { white: [], black: [] },
    habits: empty(() => ({ yes: 0, of: 0 })),
    examples: empty(() => []),
    wins: noEnds(),
    losses: noEnds(),
    pace: null,
  };
  const spent: number[] = [];
  const openings: Record<Color, { moves: string[]; score: number }[]> = { white: [], black: [] };

  for (const [i, { game, side }] of played.entries()) {
    const { line, headers, result } = game;
    const winner = result === '1-0' ? 'white' : result === '0-1' ? 'black' : null;
    study.record[winner === null ? 'drawn' : winner === side ? 'won' : 'lost']++;
    if (winner) study[winner === side ? 'wins' : 'losses'][endingOf(headers['Termination'])]++;
    openings[side].push({ moves: line.plies.slice(0, BOOK_PLIES).map((p) => p.uci), score: winner === null ? 0.5 : winner === side ? 1 : 0 });
    spent.push(...secondsPerMove(line, side, headers['TimeControl']));

    const startsNormally = !headers['FEN'];
    if (startsNormally)
      line.plies.slice(0, BOOK_PLIES).forEach(({ uci }, ply) => {
        const fen = fenAt(line, ply);
        if (turnOf(fen) !== side) return;
        const choices = (study.book[epdOfFen(fen)] ??= {});
        choices[uci] = (choices[uci] ?? 0) + 1;
      });
    for (const { id, yes, example } of habitsIn(line, side, startsNormally)) {
      const tally = study.habits[id];
      tally.of++;
      if (yes) tally.yes++;
      // A piece they leave or a mate they miss is worth looking at, and so is what they like to do.
      if (example && study.examples[id].length < EXAMPLES) study.examples[id].push(example);
    }
    await onProgress?.(i + 1, played.length);
  }

  study.pace = median(spent);
  for (const side of ['white', 'black'] as const) study.lines[side] = linesOf(openings[side], side);
  return study;
}

const stamp = ({ headers, playedOn }: ImportedGame) =>
  `${headers['UTCDate'] ?? playedOn ?? ''} ${headers['UTCTime'] ?? headers['EndTime'] ?? ''}`;

/**
 * The openings a side goes for: every game follows the most common road for as long as at least
 * three games, or a third of them, still do the same.
 */
function linesOf(games: { moves: string[]; score: number }[], side: Color): OpeningLine[] {
  const lines: OpeningLine[] = [];
  let rest = games;
  while (rest.length && lines.length < 5) {
    let same = rest;
    const moves: string[] = [];
    for (let ply = 0; ply < BOOK_PLIES; ply++) {
      const groups = new Map<string, typeof rest>();
      for (const game of same) if (game.moves[ply]) groups.set(game.moves[ply]!, [...(groups.get(game.moves[ply]!) ?? []), game]);
      const next = [...groups.values()].sort((a, b) => b.length - a.length)[0];
      const own = (ply % 2 === 0) === (side === 'white');
      // Always as far as their own second move: before that nothing is their choice yet.
      const enough = next && (next.length >= Math.max(3, rest.length / 3) || moves.length < (side === 'white' ? 3 : 4));
      if (!enough || (!own && next.length < 2 && moves.length >= 3)) break;
      moves.push(next[0]!.moves[ply]!);
      same = next;
    }
    const score = same.reduce((sum, game) => sum + game.score, 0);
    lines.push({ moves, games: same.length, score });
    const gone = new Set(same);
    rest = rest.filter((game) => !gone.has(game));
    if (!moves.length) break;
  }
  return lines.sort((a, b) => b.games - a.games);
}
