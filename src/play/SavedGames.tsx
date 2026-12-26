import { GitFork, Trash2 } from 'lucide-react';
import type { SavedGame } from '../../shared/types.ts';
import { levelFor, FULL_STRENGTH } from '../bot/bot.ts';
import { turnOf } from '../chess/core.ts';
import { navigate } from '../state/router.ts';
import { ask, dayName, toast } from '../ui/bits.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { continueGame } from './controller.ts';
import { idOf, useSaved } from './saved.ts';
import { usePlay } from './store.ts';

const when = (time: number) => {
  const day = dayName(time);
  return day === 'Today' ? new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : day;
};
const parallelGames = (n: number) => (n === 1 ? '1 parallel game' : `${n} parallel games`);

/** Without the note on how they play. */
const shortName = (opponent: string) => opponent.replace(/ \(.*$/, '');

function stateOf({ end, user, fen, plies, opponent }: SavedGame['about']): string {
  const at = `move ${Math.floor(plies / 2) + 1}`;
  if (!end) return `${turnOf(fen) === user ? 'Your turn' : `${shortName(opponent ?? 'Stockfish')} to move`}, ${at}`;
  return `${end.winner === null ? 'Draw' : end.winner === user ? 'You won' : 'You lost'}, ${at}`;
}

/** The games played here, the latest first. A click goes on with one. */
export function SavedGames({ unfinished = false, limit, onOpen }: { /** Only those that are still going on. */ unfinished?: boolean; limit?: number | undefined; onOpen?: () => void }) {
  const { games, remove } = useSaved();
  const current = usePlay((s) => (s.session ? idOf(s.session) : null));
  const open = async (id: string) => {
    if (id !== current && !(await continueGame(id))) return;
    navigate('/');
    onOpen?.();
  };
  const drop = async ({ id, about }: SavedGame) => {
    const sure = await ask({
      title: 'Delete this game?',
      text: `${about.parallels ? `Its ${parallelGames(about.parallels)} ${about.parallels === 1 ? 'goes' : 'go'} with it. ` : ''}There is no way back.`,
      yes: 'Delete',
      no: 'Keep it',
    });
    if (sure) await remove(id).catch((error: Error) => toast(error.message, true));
  };
  if (!games.length) return <p className="hint">Games you play here are kept, so you can go on with them whenever you like.</p>;
  return (
    <ul className="saved-games">
      {games.filter(({ about }) => !unfinished || !about.end).slice(0, limit).map((game) => {
        const { id, savedAt, about } = game;
        const name = about.opening ?? (about.plies ? 'Game from a set position' : 'At the very first move');
        return (
          <li key={id} className={id === current ? 'on' : ''}>
            <button className="saved-game" onClick={() => void open(id)}>
              <MiniBoard fen={about.fen} orientation={about.user} />
              <span>
                <strong>{name}</strong>
                <small>{stateOf(about)}</small>
                <small>
                  {id === current ? 'On the board now' : `Last played ${when(savedAt).replace('Yesterday', 'yesterday')}`}, {about.opponent ?? (about.elo >= FULL_STRENGTH ? 'full strength' : `${levelFor(about.elo).name}, ${about.elo}`)}
                </small>
                {about.parallels > 0 && <small className="with-parallels"><GitFork aria-hidden /> {parallelGames(about.parallels)}</small>}
              </span>
            </button>
            <button className="icon-button" aria-label={`Delete ${name}`} title="Delete this game" onClick={() => void drop(game)}><Trash2 /></button>
          </li>
        );
      })}
    </ul>
  );
}
