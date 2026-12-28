// Practice with the user's own mistakes of one kind: to do better this time, or to punish them from
// the other side of the board.
import type { DoneExercise, Mistake } from '../../shared/types.ts';
import { fenAfter, positionFromFen } from '../chess/core.ts';
import { dealOwn, inReach, keyOf, solves, type Card } from '../practice/cards.ts';
import type { Settings } from '../state/settings.ts';
import { CAUSES, isTheirs, type CauseId } from '../review/slips.ts';
import { ADVICE } from './advice.ts';
import { distinct, type Report, type Seen } from './report.ts';

const SESSION = 10;

/** `fix`: find the better move. `answer`: find what the opponent could have done. */
export type HabitDeck = { way: 'fix' | 'answer'; cause: CauseId };
export const deckId = ({ way, cause }: HabitDeck) => `${way}-${cause}`;
export function habitDeck(id: string): HabitDeck | null {
  const [way, cause] = id.split('-');
  return (way === 'fix' || way === 'answer') && CAUSES.includes(cause as CauseId) ? { way, cause: cause as CauseId } : null;
}
export const deckName = ({ way, cause }: HabitDeck) => (way === 'fix' ? ADVICE[cause].name : 'Their best answer');

const slipsOf = (report: Report, cause: CauseId) => report.causes.find(({ id }) => id === cause)?.slips ?? [];

/** The user's stored exercises that came from one kind of mistake. */
export function toFix(report: Report, cause: CauseId, mistakes: readonly Mistake[], longest: number): Mistake[] {
  const here = new Set(slipsOf(report, cause).map(({ game, ply }) => `${game.id} ${ply}`));
  return mistakes.filter((m) => here.has(`${m.gameId} ${m.ply}`) && inReach(m, longest));
}

/** The same moments seen by the opponent, who has something to find. */
export function toAnswer(report: Report, cause: CauseId, longest: number): Seen[] {
  if (!isTheirs(cause)) return [];
  return distinct(slipsOf(report, cause)).filter(({ reply, mateIn, fen, uci }) => reply.length > 0 && (mateIn ?? 1) <= longest && !positionFromFen(fenAfter(fen, [uci])).isEnd());
}

function answerCard({ cause, fen, uci, reply, better, mateIn, ply, game }: Seen): Card {
  const names = game.side === 'white' ? { white: 'You', black: game.opponent } : { white: game.opponent, black: 'You' };
  return {
    from: 'event',
    moment: {
      fen: fenAfter(fen, [uci]),
      lead: { fen, uci },
      line: reply,
      ...names,
      event: game.playedOn ?? '',
      to: `/review/${game.id}?ply=${ply + 1}`,
      own: { better, ask: ADVICE[cause].ask },
      mateIn,
    },
  };
}

export function dealHabit({ way, cause }: HabitDeck, report: Report | null, mistakes: readonly Mistake[], done: readonly DoneExercise[], { mateLimit, hardcore }: Pick<Settings, 'mateLimit' | 'hardcore'>): Card[] {
  if (!report) return [];
  if (way === 'fix') return dealOwn(toFix(report, cause, mistakes, mateLimit));
  // The ones not found yet, then whatever was looked at the longest time ago.
  const when = new Map(done.map(({ key, at, outcome }) => [key, solves(outcome, hardcore) ? at : 1]));
  return toAnswer(report, cause, mateLimit)
    .map(answerCard)
    .map((card) => ({ card, at: when.get(keyOf(card)) ?? 0 }))
    .sort((a, b) => a.at - b.at)
    .slice(0, SESSION)
    .map(({ card }) => card);
}
