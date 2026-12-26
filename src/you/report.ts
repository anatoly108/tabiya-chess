// The user's games taken together: what costs them the most, whether it gets better, and what
// players of the next level do differently.
import type { Color } from '../../shared/types.ts';
import { epdOfFen } from '../chess/core.ts';
import { CAUSES, isTheirs, type CauseId, type Slip } from '../review/slips.ts';
import { typical } from '../rivals/report.ts';
import { median, mostCommon, type HabitId, type Speed, type Tally } from '../rivals/study.ts';
import { STAGE, type GameFacts } from './facts.ts';

/** A slip and the game it is from. */
export type Seen = Slip & { game: GameFacts };
export type Cause = {
  id: CauseId;
  /** How much of all lost winning chances went here, 0 to 1. */
  share: number;
  /** The latest first. */
  slips: Seen[];
  /** How often in the latest games, and how often in as many games before them. */
  trend: { games: number; now: number; before: number } | null;
};
export type Opening = {
  name: string;
  side: Color;
  games: number;
  won: number;
  drawn: number;
  lost: number;
  /** Winning chances after ten moves, on average. */
  afterTen: number | null;
  /** How many were lost before ten moves were played. */
  early: number;
};
export type Stage = { from: number; to: number | null; moves: number; /** Mistakes in 100 moves. */ rate: number };
export type Step = { id: HabitId; /** How often, 0 to 1. */ you: number; next: number; /** Whether more is better. */ more: boolean; there: boolean };

export type Report = {
  /** The oldest first. */
  games: GameFacts[];
  record: { won: number; drawn: number; lost: number };
  /** chess.com keeps a rating for each speed. This is the one for the speed the user plays most. */
  rating: { now: number; change: number; since: string | null; speed: Speed | null } | null;
  accuracy: { now: number; before: number | null; /** How many games each of them is about. */ games: number } | null;
  /** The most expensive first, and what has no name last. */
  causes: Cause[];
  /** What to work on first. */
  focus: CauseId | null;
  /** How much was lost to something the opponent could do next, 0 to 1. */
  theirs: number;
  stages: Stage[];
  /** Seconds taken for a good move and for a big mistake. */
  thought: { good: number; bad: number } | null;
  /** Seconds left at the end of a usual game. */
  left: number | null;
  /** The rating of the players to compare with, and what they do. The widest gap first. */
  next: { rating: number; steps: Step[] };
  openings: Opening[];
};

/** Games to look at: enough to tell a habit from an accident, few enough to say how the user plays now. */
export const LATEST = 60;
/** Fewer say nothing. */
export const FEWEST = 3;
const LEVELS = [1000, 1400, 1900];
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const last = <T,>(items: readonly T[], size: number) => (size ? items.slice(-size) : []);
/** Two stretches of the same length to compare, ten games each at the most. */
const stretch = (games: number) => Math.min(10, Math.floor(games / 2));
const ENOUGH = 4;

/** Opening names without the variation. */
export const familyOf = (opening: string) => opening.split(/[:,]/)[0]!.trim();

/** The games whose ratings can be compared with each other: those of the speed played most. */
export function ratedOf(games: readonly GameFacts[]): GameFacts[] {
  const rated = games.filter((game) => game.rating !== null);
  const usual = mostCommon(rated.map((game) => game.speed));
  return rated.filter((game) => game.speed === usual);
}

function causesOf(games: readonly GameFacts[]): Cause[] {
  const latestFirst = [...games].reverse();
  const total = games.flatMap((game) => game.slips).reduce((sum, slip) => sum + slip.cost, 0) || 1;
  const span = stretch(games.length);
  const often = (id: CauseId, some: readonly GameFacts[]) => some.flatMap((game) => game.slips).filter((slip) => slip.cause === id).length;
  return CAUSES.map((id): Cause => {
    const slips = latestFirst.flatMap((game) => game.slips.filter((slip) => slip.cause === id).map((slip) => ({ ...slip, game })));
    return {
      id,
      slips,
      share: slips.reduce((sum, slip) => sum + slip.cost, 0) / total,
      trend: span >= ENOUGH ? { games: span, now: often(id, last(games, span)), before: often(id, last(games.slice(0, -span), span)) } : null,
    };
  })
    .filter(({ slips }) => slips.length)
    .sort((a, b) => Number(a.id === 'other') - Number(b.id === 'other') || b.share - a.share);
}

/** The same mistake in the same position happens again, but there is only one thing to learn from it. */
export const distinct = <T extends Slip>(slips: readonly T[]): T[] => {
  const seen = new Set<string>();
  return slips.filter(({ fen, uci }) => {
    const key = `${epdOfFen(fen)} ${uci}`;
    return !seen.has(key) && seen.add(key);
  });
};

/** Moves worth looking at again: the most expensive ones of the latest games, the latest first. */
export function examplesOf({ slips }: Cause, count = 3): Seen[] {
  const clear = distinct(slips).filter(({ cause, reply, better }) => (isTheirs(cause) ? reply.length : better));
  const chosen = new Set(clear.slice(0, count * 5).sort((a, b) => b.cost - a.cost).slice(0, count));
  return clear.filter((slip) => chosen.has(slip));
}

