import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentProps, type FocusEvent, type PointerEvent, type ReactNode } from 'react';
import type { Color } from '../chess/core.ts';
import { extend, fenAt, moveLabel, moveNumber, newLine, sideAt, type GameLine } from '../chess/game.ts';
import { Board } from './Board.tsx';
import { usePointed } from './MoveName.tsx';

/** Time before the first move, and between two of them. */
const FIRST = 500;
const NEXT = 750;

export type Player = {
  /** How many moves have been made. */
  ply: number;
  playing: boolean;
  /** Goes to a position and stays there. */
  go: (ply: number) => void;
  /** Stops it, lets it go on, or plays it once more from the start. */
  toggle: () => void;
  /** From the start, wherever it is. */
  again: () => void;
};

/**
 * Plays a line once, after `from` of its moves, and then stands at its end. A new line begins by itself.
 * So does the same one when `turn` changes, unless it is still being played.
 */
export function usePlayer(line: GameLine, { turn = 0, from = 0 }: { turn?: number; from?: number } = {}): Player {
  const last = line.plies.length;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const begin = () => {
    const ply = still ? last : Math.min(from, last);
    return { line, turn, ply, playing: ply < last };
  };
  const [state, setState] = useState(begin);
  const { ply, playing } = state.line === line && (state.turn === turn || state.playing) ? state : begin();
  const pointed = usePointed((s) => s.move !== null);
  const put = (to: number, going: boolean) => {
    const next = Math.max(0, Math.min(last, to));
    setState({ line, turn, ply: next, playing: going && next < last });
  };
  useEffect(() => {
    if (!playing || pointed) return;
    const timer = setTimeout(() => put(ply + 1, true), ply ? NEXT : FIRST);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `put` is new with every drawing and always does the same
  }, [line, turn, ply, playing, pointed]);
  return { ply, playing, go: (to) => put(to, false), toggle: () => put(ply < last ? ply : 0, !playing), again: () => put(0, true) };
}

/** A line on the board, with its moves to click on and a button to see it again. A move being pointed at comes first. */
export function LineBoard({
  line,
  player: { ply, playing, go, toggle },
  orientation,
  label,
  title,
  steps = false,
  children,
}: {
  line: GameLine;
  player: Player;
  orientation: Color;
  label: string;
  /** What the line is called. */
  title?: ReactNode;
  /** With buttons for the move before and after. */
  steps?: boolean;
  /** Said when there is no line. */
  children?: ReactNode;
}) {
  const pointed = usePointed((s) => s.move);
  /** How many moves of the line lead to what is on the board. */
  const now = pointed ? line.plies.findIndex(({ fen }) => fen === pointed.after) + 1 : ply;
  /** A move from somewhere else. It takes the place of the line for as long as it is pointed at. */
  const apart = pointed && !now ? extend(newLine(pointed.before), [pointed.uci]) : null;
  const moves = useRef<HTMLParagraphElement>(null);
  const last = line.plies.length;
  // There is not always room for all of the moves. The one on the board stays in sight, and no line of them is cut in two.
  useEffect(() => {
    const row = moves.current!;
    const [box, at] = [row, row.querySelector('[aria-current]')].map((part) => part?.getBoundingClientRect());
    row.scrollTo({
      left: box && at ? row.scrollLeft + at.left + at.width / 2 - box.left - box.width / 2 : 0,
      top: box && at ? row.scrollTop + at.top - box.top : 0,
      behavior: 'smooth',
    });
  }, [line, now]);
  return (
    <div className="preview">
      <Board
        fen={pointed ? pointed.after : fenAt(line, ply)}
        orientation={orientation}
        lastMove={pointed ? pointed.uci : (line.plies[ply - 1]?.uci ?? null)}
        shapes={pointed ? [{ from: pointed.uci.slice(0, 2), to: pointed.uci.slice(2, 4), kind: pointed.kind }] : []}
        label={label}
      />
      {title !== undefined && <p className="preview-title">{title}</p>}
      <p className="preview-line" ref={moves}>
        {apart ? <span className="done">{moveLabel(apart, 0)}{apart.plies[0]!.san}</span>
          : last ? line.plies.map(({ san }, i) => (
              <button key={i} className={i < now ? 'done' : ''} aria-current={i === now - 1 ? 'step' : undefined} onClick={() => go(i + 1)}>
                {sideAt(line, i) === 'white' && <i>{moveNumber(line, i)}.</i>}
                {san}
              </button>
            ))
          : children}
      </p>
      {last > 0 && (
        <div className="preview-buttons">
          <button className="button replay" onClick={toggle}>
            {playing ? <Pause aria-hidden /> : ply < last ? <Play aria-hidden /> : <RotateCcw aria-hidden />}
            <span>{playing ? 'Pause' : ply < last ? 'Play' : 'Replay'}</span>
          </button>
          {steps && (
            <>
              <button className="button" aria-label="Previous move" disabled={!ply} onClick={() => go(ply - 1)}><ChevronLeft aria-hidden /></button>
              <button className="button" aria-label="Next move" disabled={ply === last} onClick={() => go(ply + 1)}><ChevronRight aria-hidden /></button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Plays a line on the board and stays at its end. With another `turn` it is shown once more. */
export const LinePreview = ({ turn, ...props }: Omit<ComponentProps<typeof LineBoard>, 'player'> & { turn?: number }) => (
  <LineBoard {...props} player={usePlayer(props.line, { turn })} />
);

/** Long enough that a mouse on its way across a list does not show everything it passes. */
const REST = 90;

/** For things that show themselves when the mouse comes to rest on them, or the keyboard gets to them. */
export function useResting(onRest: () => void) {
  const timer = useRef<number>(undefined);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  return {
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType !== 'touch') timer.current = window.setTimeout(onRest, REST);
    },
    onPointerLeave: stop,
    onPointerDown: stop,
    onFocus: (event: FocusEvent) => {
      if (event.currentTarget.matches(':focus-visible')) onRest();
    },
  };
}
