import { ArrowRight, CalendarCheck, LayoutGrid, Swords, Trophy, X } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { fenAfter, sanOf, type Color } from '../chess/core.ts';
import { fenAt, type GameLine } from '../chess/game.ts';
import { Link } from '../ui/bits.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { MoveButton, Say, usePointed } from '../ui/MoveName.tsx';
import { ADVICE } from '../you/advice.ts';
import type { Review } from './analyse.ts';
import { costliest, picturesOf } from './summary.ts';

/** More pictures than that are not looked at any more. */
const MOST = 6;

/** The end of going through a game: every moment once more as a picture, the one question that would have helped, and what to do now. */
export function Closing({ line, review, side, moments, rival, onOpen, onClose }: {
  line: GameLine;
  review: Review;
  side: Color | null;
  /** Where something better was there. */
  moments: number[];
  rival: string | null;
  onOpen: (ply: number) => void;
  /** Back to the moves of the game. */
  onClose: () => void;
}) {
  const shown = useMemo(() => picturesOf(review, moments, MOST), [review, moments]);
  const focus = useMemo(() => costliest(line, review, moments), [line, review, moments]);
  // On a phone the pictures come below the board.
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    card.current!.scrollIntoView({ block: 'nearest' });
  }, []);
  const finger = matchMedia('(hover: none)').matches;
  const one = shown.length === 1;
  return (
    <div className="card closing" ref={card}>
      <h3>
        {shown.length ? <><LayoutGrid aria-hidden /> The game in pictures</> : <><Trophy aria-hidden /> That was the game</>}
        <button className="icon-button" title="Back to the moves" aria-label="Back to the moves" onClick={onClose}><X /></button>
      </h3>
      {shown.length > 0 && (
        <>
          <p>
            {one ? 'One moment to take with you.' : 'The moments to take with you.'}{' '}
            {finger ? <>Tap {one ? 'it' : 'one'} to see the better move, and once more to try it yourself.</> : <>Point at {one ? 'it' : 'one'} to play the better move, or open it to try again.</>}
          </p>
          <div className="small-boards">
            {shown.map((ply) => <Moment key={ply} fen={fenAt(line, ply)} better={review.positions[ply]!.line[0]!} played={line.plies[ply]!.uci} orientation={side ?? 'white'} onOpen={() => onOpen(ply)} />)}
          </div>
        </>
      )}
      {side && focus && <p className="remember"><span>Next time, before you move: <b><Say said={ADVICE[focus].ask} /></b></span></p>}
      <div className="row">
        {rival && <Link to={`/rivals/${encodeURIComponent(rival)}`} className="button primary"><Swords aria-hidden /> Rematch</Link>}
        <Link to="/practice/today" className="button"><CalendarCheck aria-hidden /> Today’s ten</Link>
        <Link to="/games" className="button">Another game <ArrowRight aria-hidden /></Link>
      </div>
    </div>
  );
}

/** The better move is played on the small board and on the big one at the same time. */
function Moment({ fen, better, played, orientation, onOpen }: { fen: string; better: string; played: string; orientation: Color; onOpen: () => void }) {
  const after = useMemo(() => fenAfter(fen, [better]), [fen, better]);
  const on = usePointed((s) => s.move?.after === after);
  const name = sanOf(fen, better);
  return (
    <MoveButton move={{ fen, uci: better, kind: 'best' }} twice onClick={onOpen} aria-label={`${name} instead of ${sanOf(fen, played)}`}>
      <MiniBoard fen={fen} orientation={orientation} move={better} played={on} />
      <strong>{name}</strong>
      <small>not {sanOf(fen, played)}</small>
    </MoveButton>
  );
}