/** Moves far into the game are rare, so the last stage takes in everything that is left. */
function stagesOf(games: readonly GameFacts[]): Stage[] {
  const end = 4;
  const sums = Array.from({ length: end + 1 }, () => ({ moves: 0, slips: 0 }));
  for (const game of games)
    game.stages.forEach(({ moves, slips }, i) => {
      const sum = sums[Math.min(i, end)]!;
      sum.moves += moves;
      sum.slips += slips;
    });
  return sums.flatMap(({ moves, slips }, i) =>
    moves >= 20 ? [{ from: i * STAGE + 1, to: i === end ? null : (i + 1) * STAGE, moves, rate: (slips / moves) * 100 }] : [],
  );
}

/** What is worth comparing: not a matter of style, and in the user's hands. */
const STEPS: { id: HabitId; more: boolean }[] = [
  { id: 'hang', more: false },
  { id: 'free', more: true },
  { id: 'mate', more: true },
  { id: 'castle', more: true },
  { id: 'queen', more: false },
];

function stepsTo(rating: number, games: readonly GameFacts[]): Step[] {
  /** How far there is to go, so that 5 of 100 against 10 counts as much as 90 against 95. */
  const gap = ({ you, next, more }: Step) => {
    const odds = (p: number) => Math.log(Math.max(p, 0.01) / Math.max(1 - p, 0.01));
    return (odds(next) - odds(you)) * (more ? 1 : -1);
  };
  return STEPS.flatMap(({ id, more }): Step[] => {
    const tally = games.reduce<Tally>((sum, { habits }) => ({ yes: sum.yes + habits[id].yes, of: sum.of + habits[id].of }), { yes: 0, of: 0 });
    if (tally.of < 5) return [];
    const you = tally.yes / tally.of;
    const next = typical(id, rating);
    return [{ id, you, next, more, there: more ? you >= next : you <= next }];
  }).sort((a, b) => gap(b) - gap(a));
}

function openingsOf(games: readonly GameFacts[]): Opening[] {
  const groups = new Map<string, GameFacts[]>();
  for (const game of games) {
    if (!game.opening || game.result === 'open') continue;
    const key = `${game.side} ${familyOf(game.opening)}`;
    groups.set(key, [...(groups.get(key) ?? []), game]);
  }
  return [...groups.values()]
    .map((group): Opening => {
      const count = (result: GameFacts['result']) => group.filter((game) => game.result === result).length;
      const chances = group.flatMap(({ afterTen }) => afterTen ?? []);
      return {
        name: familyOf(group[0]!.opening!),
        side: group[0]!.side,
        games: group.length,
        won: count('won'),
        drawn: count('drawn'),
        lost: count('lost'),
        afterTen: chances.length ? mean(chances) : null,
        early: group.filter((game) => game.result === 'lost' && game.afterTen === null).length,
      };
    })
    .sort((a, b) => b.games - a.games);
}

/** `facts` in any order, the latest first where the games do not say when they were played. Null when there is not enough to say anything. */
export function reportOf(facts: readonly GameFacts[]): Report | null {
  const games = [...facts].reverse().sort((a, b) => a.at.localeCompare(b.at)).slice(-LATEST);
  if (games.length < FEWEST) return null;
  const causes = causesOf(games);
  const count = (result: GameFacts['result']) => games.filter((game) => game.result === result).length;
  const rated = ratedOf(games);
  const now = rated.at(-1)?.rating ?? null;
  const accuracies = games.flatMap(({ accuracy }) => accuracy ?? []);
  const span = stretch(accuracies.length);
  const apart = span >= ENOUGH;
  const good = games.flatMap(({ thought }) => thought.good);
  const bad = games.flatMap(({ thought }) => thought.bad);
  // Somebody close to a level compares with the one after it.
  const next = LEVELS.find((level) => level > (now ?? 600) + 100) ?? LEVELS.at(-1)!;
  return {
    games,
    record: { won: count('won'), drawn: count('drawn'), lost: count('lost') },
    rating: now === null ? null : { now, change: now - rated[0]!.rating!, since: rated[0]!.playedOn, speed: rated[0]!.speed },
    accuracy: accuracies.length
      ? { now: mean(apart ? last(accuracies, span) : accuracies), before: apart ? mean(last(accuracies.slice(0, -span), span)) : null, games: apart ? span : accuracies.length }
      : null,
    causes,
    focus: causes.find(({ id }) => id !== 'other')?.id ?? null,
    theirs: causes.filter(({ id }) => isTheirs(id)).reduce((sum, { share }) => sum + share, 0),
    stages: stagesOf(games),
    thought: good.length >= 30 && bad.length >= 10 ? { good: median(good)!, bad: median(bad)! } : null,
    left: median(games.flatMap(({ left }) => left ?? [])),
    next: { rating: next, steps: stepsTo(next, games) },
    openings: openingsOf(games),
  };
}
