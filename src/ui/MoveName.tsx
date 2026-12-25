// Names of moves that show themselves: point at one, and the board plays it with an arrow.
import { useCallback, useEffect, useRef, type ComponentProps, type FocusEvent, type PointerEvent, type ReactNode } from 'react';
import { create } from 'zustand';
import { fenAfter, sanOf } from '../chess/core.ts';
import type { ArrowKind } from './Board.tsx';

/** A move and the position it is played in. */
export type MoveRef = { fen: string; uci: string; kind?: ArrowKind | undefined };
/** Text with moves in it. */
export type Said = (string | MoveRef)[];

type Pointed = { uci: string; after: string; kind: ArrowKind };

/** The move being pointed at, for the board on the page to show. */
export const usePointed = create<{ move: Pointed | null }>(() => ({ move: null }));
export const stopPointing = () => usePointed.setState({ move: null });

/** Long enough that a pointer on its way to something else does not stir the board. */
const PAUSE = 80;

/** Makes an element show a move while the mouse or the keyboard focus is on it. */
export function usePointing({ fen, uci, kind = 'idea' }: MoveRef) {
  const mine = useRef<Pointed | null>(null);
  const timer = useRef<number>(undefined);
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    if (mine.current && usePointed.getState().move === mine.current) stopPointing();
    mine.current = null;
  }, []);
  const show = () => {
    clearTimeout(timer.current);
    mine.current = { uci, after: fenAfter(fen, [uci]), kind };
    usePointed.setState({ move: mine.current });
  };
  // What disappears under the pointer never sees it leave.
  useEffect(() => hide, [hide, fen, uci]);

  return {
    show,
    hide,
    shown: () => mine.current !== null && usePointed.getState().move === mine.current,
    handlers: {
      onPointerEnter: (event: PointerEvent) => {
        if (event.pointerType !== 'touch') timer.current = window.setTimeout(show, PAUSE);
      },
      onPointerLeave: (event: PointerEvent) => {
        if (event.pointerType !== 'touch') hide();
      },
      onFocus: (event: FocusEvent) => {
        if (event.currentTarget.matches(':focus-visible')) show();
      },
      onBlur: hide,
    },
  };
}

/** `onPlay` is what a click does; without it a tap shows the move, and the next tap ends that. */
export function MoveName({ move, onPlay, children }: { move: MoveRef; onPlay?: (() => void) | undefined; children?: ReactNode }) {
  const { show, hide, shown, handlers } = usePointing(move);
  return (
    <button
      className="move-link"
      {...handlers}
      onClick={(event) => {
        if (onPlay) return onPlay();
        if ((event.nativeEvent as globalThis.PointerEvent).pointerType !== 'touch') return show();
        if (shown()) return hide();
        show();
        const name = event.currentTarget;
        document.querySelector('.board')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        const away = ({ target }: Event) => {
          if (!name.contains(target as Node) && !(target as Element).closest('.board, button, a')) return;
          document.removeEventListener('pointerdown', away, true);
          if (!name.contains(target as Node)) hide();
        };
        document.addEventListener('pointerdown', away, true);
      }}
    >
      {children ?? sanOf(move.fen, move.uci)}
    </button>
  );
}

/** A button about a move, such as a row in a list. */
export function MoveButton({ move, still = false, ...button }: { move: MoveRef; still?: boolean } & ComponentProps<'button'>) {
  const { handlers } = usePointing(move);
  return <button {...(still ? {} : handlers)} {...button} />;
}

export const Say = ({ said }: { said: Said }) =>
  said.map((part, i) => (typeof part === 'string' ? part : <MoveName key={i} move={part} />));
