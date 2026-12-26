import { ArrowRight, CalendarCheck, Swords, Trophy } from 'lucide-react';
import { useMemo } from 'react';
import { fenAfter, sanOf, type Color } from '../chess/core.ts';
import { fenAt, type GameLine } from '../chess/game.ts';
import { Link } from '../ui/bits.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { MoveButton, Say, usePointed } from '../ui/MoveName.tsx';
import { ADVICE } from '../you/advice.ts';
import type { Review } from './analyse.ts';
import { slipAt, type CauseId } from './slips.ts';

/** More pictures than that are not looked at any more. */
const MOST = 6;

/** The end of going through a game: every moment once more as a picture, the one question that would have helped, and what to do now. */
export function Closing({ line, review, side, moments, rival, onOpen }: {
  line: GameLine;
  review: Review;
  side: Color | null;
  /** Where something better was there. */
  moments: number[];
  rival: string | null;
  onOpen: (ply: number) => void;
}) {
  const shown = useMemo(() => {
    const better = (ply: number) => review.positions[ply]!.line[0];
    // A chance that was there for some moves is one picture.
    const first = moments.filter((ply, i) => better(ply) && moments.findIndex((other) => better(other) === better(ply)) === i);
    return first.sort((a, b) => cost(review, b) - cost(review, a)).slice(0, MOST).sort((a, b) => a - b);
  }, [moments, review]);
  const focus = useMemo(() => {
    const causes = new Map<CauseId, number>();
    for (const slip of moments.flatMap((ply) => slipAt(line, review, ply) ?? [])) causes.set(slip.cause, (causes.get(slip.cause) ?? 0) + slip.cost);
    return [...causes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }, [moments, line, review]);
  return (
    <div className="card closing">
      <h3><Trophy aria-hidden /> That was the game</h3>
      {shown.length > 0 && (
        <>
          <p>{shown.length === 1 ? 'One picture to take with you. Point at it' : 'The pictures to take with you. Point at one'} to play the better move, or open it to try again.</p>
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

const cost = (review: Review, ply: number) => review.moves[ply]!.before - review.moves[ply]!.after;

/** The better move is played on the small board and on the big one at the same time. */
function Moment({ fen, better, played, orientation, onOpen }: { fen: string; better: string; played: string; orientation: Color; onOpen: () => void }) {
  const after = useMemo(() => fenAfter(fen, [better]), [fen, better]);
  const on = usePointed((s) => s.move?.after === after);
  const name = sanOf(fen, better);
  return (
    <MoveButton move={{ fen, uci: better, kind: 'best' }} onClick={onOpen} aria-label={`${name} instead of ${sanOf(fen, played)}`}>
      <MiniBoard fen={fen} orientation={orientation} move={better} played={on} />
      <strong>{name}</strong>
      <small>not {sanOf(fen, played)}</small>
    </MoveButton>
  );
}
