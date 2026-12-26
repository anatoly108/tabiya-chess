import { useEffect, useState } from 'react';
import { askPeople } from '../engine/people.ts';
import { useHasMaia } from '../rivals/MaiaProgress.tsx';
import { myLevel, myRating } from '../rivals/store.ts';
import { MoveName } from '../ui/MoveName.tsx';

/** How many people find a move. Says nothing until Maia is on this computer. */
export function Finders({ fen, uci }: { fen: string; uci: string }) {
  const here = useHasMaia();
  const [found, setFound] = useState<{ key: string; share: number } | null>(null);
  const key = `${fen} ${uci}`;
  useEffect(() => {
    if (!here) return;
    let live = true;
    askPeople(fen, [myRating()])
      .then(([view]) => live && setFound({ key, share: view!.moves.find((m) => m.uci === uci)?.share ?? 0 }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [here, fen, uci, key]);
  if (!here) return null;
  const n = found?.key === key ? Math.round(found.share * 100) : null;
  const move = <MoveName move={{ fen, uci, kind: 'best' }} />;
  return (
    // The line is there from the start, so nothing moves when the number comes in.
    <p className="hint finders">
      {n === null ? '\u00a0' : <>{n < 1 ? `Hardly anybody ${myLevel()} finds` : `${n < 20 ? 'Only ' : ''}${n} of 100 players ${myLevel()} ${n === 1 ? 'finds' : 'find'}`} {move}.</>}
    </p>
  );
}
