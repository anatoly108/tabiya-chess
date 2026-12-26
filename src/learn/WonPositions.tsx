import { useEffect, useState } from 'react';
import type { Color, GameSummary } from '../../shared/types.ts';
import { fenAt, sideAt } from '../chess/game.ts';
import { importPgn } from '../chess/pgn.ts';
import { PHONE } from '../phone/here.ts';
import type { Review } from '../review/analyse.ts';
import { formatScore, mateFor, winChance, type Score } from '../review/score.ts';
import { api } from '../state/api.ts';
import { useLibrary } from '../state/library.ts';
import { Link, dayWithin } from '../ui/bits.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';

type Won = { id: string; ply: number; fen: string; side: Color; opponent: string; score: Score; drawn: boolean; playedOn: string | null };

/** Above this, Stockfish sees the game as won. */
const CLEAR = 92;
const known = new Map<string, Won | null>();

/** The last moment the user was winning clearly, in a game they did not win. */
async function wonIn(game: GameSummary): Promise<Won | null> {
  const key = `${game.id} ${game.strength} ${game.side}`;
  if (known.has(key)) return known.get(key)!;
  const { side } = game;
  const { pgn, review } = await api.game(game.id);
  const line = importPgn(pgn).games[0]?.line;
  const positions = (review as Review | null)?.positions;
  const ply = line && positions && side ? positions.findLastIndex(({ score }, i) => i > 10 && i < line.plies.length && sideAt(line, i) === side && winChance(score, side) >= CLEAR) : -1;
  const won = ply < 0 ? null : { id: game.id, ply, fen: fenAt(line!, ply), side: side!, opponent: side === 'white' ? game.black : game.white, score: positions![ply]!.score, drawn: game.result === '1/2-1/2', playedOn: game.playedOn };
  known.set(key, won);
  return won;
}

const howFar = ({ score, side }: Won) => {
  const mate = mateFor(score, side);
  return mate ? `You had checkmate in ${mate}` : `You were winning, ${formatScore(score).replace('-', '+')}`;
};

/** Positions from the user's own games that were as good as won, the `most` recent ones. They are there to be played out, on the Mac. */
export const WonPositions = ({ most = Infinity }: { most?: number }) => (PHONE ? null : <Won most={most} />);

function Won({ most }: { most: number }) {
  const games = useLibrary((s) => s.games);
  const [list, setList] = useState<Won[]>([]);
  useEffect(() => {
    let live = true;
    const lost = games.filter(({ side, result, reviewed }) => side && reviewed && result !== '*' && result !== (side === 'white' ? '1-0' : '0-1'));
    void (async () => {
      const found: Won[] = [];
      for (const game of lost) {
        const won = await wonIn(game).catch(() => null);
        if (!live) return;
        if (won) found.push(won);
      }
      setList(found);
    })();
    return () => {
      live = false;
    };
  }, [games]);
  if (!list.length) return null;
  return (
    <section>
      <header>
        <h2>You were winning here</h2>
        <small>From your own games that slipped away. Play them out, this time to the end.</small>
        {list.length > most && <Link to="/learn/endgames" className="text-link">All {list.length}</Link>}
      </header>
      <ul className="done-list">
        {list.slice(0, most).map((won) => (
          <li key={won.id}>
            <Link to={`/review/${won.id}?ply=${won.ply}&play`} className="done-tile">
              <MiniBoard fen={won.fen} orientation={won.side} />
              <span>
                <strong>{won.opponent}</strong>
                <small>{howFar(won)}</small>
                <small>{won.drawn ? 'It ended in a draw' : 'You lost it'}{won.playedOn ? `, ${dayWithin(won.playedOn)}` : ''}</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
