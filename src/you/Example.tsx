import { useState } from 'react';
import { fenAfter, sanOf } from '../chess/core.ts';
import { isTheirs } from '../review/slips.ts';
import { Link } from '../ui/bits.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import type { Seen } from './report.ts';

/** One moment from a game. Pointing at it plays what the opponent could do, or what would have been better. */
export function Example({ slip, on = false }: { slip: Seen; /** Something else is pointing at it. */ on?: boolean }) {
  const { cause, fen, uci, reply, better, mateIn, ply, game } = slip;
  const [played, setPlayed] = useState(false);
  const theirs = isTheirs(cause);
  const shown = theirs ? fenAfter(fen, [uci]) : fen;
  const move = theirs ? reply[0]! : better!;
  const name = sanOf(shown, move);
  return (
    <Link to={`/review/${game.id}?ply=${ply + 1}`} className={`tile${on ? ' on' : ''}`} onPointing={setPlayed}>
      <MiniBoard fen={shown} orientation={game.side} move={move} played={played || on} />
      <span>
        <strong>You played {sanOf(fen, uci)}</strong>
        <small className="tile-about">{theirs ? 'They could play' : mateIn ? 'There was' : 'Better was'} <b>{name}</b>{mateIn ? (mateIn === 1 ? ', checkmate' : `, checkmate in ${mateIn}`) : ''}</small>
        <small>{game.opponent}, move {fen.split(' ')[5]}</small>
      </span>
    </Link>
  );
}
