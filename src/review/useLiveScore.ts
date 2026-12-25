import { useEffect, useMemo, useState } from 'react';
import { turnOf } from '../chess/core.ts';
import { liveEngine } from '../engine/browser.ts';
import { finished } from './analyse.ts';
import { toWhite, type Score } from './score.ts';

export type LiveScore = { score: Score; line: string[] };

/** Stockfish's opinion of the position on the board, better and better while it stays there. */
export function useLiveScore(fen: string | null): LiveScore | null {
  const [result, setResult] = useState<(LiveScore & { fen: string }) | null>(null);
  const over = useMemo(() => (fen ? finished(fen) : null), [fen]);
  useEffect(() => {
    if (!fen || over) return;
    const abort = new AbortController();
    const turn = turnOf(fen);
    liveEngine
      .search({
        fen,
        limit: { nodes: 1_500_000 },
        signal: abort.signal,
        onUpdate: ([first]) => first && !abort.signal.aborted && setResult({ fen, score: toWhite(first.score, turn), line: first.pv }),
      })
      .then(({ lines: [first] }) => {
        if (!abort.signal.aborted && first) setResult({ fen, score: toWhite(first.score, turn), line: first.pv });
      })
      .catch(() => undefined);
    return () => abort.abort();
  }, [fen, over]);
  if (over) return { score: over, line: [] };
  return result?.fen === fen ? result : null;
}
