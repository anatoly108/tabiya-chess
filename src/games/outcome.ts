import type { GameSummary } from '../../shared/types.ts';

export type GameOutcome = 'won' | 'lost' | 'drawn' | 'open';

/** How a game went for the user, as far as it is known. */
export const outcome = (game: Pick<GameSummary, 'result' | 'side'>): GameOutcome =>
  game.result === '1/2-1/2'
    ? 'drawn'
    : !game.side || game.result === '*'
      ? 'open'
      : (game.result === '1-0') === (game.side === 'white')
        ? 'won'
        : 'lost';

export const OUTCOME: Record<GameOutcome, string> = { won: 'Won', lost: 'Lost', drawn: 'Draw', open: '' };
