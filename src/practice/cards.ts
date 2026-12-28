// What the practice pages deal out: positions from the user's own games, and pattern puzzles.
import type { DoneExercise, Mistake, MistakeKind, Outcome } from '../../shared/types.ts';
import { fenAfter, sanOf } from '../chess/core.ts';
import { useSettings } from '../state/settings.ts';
import { PATTERNS, lengthOf, loadPuzzles, patternById, type Pattern, type Puzzle } from './patterns.ts';

/**
 * A mistake in a game, and the move that made it pay: from a tournament, or from one of the user's own
 * games seen from the other side. It has all it takes to be shown again later.
 */
export type EventMoment = {
  fen: string;
  /** The mistake. */
  lead: { fen: string; uci: string };
  /** The move to find, and how the game went on. */
  line: string[];
  white: string;
  black: string;
  event: string;
  /** Where to see it in the game. */
  to: string;
  /** The mistake was the user's, who now looks for the opponent's best answer: what was better, and what to ask to see it coming. */
  own?: { better: string | null; ask: string };
  /** How long the checkmate is, when the answer forces one. */
  mateIn?: number | null;
};

export type Card =
  | { from: 'game'; mistake: Mistake }
  | { from: 'pattern'; pattern: string; puzzle: Puzzle }
  | { from: 'event'; moment: EventMoment };

export const KINDS: { kind: MistakeKind; name: string; about: string }[] = [
  { kind: 'missed-mate', name: 'Missed checkmates', about: 'You could have ended the game here' },
  { kind: 'blunder', name: 'Blunders', about: 'The moves that cost you the most' },
  { kind: 'missed-chance', name: 'Missed chances', about: 'Your opponent slipped and got away with it' },
];
const SESSION = 10;

/** The same exercise has the same key, however often its game is imported or analysed. */
export const keyOf = (card: Card) =>
  card.from === 'game' ? `${card.mistake.kind}|${card.mistake.fen}` : card.from === 'event' ? `event|${card.moment.fen}` : `${card.pattern}|${card.puzzle[0]}`;

/** How many exercises were finished. Patterns solved before that was remembered are known by their number only. */
export const countDone = (done: readonly DoneExercise[], patterns: Record<string, { solved: string[] }>) =>
  new Set([...done.map(({ key }) => key), ...Object.entries(patterns).flatMap(([pattern, { solved }]) => solved.map((id) => `${pattern}|${id}`))]).size;

/** The position to solve. */
export const positionOf = (card: Card) =>
  card.from === 'game' ? card.mistake.fen : card.from === 'event' ? card.moment.fen : fenAfter(card.puzzle[1], card.puzzle[2].split(' ').slice(0, 1));

export const patternOf = (card: Card): Pattern | null =>
  card.from === 'pattern' ? patternById(card.pattern) : null;

export function titleOf(card: Card): string {
  if (card.from === 'pattern') return patternOf(card)?.name ?? 'Pattern';
  if (card.from === 'event') {
    const { own, lead, white, black } = card.moment;
    return own ? `Their answer to ${sanOf(lead.fen, lead.uci)}` : `${white} vs ${black}`;
  }
  const { kind, mateIn, fen, played } = card.mistake;
  if (kind === 'missed-mate') return `Checkmate in ${mateIn}`;
  return `Instead of ${sanOf(fen, played)}`;
}

/** Whether the user has found it, however many tries it took. In hardcore only the first try counts, without a hint. */
export const solves = (outcome: Outcome, hardcore: boolean) => outcome === 'clean' || (outcome === 'helped' && !hardcore);

/** Whether a missed checkmate is short enough for the user. Everything else always is. */
export const inReach = (mistake: Mistake, longest: number) =>
  mistake.kind !== 'missed-mate' || (mistake.mateIn ?? 1) <= longest;

