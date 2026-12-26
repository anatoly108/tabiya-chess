import { useEffect, useMemo, useState } from 'react';
import { turnOf } from '../chess/core.ts';
import { THREADS, liveEngine } from '../engine/browser.ts';
import { finished } from './analyse.ts';
import { toWhite, type Score } from './score.ts';

export type LiveScore = { score: Score; line: string[]; depth: number; /** Whether Stockfish is through with it. */ done: boolean };

const [LONG, SHORT] = [1_500_000, 350_000];

/** Stockfish's opinion of the position on the board, better and better while it stays there. `brief` leaves time for others. */
export function useLiveScore(fen: string | null, brief = false): LiveScore | null {
  const [result, setResult] = useState<(LiveScore & { fen: string }) | null>(null);
  const over = useMemo(() => (fen ? finished(fen) : null), [fen]);
  useEffect(() => {
    if (!fen || over) return;
    const abort = new AbortController();
    const turn = turnOf(fen);
    liveEngine
      .search({
        fen,
        limit: { nodes: (brief ? SHORT : LONG) * THREADS },
        signal: abort.signal,
        onUpdate: ([first]) => first && !abort.signal.aborted && setResult({ fen, score: toWhite(first.score, turn), line: first.pv, depth: first.depth, done: false }),
      })
      .then(({ lines: [first] }) => {
        if (!abort.signal.aborted && first) setResult({ fen, score: toWhite(first.score, turn), line: first.pv, depth: first.depth, done: true });
      })
      .catch(() => undefined);
    return () => abort.abort();
  }, [fen, over, brief]);
  if (over) return { score: over, line: [], depth: 0, done: true };
  return result?.fen === fen ? result : null;
}
