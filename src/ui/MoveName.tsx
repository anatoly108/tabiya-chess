// Names that show themselves on the board: point at a move and the board plays it, point at a
// square or a piece and it lights up.
import { useCallback, useEffect, useRef, type ComponentProps, type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { create } from 'zustand';
import { fenAfter, sanOf } from '../chess/core.ts';
import type { ArrowKind, Shape } from './Board.tsx';

/** A move and the position it is played in. */
export type MoveRef = { fen: string; uci: string; kind?: ArrowKind | undefined };
/** Squares, or the pieces on them, and arrows that belong to them. */
export type SpotRef = { text: string; squares: string[]; shapes?: Shape[] };
/** Text with moves, squares and pieces in it. */
export type Said = (string | MoveRef | SpotRef)[];

type Pointed = { uci: string; after: string; kind: ArrowKind };

/** The move or the squares being pointed at, for the board on the page to show. */
export const usePointed = create<{ move: Pointed | null; spot: SpotRef | null }>(() => ({ move: null, spot: null }));
export const stopPointing = () => usePointed.setState({ move: null, spot: null });

/** Long enough that a pointer on its way to something else does not stir the board. */
const PAUSE = 80;

/** Where the mouse is. A list that scrolls under a mouse lying still brings new names under it, but nobody pointed at them. */
let mouse = '';
const placeOf = ({ clientX, clientY }: { clientX: number; clientY: number }) => `${clientX} ${clientY}`;
globalThis.addEventListener?.('pointermove', (event) => (mouse = placeOf(event)), true);

type Shown = { move: Pointed } | { spot: SpotRef };

/** Makes an element show something on the board while the mouse or the keyboard focus is on it. */
function useShowing(what: () => Shown, key: string) {
  const mine = useRef<Shown | null>(null);
  const timer = useRef<number>(undefined);
  /** Where the mouse was lying when this came under it. */
  const slidUnder = useRef<string | null>(null);
  const isShown = () => {
    const { move, spot } = usePointed.getState();
    return mine.current !== null && ('move' in mine.current ? mine.current.move === move : mine.current.spot === spot);
  };
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    if (isShown()) stopPointing();
    mine.current = null;
  }, []);
  const show = () => {
    clearTimeout(timer.current);
    mine.current = what();
    usePointed.setState({ move: null, spot: null, ...mine.current });
  };
  // What disappears under the pointer never sees it leave.
  useEffect(() => hide, [hide, key]);

  return {
    show,
    hide,
    shown: isShown,
    handlers: {
      onPointerEnter: (event: PointerEvent) => {
        if (event.pointerType === 'touch') return;
        slidUnder.current = mouse === placeOf(event) ? mouse : null;
        if (!slidUnder.current) timer.current = window.setTimeout(show, PAUSE);
      },
      onPointerMove: (event: PointerEvent) => {
        if (!slidUnder.current || slidUnder.current === placeOf(event)) return;
        slidUnder.current = null;
        timer.current = window.setTimeout(show, PAUSE);
      },
      onPointerLeave: (event: PointerEvent) => {
        slidUnder.current = null;
        if (event.pointerType !== 'touch') hide();
      },
      // A click means the thing itself, not the picture that was about to come.
      onPointerDown: () => clearTimeout(timer.current),
      onFocus: (event: FocusEvent) => {
        if (event.currentTarget.matches(':focus-visible')) show();
      },
      onBlur: hide,
    },
  };
}

type Showing = ReturnType<typeof useShowing>;

/** A click or a tap shows it, and with a finger the next tap ends that. */
function toggle({ show, hide, shown }: Showing, event: MouseEvent<HTMLElement>) {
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
}

const usePointing = ({ fen, uci, kind = 'idea' }: MoveRef) =>
  useShowing(() => ({ move: { uci, after: fenAfter(fen, [uci]), kind } }), `${fen} ${uci}`);

/** `onPlay` is what a click does; without it a click shows the move as well. */
export function MoveName({ move, onPlay, children }: { move: MoveRef; onPlay?: (() => void) | undefined; children?: ReactNode }) {
  const showing = usePointing(move);
  return (
    <button className="move-link" {...showing.handlers} onClick={(event) => (onPlay ? onPlay() : toggle(showing, event))}>
      {children ?? sanOf(move.fen, move.uci)}
    </button>
  );
}

/** A square or a piece in a sentence, which lights up on the board. */
export function Spot({ spot }: { spot: SpotRef }) {
  const showing = useShowing(() => ({ spot }), spot.squares.join(' '));
  return (
    <button className="spot-link" {...showing.handlers} onClick={(event) => toggle(showing, event)}>
      {spot.text}
    </button>
  );
}

const PLACES = /\b(?:(?:kings?|queens?|rooks?|bishops?|knights?|pawns?) (?:on|from) )?[a-h][1-8]\b/g;

/** Finds the squares in a sentence, together with the piece that is said to stand there. */
export function withSpots(text: string): (string | SpotRef)[] {
  const out: (string | SpotRef)[] = [];
  let done = 0;
  for (const { 0: found, index } of text.matchAll(PLACES)) {
    if (index > done) out.push(text.slice(done, index));
    out.push({ text: found, squares: [found.slice(-2)] });
    done = index + found.length;
  }
  if (done < text.length) out.push(text.slice(done));
  return out;
}

/** A button about a move, such as a row in a list. */
export function MoveButton({ move, still = false, ...button }: { move: MoveRef; still?: boolean } & ComponentProps<'button'>) {
  const { handlers } = usePointing(move);
  return <button {...(still ? {} : handlers)} {...button} />;
}

/** A sentence in which every move, piece and square can be pointed at. */
export const Say = ({ said }: { said: Said | string }) =>
  (typeof said === 'string' ? [said] : said)
    .flatMap<Said[number]>((part) => (typeof part === 'string' ? withSpots(part) : part))
    .map((part, i) => (typeof part === 'string' ? part : 'uci' in part ? <MoveName key={i} move={part} /> : <Spot key={i} spot={part} />));
