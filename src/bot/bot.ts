import type { Position } from 'chessops/chess';
import { parseSquare, squareFile, squareRank } from 'chessops/util';
import { legalMoves, opposite, positionFromFen, type Color } from '../chess/core.ts';
import { lastFen, type GameLine } from '../chess/game.ts';
import { moveFacts } from '../chess/tactics.ts';
import { VALUE } from '../chess/trades.ts';
import { MAX_UCI_ELO, MIN_UCI_ELO, type EngineLine, type UciEngine } from '../engine/uci.ts';

export type Style = 'balanced' | 'attacking' | 'solid';

export const MIN_ELO = 300;
/** One step above the engine's own scale: no limits at all. */
export const FULL_STRENGTH = 3200;

export const LEVELS: { elo: number; name: string; about: string }[] = [
  { elo: 300, name: 'First steps', about: 'Moves almost at random. Good for learning to spot free pieces.' },
  { elo: 500, name: 'Newcomer', about: 'Leaves pieces hanging and misses simple threats.' },
  { elo: 800, name: 'Beginner', about: 'Sees some threats, still gives pieces away.' },
  { elo: 1100, name: 'Improving', about: 'Punishes obvious mistakes, makes a few of its own.' },
  { elo: 1400, name: 'Casual club', about: 'Knows basic tactics and rarely hangs a piece.' },
  { elo: 1800, name: 'Club player', about: 'You will need a plan.' },
  { elo: 2200, name: 'Expert', about: 'Very few mistakes.' },
  { elo: 2600, name: 'Grandmaster', about: 'Here to teach you humility.' },
  { elo: FULL_STRENGTH, name: 'Stockfish', about: 'Full strength. Nobody beats this.' },
];

export const levelFor = (elo: number) =>
  LEVELS.reduce((best, level) => (elo >= level.elo ? level : best), LEVELS[0]!);

const worth = ({ score }: EngineLine) =>
  'mate' in score ? (score.mate > 0 ? 1500 - score.mate * 10 : -1500 - score.mate * 10) : score.cp;

/**
 * Below the engine's own scale, imitate a beginner: look at every move, then choose with noise
 * that grows as the rating falls. scripts/calibrate-bot.ts checks the ladder by self-play.
 */
export function noisyChoice(lines: readonly EngineLine[], spread: number, random: () => number): string {
  const best = Math.max(...lines.map(worth));
  const weights = lines.map((line) => Math.exp(-Math.min(900, best - worth(line)) / spread));
  let roll = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lines.length; i++) {
    roll -= weights[i]!;
    if (roll <= 0) return lines[i]!.pv[0]!;
  }
  return lines[0]!.pv[0]!;
}

/**
 * Noise per rating, measured by self-play against Stockfish's lowest official level (1320) and
 * down from there. The ratings below 1320 are therefore approximate.
 */
const NOISE: [elo: number, spread: number][] = [
  [300, 340],
  [500, 235],
  [800, 160],
  [1100, 112],
  [MIN_UCI_ELO, 82],
];

export function noiseFor(elo: number): number {
  const rating = Math.max(MIN_ELO, Math.min(MIN_UCI_ELO, elo));
  const i = NOISE.findIndex(([to]) => rating <= to);
  const [toElo, to] = NOISE[i]!;
  const [fromElo, from] = NOISE[Math.max(0, i - 1)]!;
  if (toElo === fromElo) return to;
  return from * (to / from) ** ((rating - fromElo) / (toElo - fromElo));
}

export const BEGINNER_NODES = 12_000;

/** The engine picks a limited-strength move at a shallow depth; searching on is wasted time. */
const limitedNodes = (elo: number) => (elo < 1700 ? 40_000 : elo < 2200 ? 150_000 : 400_000);

const distance = (a: number, b: number) =>
  Math.max(Math.abs(squareFile(a) - squareFile(b)), Math.abs(squareRank(a) - squareRank(b)));

