import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Key, Piece } from '@lichess-org/chessground/types';
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import type { Color } from '../chess/core.ts';

/** What a click on a square does: put a piece there, take away what is there, or neither. */
export type Tool = Piece | 'bin' | null;
export type EditHandle = { /** Lets a new piece be dragged onto the board. */ drag: (piece: Piece, event: MouseEvent | TouchEvent) => void };

/** A board on which any piece can stand anywhere. Pieces are moved by hand, and dragged off to take them away. */
export function EditBoard({ placement, orientation, tool, onChange, ref }: { placement: string; orientation: Color; tool: Tool; onChange: (placement: string) => void; ref?: Ref<EditHandle> }) {
  const element = useRef<HTMLDivElement>(null);
  const ground = useRef<Api>(undefined);
  const changed = useRef(onChange);
  useEffect(() => void (changed.current = onChange));

  useEffect(() => {
    const tell = () => changed.current(ground.current!.getFen());
    const api = Chessground(element.current!, {
      fen: placement,
      orientation,
      animation: { enabled: false },
      movable: { free: true, color: 'both', showDests: false, events: { after: tell, afterNewPiece: tell } },
      premovable: { enabled: false },
      draggable: { showGhost: true, deleteOnDropOff: true },
      drawable: { enabled: false },
      highlight: { lastMove: false, check: false },
      events: { change: tell },
    });
    ground.current = api;
    const observer = new ResizeObserver(() => api.redrawAll());
    observer.observe(element.current!);
    return () => {
      observer.disconnect();
      api.destroy();
    };
    // The board keeps its own pieces from here on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const api = ground.current!;
    if (api.getFen() !== placement) api.set({ fen: placement });
    // Without this a piece could be moved only in turns.
    api.set({ orientation, turnColor: 'white', movable: { color: 'both' } });
  }, [placement, orientation]);

  useImperativeHandle(ref, () => ({ drag: (piece, event) => ground.current!.dragNewPiece(piece, event, true) }), []);

  return (
    <div className={`board editing${tool ? ' placing' : ''}`} role="group" aria-label="Board to set up">
      <div
        ref={element}
        className="cg-wrap"
        // Before the board itself sees it, which would start to move the piece that stands there.
        onPointerDownCapture={(event) => {
          if (!tool || event.button !== 0) return;
          const api = ground.current!;
          const key = api.getKeyAtDomPos([event.clientX, event.clientY]) as Key | undefined;
          if (!key) return;
          const there = api.state.pieces.get(key);
          const same = tool !== 'bin' && there?.role === tool.role && there.color === tool.color;
          api.setPieces(new Map([[key, tool === 'bin' || same ? undefined : tool]]));
          changed.current(api.getFen());
        }}
        onMouseDownCapture={(event) => tool && event.stopPropagation()}
        onTouchStartCapture={(event) => tool && event.stopPropagation()}
      />
    </div>
  );
}
