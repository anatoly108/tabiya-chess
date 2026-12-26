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

/** The same in words, also when nobody knows which of the players is the user. */
export const resultOf = (game: Pick<GameSummary, 'result' | 'side'>): string =>
  OUTCOME[outcome(game)] || ({ '1-0': 'White won', '0-1': 'Black won' }[game.result] ?? 'Not finished');
