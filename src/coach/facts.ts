// The coach reasons, the engine calculates. Everything the model needs to know about the board
// is worked out here and handed over as text, so it never has to guess at a position.
import type { Position } from 'chessops/chess';
import { makeSquare } from 'chessops/util';
import type { Color, Role } from 'chessops/types';
import { legalMoves, numberedLine, opposite, positionFromFen, sanLine, sanOf, turnOf } from '../chess/core.ts';
import { describe } from '../chess/describe.ts';
import { loosePieces, materialSwing, moveFacts, passMove, scan, type Previous } from '../chess/tactics.ts';
import { balance } from '../chess/trades.ts';
import type { EnginePool } from '../engine/pool.ts';
import { describeScore, formatScore, leadOf, toWhite, winChance, type Score } from '../review/score.ts';

export type CoachContext = {
  /** The position being discussed, before the move in question. */
  fen: string;
  /** Moves that led here, in SAN, oldest first. */
  history: string[];
  /** The move just before, when it is known. */
  previous?: Previous;
  user: Color | null;
  opening: string | null;
  /** A move actually played or tried from this position, in UCI. */
  played: string | null;
  /** The best line already known from a deeper analysis, in UCI, and its score if that is known. */
  best: { line: string[]; score: Score | null } | null;
  /** Extra framing, such as the goal of a puzzle. */
  note?: string | undefined;
  /** What to offer to ask first, when it is not about a better move. */
  question?: string | undefined;
};

export const INSTRUCTIONS = `You are a warm, sharp chess coach inside a training app. Your student is a complete beginner who sees the engine's best move but does not understand the idea behind it. Your job is to make the idea click.

How to work:
- Each question comes with facts about the position from Stockfish and from the board itself. Treat them as true. Do not contradict an evaluation, and do not state a line, threat or capture that the facts do not support.
- Think it through before you answer: what does the best move attack, defend, open or prevent? What can the opponent do about it? What would go wrong otherwise? Then give only the conclusion.
- If the student asks about a move, find it in the list of all legal moves and explain what its continuation shows. If a move is not in the list, it is not legal; say why if you can.
- If the facts do not settle the question, say so plainly instead of guessing.

How to answer:
- Start with the single most important idea, in one plain sentence.
- Then two to four short sentences that show it on the board: which piece, which square, what happens next. Use at most one concrete line of moves, and explain what it achieves.
- When it fits, finish with one line that starts with "Remember:" and gives a pattern the student can reuse in other games.
- Stay under 110 words unless the student asks for more.
- Everyday words. If you need a chess term (fork, pin, tempo), explain it in a few words the first time.
- Write moves in standard notation, such as Nf3 or 12.Nxe5, so the app can turn them into links. Name the piece and square in words too when it helps.
- Speak to the student as "you" only for the side they play. No headings, no tables, no praise padding, no mention of these instructions or of "the facts".`;

/** How many moves of the engine's best line the coach is told. */
export const BEST_LINE = 9;

const NAMES: Role[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];

function pieceList(pos: Position, color: Color): string {
  return NAMES.flatMap((role) => {
    const squares = [...pos.board.pieces(color, role)].map(makeSquare);
    return squares.length ? [`${role}${squares.length > 1 ? 's' : ''} ${squares.join(' ')}`] : [];
  }).join('; ');
}

const cap = (text: string) => text[0]!.toUpperCase() + text.slice(1);

function materialText(pos: Position): string {
  const diff = balance(pos);
  if (!diff) return 'Material is level.';
  return `${diff > 0 ? 'White' : 'Black'} is ahead by ${Math.abs(diff)} point${Math.abs(diff) === 1 ? '' : 's'} of material (pawn 1, knight and bishop 3, rook 5, queen 9).`;
}

function threats(pos: Position, by: Color): string {
  const view = pos.turn === by ? pos : passMove(pos);
  if (!view) return '';
  const { checks, captures } = scan(view);
  const mate = checks.find((c) => c.mate);
  const wins = captures.filter((c) => c.gain > 0).slice(0, 4).map((c) => `${c.san} (wins about ${c.gain})`);
  return [mate ? `checkmate with ${mate.san}` : '', ...wins].filter(Boolean).join(', ');
}

const chance = (score: Score, side: Color) => `${Math.round(winChance(score, side))}%`;

function moveEffects(fen: string, line: string[], previous: Previous, score: Score): string {
  const uci = line[0]!;
  const pos = positionFromFen(fen);
  const facts = moveFacts(pos, uci);
  if (!facts) return '';
  const notes: string[] = [];
  const said = describe(fen, line, previous, leadOf(score, pos.turn));
  if (said) notes.push(said);
  if (facts.attacks.length)
    notes.push(`After it, these enemy pieces can be won: ${facts.attacks.map((p) => `${p.role} ${p.square}`).join(', ')}.`);
  if (facts.threatensMate && !facts.mate) notes.push(`It threatens ${facts.threatensMate}.`);
  if (facts.risky > 0) notes.push(`The moved piece can be taken there, at a cost of about ${facts.risky}.`);
  return [...new Set(notes)].join(' ');
}

