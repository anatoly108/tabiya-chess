import { useEffect, useRef, useState } from 'react';
import { fenAfter, sanOf, type Color } from '../chess/core.ts';
import { isTheirs } from '../review/slips.ts';
import { Link } from '../ui/bits.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { TOUCH } from '../ui/touch.ts';
import type { Seen } from './report.ts';

type Props = {
  slip: Seen;
  /** Something else is pointing at it. */
  on?: boolean;
  /** A move that is being pointed at in a text about this moment. */
  named?: { before: string; uci: string } | null;
};

/** One moment from a game. Pointing at it plays what the opponent could do, or what would have been better. */
export function Example({ slip, on = false, named = null }: Props) {
  const { cause, fen, uci, reply, better, mateIn, ply, game } = slip;
  const [played, setPlayed] = useState(false);
  const theirs = isTheirs(cause);
  const shown = theirs ? fenAfter(fen, [uci]) : fen;
  const move = theirs ? reply[0]! : better!;
  const name = sanOf(shown, move);
  return (
    <Link to={`/review/${game.id}?ply=${ply + 1}`} className={`tile${on || named ? ' on' : ''}`} onPointing={setPlayed}>
      {named
        ? <Named key={`${named.before} ${named.uci}`} fen={named.before} move={named.uci} orientation={game.side} />
        : <MiniBoard fen={shown} orientation={game.side} move={move} played={played || on} />}
      <span>
        <strong>You played {sanOf(fen, uci)}</strong>
        <small className="tile-about">{theirs ? 'They could play' : mateIn ? 'There was' : 'Better was'} <b>{name}</b>{mateIn ? (mateIn === 1 ? ', checkmate' : `, checkmate in ${mateIn}`) : ''}</small>
        <small>{game.opponent}, move {fen.split(' ')[5]}</small>
      </span>
    </Link>
  );
}

/** Plays a move as soon as it is there. After a tap on its name in an answer the board may be out of sight. */
function Named({ fen, move, orientation }: { fen: string; move: string; orientation: Color }) {
  const [played, setPlayed] = useState(false);
  const board = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const here = board.current!;
    if (TOUCH && here.closest('.plan')?.contains(document.activeElement)) here.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const timer = setTimeout(() => setPlayed(true), 60);
    return () => clearTimeout(timer);
  }, []);
  return <div ref={board}><MiniBoard fen={fen} orientation={orientation} move={move} played={played} /></div>;
}