/** How much a move suits a style, in centipawns the bot is willing to pay for it. */
export function styleBonus(pos: Position, uci: string, style: Style): number {
  if (style === 'balanced') return 0;
  const facts = moveFacts(pos, uci);
  if (!facts) return 0;
  const me: Color = pos.turn;
  const enemyKing = pos.board.kingOf(opposite(me))!;
  const from = parseSquare(facts.from)!;
  const to = parseSquare(facts.to)!;
  const closer = distance(from, enemyKing) - distance(to, enemyKing);
  const evenTrade = facts.capture && facts.gain === 0 && VALUE[facts.capture] >= 3;
  if (style === 'attacking') {
    let bonus = 0;
    if (facts.check) bonus += 25;
    if (facts.threatensMate) bonus += 30;
    if (facts.piece !== 'king') bonus += Math.max(-10, Math.min(15, closer * 6));
    if (facts.piece === 'pawn' && Math.abs(squareFile(to) - squareFile(enemyKing)) <= 1) bonus += 12;
    if (evenTrade) bonus -= facts.capture === 'queen' ? 40 : 15;
    if (facts.risky > 0) bonus += 10;
    return bonus;
  }
  let bonus = 0;
  if (facts.castles) bonus += 30;
  if (evenTrade) bonus += facts.capture === 'queen' ? 30 : 15;
  if (facts.risky > 0) bonus -= 25;
  const myKing = pos.board.kingOf(me)!;
  if (facts.piece === 'pawn' && distance(from, myKing) <= 2) bonus -= 12;
  if (facts.piece === 'pawn' && Math.abs(squareRank(to) - squareRank(from)) === 2) bonus -= 5;
  return bonus;
}

/** How far below its own first choice the bot may go for the sake of style. */
const STYLE_BUDGET = 40;

export async function engineMove(
  engine: Pick<UciEngine, 'search'>,
  line: GameLine,
  bot: { elo: number; style: Style },
  options: { signal?: AbortSignal; random?: () => number } = {},
): Promise<string> {
  const random = options.random ?? Math.random;
  const fen = lastFen(line);
  const pos = positionFromFen(fen);
  const moves = legalMoves(pos);
  if (moves.length === 1) return moves[0]!.uci;
  const base = {
    fen: line.startFen,
    moves: line.plies.map((p) => p.uci),
    ...(options.signal ? { signal: options.signal } : {}),
  };

  if (bot.elo < MIN_UCI_ELO) {
    const { lines } = await engine.search({ ...base, limit: { nodes: BEGINNER_NODES }, multipv: moves.length });
    const styled =
      bot.style === 'balanced'
        ? lines
        : lines.map((l) =>
            'cp' in l.score ? { ...l, score: { cp: l.score.cp + styleBonus(pos, l.pv[0]!, bot.style) } } : l,
          );
    return noisyChoice(styled, noiseFor(bot.elo), random);
  }

  const limited = bot.elo < FULL_STRENGTH;
  const choice = await engine.search({
    ...base,
    limit: limited ? { nodes: limitedNodes(bot.elo) } : { movetime: 1200 },
    ...(limited ? { elo: Math.min(MAX_UCI_ELO, bot.elo) } : {}),
  });
  if (!choice.best) throw new Error('The engine found no move.');
  if (bot.style === 'balanced') return choice.best;

  // Look at the best alternatives at full strength and take the one that fits the style, as
  // long as it is about as good as the move this rating would have played.
  const { lines } = await engine.search({ ...base, limit: { nodes: 200_000 }, multipv: Math.min(8, moves.length) });
  const own = lines.find((l) => l.pv[0] === choice.best);
  if (!own || 'mate' in own.score) return choice.best;
  const floor = worth(own) - STYLE_BUDGET;
  let picked = choice.best;
  let value = worth(own) + styleBonus(pos, choice.best, bot.style);
  for (const l of lines) {
    // Never play above the chosen strength: only consider moves close to the bot's own pick.
    if (worth(l) < floor || worth(l) > worth(own) + STYLE_BUDGET) continue;
    const total = worth(l) + styleBonus(pos, l.pv[0]!, bot.style);
    if (total > value) {
      value = total;
      picked = l.pv[0]!;
    }
  }
  return picked;
}
