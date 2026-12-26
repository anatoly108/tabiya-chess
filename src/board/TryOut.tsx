import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { opposite, type Color } from '../chess/core.ts';
import { FreeStage } from './FreeStage.tsx';
import type { FreeBoard } from './lines.ts';

/** A free board on top of an exercise, which is still there when the user comes back. */
export function TryOut({ from, side, about, onBack }: { from: FreeBoard; side: Color; /** What it belongs to. */ about: string; /** Told what is on the board now. */ onBack: (board: FreeBoard) => void }) {
  const [board, setBoard] = useState(from);
  const [flipped, setFlipped] = useState(false);
  const leave = () => onBack(board);
  // On a phone the way in is below the board.
  useEffect(() => {
    scrollTo(0, 0);
  }, []);
  return (
    <FreeStage
      board={board}
      onBoard={setBoard}
      orientation={flipped ? opposite(side) : side}
      onTurn={() => setFlipped(!flipped)}
      onLeave={leave}
      title="Try other moves"
      about={about}
      before={<button className="icon-button" onClick={leave} aria-label="Back to the exercise" title="Back to the exercise"><ArrowLeft /></button>}
      begin={
        <>
          <p>This is where it starts. Play what you like, for both sides. The moves you have already are in the list, and they stay there.</p>
          <div className="row"><button className="button" onClick={leave}><ArrowLeft aria-hidden /> Back to the exercise</button></div>
        </>
      }
      note="The student has just finished an exercise from this position and is trying out other moves, for both sides. Nobody played them in a game."
      tools={({ turn }) => <><button onClick={leave}><ArrowLeft aria-hidden />Back to the exercise</button>{turn}</>}
    />
  );
}
