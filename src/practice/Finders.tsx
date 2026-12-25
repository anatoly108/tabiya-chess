import { useEffect, useState } from 'react';
import { askPeople } from '../engine/people.ts';
import { useHasMaia } from '../rivals/MaiaProgress.tsx';
import { myRating } from '../rivals/store.ts';

/** How many people find the first move of an answer. Says nothing until Maia is on this computer. */
export function Finders({ fen, uci, several }: { fen: string; uci: string; /** Whether more moves follow. */ several: boolean }) {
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
  const move = several ? 'the first move' : 'this move';
  return (
    // The line is there from the start, so nothing moves when the number comes in.
    <p className="hint finders">
      {n === null ? '\u00a0' : n < 1 ? `Hardly anybody at your level finds ${move}.` : `${n < 20 ? 'Only ' : ''}${n} of 100 players at your level ${n === 1 ? 'finds' : 'find'} ${move}.`}
    </p>
  );
}
