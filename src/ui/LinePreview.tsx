import { useEffect, useState, type ReactNode } from 'react';
import type { Color } from '../chess/core.ts';
import { fenAt, moveNumber, sideAt, type GameLine } from '../chess/game.ts';
import { Board } from './Board.tsx';
import { usePointed } from './MoveName.tsx';

/** Plays a line on the board, over and over, so its shape sinks in. A move being pointed at comes first. */
export function LinePreview({ line, orientation, label, children }: { line: GameLine; orientation: Color; label: string; /** Said when there is no line. */ children?: ReactNode }) {
  const [ply, setPly] = useState(0);
  const pointed = usePointed((s) => s.move);
  const last = line.plies.length;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => setPly(still ? last : 0), [line, still, last]);
  useEffect(() => {
    if (!last || still || pointed) return;
    const timer = setTimeout(() => setPly(ply >= last ? 0 : ply + 1), ply >= last ? 2600 : ply === 0 ? 500 : 750);
    return () => clearTimeout(timer);
  }, [ply, last, still, pointed]);

  const at = Math.min(ply, last);
  return (
    <div className="preview">
      <Board
        fen={pointed ? pointed.after : fenAt(line, at)}
        orientation={orientation}
        lastMove={pointed ? pointed.uci : (line.plies[at - 1]?.uci ?? null)}
        shapes={pointed ? [{ from: pointed.uci.slice(0, 2), to: pointed.uci.slice(2, 4), kind: pointed.kind }] : []}
        label={label}
      />
      <p className="preview-line" aria-live="off">
        {last
          ? line.plies.map((move, i) => (
              <span key={i} className={i < at ? 'done' : ''}>
                {sideAt(line, i) === 'white' && <i>{moveNumber(line, i)}.</i>}
                {move.san}
              </span>
            ))
          : children}
      </p>
    </div>
  );
}