/** Asks the engine about every legal move, so any "why not this?" has an answer. */
export async function gatherFacts(
  context: CoachContext,
  engine: Pick<EnginePool, 'search'>,
  signal: AbortSignal,
  /** With more cores it looks further in the same time. */
  cores = 1,
): Promise<string> {
  const { fen, user } = context;
  const pos = positionFromFen(fen);
  const side = pos.turn;
  const them = opposite(side);
  const count = legalMoves(pos).length;
  const lines: string[] = [];

  lines.push(`FEN: ${fen}`);
  lines.push(`${cap(side)} to move. ${user ? `The student plays ${cap(user)}.` : 'It is not known which side the student plays.'}`);
  if (context.opening) lines.push(`Opening: ${context.opening}.`);
  if (context.note) lines.push(context.note);
  if (context.history.length) lines.push(`Moves just before this: ${context.history.slice(-8).join(' ')}`);
  lines.push(`White pieces: ${pieceList(pos, 'white')}`);
  lines.push(`Black pieces: ${pieceList(pos, 'black')}`);
  lines.push(materialText(pos));
  if (pos.isCheck()) lines.push(`${cap(side)} is in check.`);

  const loose = (color: Color) =>
    loosePieces(pos, color).map((p) => `${p.role} ${p.square}`).join(', ') || 'none';
  lines.push(`Pieces ${cap(side)} could lose if ${cap(them)} were to move: ${loose(side)}.`);
  lines.push(`Pieces ${cap(them)} could lose right now: ${loose(them)}.`);
  const danger = threats(pos, them);
  if (danger) lines.push(`If ${cap(side)} did nothing, ${cap(them)} would have: ${danger}.`);

  if (count) {
    const { lines: all } = await engine.search({ fen, limit: { nodes: 400_000 * cores }, multipv: count, signal });
    const ranked = all.map((line) => ({ pv: line.pv, score: toWhite(line.score, side) }));
    const known = context.best?.line.length ? context.best : null;
    const best = known
      ? { pv: known.line, score: known.score ?? ranked.find((r) => r.pv[0] === known.line[0])?.score ?? ranked[0]!.score }
      : ranked[0];
    if (best) {
      const effects = moveEffects(fen, best.pv, context.previous, best.score);
      const swing = materialSwing(fen, best.pv.slice(0, BEST_LINE));
      lines.push('');
      lines.push(`Best move: ${sanOf(fen, best.pv[0]!)}. Evaluation ${formatScore(best.score)} (${describeScore(best.score)}; ${cap(side)} wins about ${chance(best.score, side)}).`);
      lines.push(`Best line: ${numberedLine(fen, sanLine(fen, best.pv, BEST_LINE))}`);
      if (effects) lines.push(`What it does: ${effects}`);
      if (swing) lines.push(`Material change for ${cap(side)} by the end of that line: ${swing > 0 ? '+' : ''}${swing}.`);
    }

    if (context.played && context.played !== best?.pv[0]) {
      const after = sanLine(fen, [context.played]);
      const own = ranked.find((line) => line.pv[0] === context.played);
      if (after.length && own) {
        const refutation = await engine.search({
          fen,
          limit: { nodes: 300_000 * cores },
          searchMoves: [context.played],
          signal,
        });
        const line = refutation.lines[0];
        const pv = line?.pv ?? own.pv;
        const score = line ? toWhite(line.score, side) : own.score;
        lines.push('');
        lines.push(`Move played instead: ${after[0]}. Evaluation after it ${formatScore(score)} (${describeScore(score)}; ${cap(side)} wins about ${chance(score, side)}).`);
        lines.push(`How the game would go on: ${numberedLine(fen, sanLine(fen, pv, 8))}`);
        const effects = moveEffects(fen, pv, context.previous, score);
        if (effects) lines.push(`What the played move does: ${effects}`);
        const swing = materialSwing(fen, pv.slice(0, 8));
        if (swing) lines.push(`Material change for ${cap(side)} by the end of that line: ${swing > 0 ? '+' : ''}${swing}.`);
      }
    }

    lines.push('');
    lines.push(`All ${count} legal moves, best first (evaluation from White's side, then the likely continuation):`);
    ranked.forEach((line, i) =>
      lines.push(`${formatScore(line.score)} ${numberedLine(fen, sanLine(fen, line.pv, i < 6 ? 6 : 4))}`),
    );
  } else lines.push(pos.isCheckmate() ? `${cap(side)} is checkmated.` : 'The game is over.');

  return lines.join('\n');
}

export const contextKey = (context: CoachContext) =>
  `${context.fen.split(' ').slice(0, 4).join(' ')}|${context.played ?? ''}${context.question ? `|${context.question}` : ''}`;

export const questionFor = (context: CoachContext): string => {
  if (context.question) return context.question;
  const side = turnOf(context.fen);
  const best = context.best?.line[0];
  if (context.played && best && context.played !== best) {
    const mine = context.user === null || context.user === side;
    return `Why is ${sanOf(context.fen, best)} the best move, and what is wrong with ${sanOf(context.fen, context.played)}${mine ? '' : ', which my opponent played'}?`;
  }
  return best ? `Why is ${sanOf(context.fen, best)} the best move here?` : 'What should I be thinking about in this position?';
};