export const due = (mistakes: Mistake[], kind?: MistakeKind) =>
  mistakes
    .filter((m) => (!kind || m.kind === kind) && m.dueAt <= Date.now())
    .sort((a, b) => a.box - b.box || a.dueAt - b.dueAt);

function patternCards(pattern: string, puzzles: Puzzle[], solved: string[], count: number): Card[] {
  const known = new Set(solved);
  const fresh = puzzles.filter(([id]) => !known.has(id));
  return (fresh.length ? fresh : puzzles).slice(0, count).map((puzzle) => ({ from: 'pattern', pattern, puzzle }));
}

const own = (list: Mistake[]): Card[] => list.map((mistake) => ({ from: 'game', mistake }));

/** The same mistake in two games is one exercise. */
const once = (cards: Card[]) => [...new Map(cards.map((card) => [keyOf(card), card])).values()];

/** Two positions of a game that are closer than this, in moves of both sides, look much the same. */
const APART = 12;

/** The mistakes that do not look like one before them, and then the others. */
function spread(mistakes: Mistake[]): { first: Mistake[]; rest: Mistake[] } {
  const [first, rest]: [Mistake[], Mistake[]] = [[], []];
  for (const m of mistakes) (first.some((one) => one.gameId === m.gameId && Math.abs(one.ply - m.ply) < APART) ? rest : first).push(m);
  return { first, rest };
}

/** Some of the user's mistakes, those that are due first. */
export function dealOwn(mistakes: Mistake[]): Card[] {
  const ready = due(mistakes);
  // Nothing is due, but the user came to practise: go through them anyway.
  const { first, rest } = spread(ready.length ? ready : mistakes);
  return once(own([...first, ...rest])).slice(0, SESSION);
}

/** Of today's exercises from the user's own games, how many are about what costs them the most. */
const ABOUT_FOCUS = 3;

/** `focus` has the ids of the mistakes to work on first. */
export async function dealCards(deck: string, all: Mistake[], focus: ReadonlySet<string> = new Set()): Promise<Card[]> {
  const { patterns, settings } = useSettings.getState();
  const { mateLimit } = settings;
  const mistakes = all.filter((m) => inReach(m, mateLimit));
  if (KINDS.some((k) => k.kind === deck)) return dealOwn(mistakes.filter((m) => m.kind === deck));
  const puzzles = await loadPuzzles();
  const short = (pattern: Pattern) => {
    const all = puzzles[pattern.id]!;
    const fitting = pattern.mate ? all.filter((puzzle) => lengthOf(puzzle) <= mateLimit) : all;
    return fitting.length ? fitting : all;
  };
  if (deck !== 'today') {
    const pattern = patternById(deck);
    if (!pattern) return [];
    // Whoever opens "Checkmate in 3" wants checkmates in three.
    return patternCards(deck, pattern.mate === 'in' ? puzzles[deck]! : short(pattern), patterns[deck]?.solved ?? [], SESSION);
  }
  const ready = due(mistakes);
  const first = ready.filter(({ id }) => focus.has(id)).slice(0, ABOUT_FOCUS);
  const mine = once(own(spread([...first, ...ready.filter((m) => !first.includes(m))]).first)).slice(0, 6);
  // The first patterns are the easiest; harder ones join as those are solved.
  const open = PATTERNS.filter((_, i) => i < 4 || (patterns[PATTERNS[i - 3]!.id]?.solved.length ?? 0) >= 5);
  const needed = SESSION - mine.length;
  const byPattern = open.map((p) => patternCards(p.id, short(p), patterns[p.id]?.solved ?? [], needed));
  const mixed: Card[] = [];
  for (let i = 0; mixed.length < needed && i < needed; i++)
    for (const cards of byPattern) if (cards[i] && mixed.length < needed) mixed.push(cards[i]!);
  // One of your own, then a pattern, and so on.
  return Array.from({ length: SESSION }, (_, i) => [mine[i], mixed[i]]).flat().filter((c) => c !== undefined);
}
