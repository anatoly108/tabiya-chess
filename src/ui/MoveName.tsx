// Names that show themselves: point at a move and the board plays it, point at a square or a piece
// and it lights up, point at a chess word and a card explains it.
import { useCallback, useEffect, useRef, type ComponentProps, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { create } from 'zustand';
import { fenAfter, sanOf } from '../chess/core.ts';
import { withTerms, type TermRef } from '../data/terms.ts';
import type { ArrowKind, Shape } from './Board.tsx';

/** A move and the position it is played in. `shapes` are more lines to draw once it has been played. */
export type MoveRef = { fen: string; uci: string; kind?: ArrowKind | undefined; shapes?: Shape[] };
/** Squares, or the pieces on them, and arrows that belong to them. */
export type SpotRef = { text: string; squares: string[]; shapes?: Shape[] };
/** Text with moves, squares and pieces in it. */
export type Said = (string | MoveRef | SpotRef)[];

type Pointed = {
  move: { uci: string; after: string; kind: ArrowKind; shapes: Shape[] } | null;
  spot: SpotRef | null;
  /** A chess word, and where it is written. */
  term: { id: string; word: HTMLElement } | null;
};
const NOTHING: Pointed = { move: null, spot: null, term: null };

/** What is being pointed at: a move or squares for the board on the page to show, or a word to explain. */
export const usePointed = create<Pointed>(() => NOTHING);
export const stopPointing = () => usePointed.setState(NOTHING);

/** Long enough that a pointer on its way to something else does not stir the board. */
const PAUSE = 80;
/** A card lies over other things, so it waits until the pointer rests. */
const REST = 220;

/** Where the mouse is. A list that scrolls under a mouse lying still brings new names under it, but nobody pointed at them. */
let mouse = '';
const placeOf = ({ clientX, clientY }: { clientX: number; clientY: number }) => `${clientX} ${clientY}`;
globalThis.addEventListener?.('pointermove', (event) => (mouse = placeOf(event)), true);

/** Makes an element show something while the mouse or the keyboard focus is on it. */
function useShowing(what: () => Partial<Pointed>, key: string, pause = PAUSE) {
  const mine = useRef<Partial<Pointed> | null>(null);
  const timer = useRef<number>(undefined);
  /** Where the mouse was lying when this came under it. */
  const slidUnder = useRef<string | null>(null);
  const isShown = () => {
    const now = usePointed.getState();
    return mine.current !== null && (Object.keys(mine.current) as (keyof Pointed)[]).every((part) => mine.current![part] === now[part]);
  };
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    if (isShown()) stopPointing();
    mine.current = null;
  }, []);
  const show = () => {
    clearTimeout(timer.current);
    mine.current = what();
    usePointed.setState({ ...NOTHING, ...mine.current });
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
        if (!slidUnder.current) timer.current = window.setTimeout(show, pause);
      },
      onPointerMove: (event: PointerEvent) => {
        if (!slidUnder.current || slidUnder.current === placeOf(event)) return;
        slidUnder.current = null;
        timer.current = window.setTimeout(show, pause);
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
  if (!usePointed.getState().term) document.querySelector('.board')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  const away = ({ target }: Event) => {
    if (!name.contains(target as Node) && !(target as Element).closest('.board, button, a, [role=button]')) return;
    document.removeEventListener('pointerdown', away, true);
    if (!name.contains(target as Node)) hide();
  };
  document.addEventListener('pointerdown', away, true);
}

const usePointing = ({ fen, uci, kind = 'idea', shapes = [] }: MoveRef) =>
  useShowing(() => ({ move: { uci, after: fenAfter(fen, [uci]), kind, shapes } }), `${fen} ${uci}`);

/** A button that is part of the text. After a real one, the line could break before a comma or a full stop. */
const Word = (props: ComponentProps<'span'>) => (
  <span
    role="button"
    tabIndex={0}
    onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      event.currentTarget.click();
    }}
    {...props}
  />
);

/** `onPlay` is what a click does; without it a click shows the move as well. */
export function MoveName({ move, onPlay, children }: { move: MoveRef; onPlay?: (() => void) | undefined; children?: ReactNode }) {
  const showing = usePointing(move);
  return (
    <Word className="move-link" {...showing.handlers} onClick={(event) => (onPlay ? onPlay() : toggle(showing, event))}>
      {children ?? sanOf(move.fen, move.uci)}
    </Word>
  );
}

/** A square or a piece in a sentence, which lights up on the board. */
export function Spot({ spot }: { spot: SpotRef }) {
  const showing = useShowing(() => ({ spot }), spot.squares.join(' '));
  return (
    <Word className="spot-link" {...showing.handlers} onClick={(event) => toggle(showing, event)}>
      {spot.text}
    </Word>
  );
}

/** A chess word, explained next to it. */
export function Term({ id, children }: { id: string; children: ReactNode }) {
  const word = useRef<HTMLSpanElement>(null);
  const showing = useShowing(() => ({ term: { id, word: word.current! } }), id, REST);
  return (
    <Word ref={word} className="term" aria-describedby="term-card" {...showing.handlers} onClick={(event) => toggle(showing, event)}>
      {children}
    </Word>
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

/** A sentence in which every move, piece and square can be pointed at, and the words of chess. `seen` are the ones explained before. */
export function Say({ said, seen }: { said: Said | string; seen?: readonly string[] | undefined }) {
  const marked = new Set(seen);
  return (typeof said === 'string' ? [said] : said)
    .flatMap<Said[number] | TermRef>((part) => (typeof part === 'string' ? withTerms(part, marked) : part))
    .flatMap<Said[number] | TermRef>((part) => (typeof part === 'string' ? withSpots(part) : part))
    .map((part, i) =>
      typeof part === 'string' ? part
      : 'uci' in part ? <MoveName key={i} move={part} />
      : 'term' in part ? <Term key={i} id={part.term}>{part.text}</Term>
      : <Spot key={i} spot={part} />,
    );
}
