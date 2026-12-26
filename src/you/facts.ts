// What one analysed game says about the user: where it went wrong and why, and how they played.
import type { Color, StoredGame } from '../../shared/types.ts';
import { INITIAL_FEN } from '../chess/core.ts';
import { fenAt, moveNumber, sideAt, type GameLine } from '../chess/game.ts';
import { importPgn } from '../chess/pgn.ts';
import { leavesFree, losesPiece, materialSwing } from '../chess/tactics.ts';
import { outcome, type GameOutcome } from '../games/outcome.ts';
import type { Label, Review } from '../review/analyse.ts';
import { winChance } from '../review/score.ts';
import { HABITS, habitsIn, secondsPerMove, speedIn, type HabitId, type Speed, type Tally } from '../rivals/study.ts';

/**
 * Why a move was a mistake. The first three are things the opponent could do next, the three after
 * them things the user could have done.
 */
export const CAUSES = ['hang', 'trick', 'mated', 'free', 'chance', 'mate', 'other'] as const;
export type CauseId = (typeof CAUSES)[number];
const THEIRS: ReadonlySet<CauseId> = new Set<CauseId>(['hang', 'trick', 'mated']);
export const isTheirs = (cause: CauseId) => THEIRS.has(cause);

export type Slip = {
  cause: CauseId;
  /** Winning chances it cost, 0 to 100. */
  cost: number;
  ply: number;
  /** The position before the move, and the move. */
  fen: string;
  uci: string;
  /** What was better. */
  better: string | null;
  /** The other side's best play after it. */
  reply: string[];
  /** How long the checkmate was that the user missed, or walked into. */
  mateIn: number | null;
  /** The piece that could be taken was put there by this very move. */
  moved: boolean;
};

export type GameFacts = {
  id: string;
  playedOn: string | null;
  /** Date and time, as far as the game says, to put several games of one day in order. */
  at: string;
  opponent: string;
  side: Color;
  result: GameOutcome;
  opening: string | null;
  /** The first moves of both sides, when the game started from the usual position. */
  start: string[];
  rating: number | null;
  speed: Speed | null;
  accuracy: number | null;
  slips: Slip[];
  /** For moves 1 to 10, 11 to 20 and so on: how many the user made, and how many were mistakes. */
  stages: { moves: number; slips: number }[];
  habits: Record<HabitId, Tally>;
  /** Seconds taken for good moves and for the big mistakes, without the first moves everybody knows. */
  thought: { good: number[]; bad: number[] };
  /** Seconds on the clock at the end. */
  left: number | null;
  /** Winning chances once both sides have made ten moves. */
  afterTen: number | null;
};

const SLIPS: ReadonlySet<Label> = new Set<Label>(['mistake', 'blunder', 'missed-chance', 'missed-mate']);
/** Moves known by heart take no time and say nothing. */
const BY_HEART = 5;
/** Moves of both sides that belong to the opening. */
const BOOK = 24;
export const STAGE = 10;

/** Why a move of the user went wrong, or null when it did not. */
export function slipAt(line: GameLine, review: Review, ply: number): Slip | null {
  const move = review.moves[ply]!;
  if (!SLIPS.has(move.label)) return null;
  const { uci } = line.plies[ply]!;
  const fen = fenAt(line, ply);
  const best = review.positions[ply]!.line;
  const reply = review.positions[ply + 1]!.line;
  const better = best[0] && best[0] !== uci ? best[0] : null;
  const cause = ((): CauseId => {
    if (move.missedMate !== null) return 'mate';
    if (move.allowedMate !== null) return 'mated';
    if (losesPiece(fen, uci, reply[0])) return 'hang';
    if (leavesFree(fen, uci, best[0])) return 'free';
    const comesTo = materialSwing(fen, [uci, ...reply]);
    if (comesTo <= -2) return 'trick';
    if (better && materialSwing(fen, best) - Math.max(0, comesTo) >= 2) return 'chance';
    return 'other';
  })();
  return {
    cause,
    cost: Math.max(0, move.before - move.after),
    ply,
    fen,
    uci,
    better,
    reply,
    mateIn: move.missedMate ?? move.allowedMate,
    moved: cause === 'hang' && reply[0]!.slice(2, 4) === uci.slice(2, 4),
  };
}

/** Null without an analysis, or when it is not known which player was the user. */
export function readGame(game: StoredGame): GameFacts | null {
  const { side, opening, id, playedOn } = game;
  const review = game.review as Review | null;
  const imported = importPgn(game.pgn).games[0];
  if (!side || !review || !imported || review.moves.length !== imported.line.plies.length) return null;
  const { line, headers } = imported;
  const startsNormally = line.startFen === INITIAL_FEN;

  const facts: GameFacts = {
    id,
    playedOn,
    at: `${playedOn ?? ''} ${headers['UTCTime'] ?? ''}`,
    opponent: side === 'white' ? game.black : game.white,
    side,
    result: outcome(game),
    opening,
    start: startsNormally ? line.plies.slice(0, BOOK).map(({ uci }) => uci) : [],
    rating: game.ratings[side],
    speed: speedIn(headers['TimeControl']),
    accuracy: game.accuracy?.[side] ?? null,
    slips: [],
    stages: [],
    habits: Object.fromEntries(HABITS.map((habit) => [habit, { yes: 0, of: 0 }])) as Record<HabitId, Tally>,
    thought: { good: [], bad: [] },
    left: null,
    afterTen: startsNormally && line.plies.length >= 20 ? winChance(review.positions[20]!.score, side) : null,
  };
  const seconds = secondsPerMove(line, side, headers['TimeControl']);
  let own = 0;
  line.plies.forEach(({ clock }, ply) => {
    if (sideAt(line, ply) !== side) return;
    const slip = slipAt(line, review, ply);
    if (slip) facts.slips.push(slip);
    const at = Math.floor((moveNumber(line, ply) - 1) / STAGE);
    while (facts.stages.length <= at) facts.stages.push({ moves: 0, slips: 0 });
    facts.stages[at]!.moves++;
    if (slip) facts.stages[at]!.slips++;
    if (clock !== undefined) facts.left = clock;
    const took = seconds[own++];
    const lost = review.moves[ply]!.before - review.moves[ply]!.after;
    if (took === undefined || own <= BY_HEART) return;
    if (lost >= 20) facts.thought.bad.push(took);
    else if (lost < 5) facts.thought.good.push(took);
  });
  for (const { id: habit, yes } of habitsIn(line, side, startsNormally)) {
    facts.habits[habit].of++;
    if (yes) facts.habits[habit].yes++;
  }
  return facts;
}
