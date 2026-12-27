import type { Color } from '../../shared/types.ts';
import type { Book } from '../chess/book.ts';
import { navigate } from '../state/router.ts';
import { useSettings } from '../state/settings.ts';
import { leaveGame } from './controller.ts';
import { deal } from './SetupView.tsx';
import { usePlay } from './store.ts';

/** Starts a game against the bot with one of these openings, explained move by move. */
export async function practise(openings: string[], side: Color, book: Book | null) {
  if (!(await leaveGame())) return;
  const setup = { ...useSettings.getState().settings.setup, color: side, openings, guide: 'show' as const };
  usePlay.getState().start(setup, deal(setup, book).target);
  navigate('/');
}
