// Names that show themselves: point at a move and the board plays it, point at a square or a piece
// and it lights up, point at a line and it plays itself, point at a chess word and a card explains it.
// Moves that follow one another are inside an element with the class `sequence`: there the board goes
// from one to the next, and back only when the mouse has left them all.
import { Play } from 'lucide-react';
import { useCallback, useEffect, useRef, type ComponentProps, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { create } from 'zustand';
import { fenAfter, positionFromFen, sanOf } from '../chess/core.ts';
import { balance } from '../chess/trades.ts';
import { withTerms, type TermRef } from '../data/terms.ts';
import type { ArrowKind, Shape } from './Board.tsx';
import { letGo } from './letGo.ts';
import { byFinger, inPlace, showBoard } from './touch.ts';

/** A move and the position it is played in. `shapes` are more lines to draw once it has been played. */
export type MoveRef = { fen: string; uci: string; kind?: ArrowKind | undefined; shapes?: Shape[] };
/** Squares, or the pieces on them, and arrows that belong to them. */
export type SpotRef = { text: string; squares: string[]; shapes?: Shape[] };
/** A few moves in a row, which play themselves one after the other, with a count of what has been won and lost so far. */
export type LineRef = {
  text: string;
  fen: string;
  line: string[];
  /** The arrows of the side that begins, and those of the other one. */
  kind?: ArrowKind;
  answers?: ArrowKind;
};
/** Text with moves, squares and pieces in it. */
export type Said = (string | MoveRef | SpotRef | LineRef)[];

type Pointed = {
  move: { uci: string; before: string; after: string; kind: ArrowKind; shapes: Shape[] } | null;
  spot: SpotRef | null;
  /** A chess word, and where it is written. */
  term: { id: string; word: HTMLElement } | null;
  /** The moves among which it was pointed at. The one on the board is lit up there. */
  sequence: Element | null;
};
const NOTHING: Pointed = { move: null, spot: null, term: null, sequence: null };

/** What is being pointed at: a move or squares for the board on the page to show, or a word to explain. */
export const usePointed = create<Pointed>(() => NOTHING);
export const stopPointing = () => usePointed.setState(NOTHING);

/** Time to see a move before the next one comes. */
const NEXT = 1000;

/**
 * Shows one thing after the other, for as long as nothing else is pointed at. With `rest`, the last
 * one goes away by itself after that time.
 */
function present(frames: Partial<Pointed>[], { sequence = null, rest }: { sequence?: Element | null; rest?: number } = {}) {
  let now: Pointed = NOTHING;
  let timer: number | undefined;
  const on = () => usePointed.getState() === now;
  const put = (i: number) => {
    now = { ...NOTHING, sequence, ...frames[i] };
    usePointed.setState(now, true);
    const last = i + 1 === frames.length;
    if (!last || rest) timer = window.setTimeout(() => on() && (last ? stopPointing() : put(i + 1)), last ? rest : NEXT);
  };
  if (frames.length) put(0);
  return {
    on,
    end() {
      clearTimeout(timer);
      if (on()) stopPointing();
    },
  };
}

/** Every move of a line, as something to show. */
function framesOf({ fen, line, kind = 'idea', answers = 'quiet' }: LineRef): Partial<Pointed>[] {
  const start = balance(positionFromFen(fen));
  let after = fen;
  let won = 0;
  return line.map((uci, i) => {
    const [before, had] = [after, won];
    after = fenAfter(before, [uci]);
    won = balance(positionFromFen(after)) - start;
    return { move: { uci, before, after, kind: i % 2 ? answers : kind, shapes: won === had ? [] : [{ from: uci.slice(2, 4), kind: 'quiet', won }] } };
  });
}

/** Plays a line by itself, unless the user is already looking at something, and then puts the pieces back. Gives back what ends it. */
export function playOnce(line: LineRef): () => void {
  const { move, spot, term } = usePointed.getState();
  return present(move ?? spot ?? term ? [] : framesOf(line), { rest: 2400 }).end;
}

/** Long enough that a pointer on its way to something else does not stir the board. */
const PAUSE = 80;
/** A card lies over other things, so it waits until the pointer rests. */
const REST = 220;

/** The board waits this long before it goes back, as the mouse may be on its way to the next move. With a finger that takes longer. */
const LINGER = 250;
const TAP = 700;

type Place = { clientX: number; clientY: number };
/** Where the mouse is. A list that scrolls under a mouse lying still brings new names under it, but nobody pointed at them. */
let mouse = '';
const placeOf = ({ clientX, clientY }: Place) => `${clientX} ${clientY}`;

/** What was pointed at last, and the time until it goes away. */
let latest: ReturnType<typeof present> | null = null;
let leaving: number | undefined;
/** The moves between which the mouse is. The last one stays on the board until the mouse has left them all. */
let among: Element | null = null;

function stay() {
  clearTimeout(leaving);
  leaving = undefined;
  among = null;
}
function goBack() {
  stay();
  latest?.end();
}
function leave(after = LINGER) {
  stay();
  leaving = window.setTimeout(goBack, after);
}
const isIn = (box: Element, { clientX: x, clientY: y }: Place) => {
  const { left, right, top, bottom } = box.getBoundingClientRect();
  return x >= left && x <= right && y >= top && y <= bottom;
};
globalThis.addEventListener?.(
  'pointermove',
  (event) => {
    mouse = placeOf(event);
    if (among && !isIn(among, event)) leave();
    // Whoever wants to play a move needs the board as it is.
    if (leaving && (event.target as Partial<Element>).closest?.('.board')) goBack();
  },
  true,
);
globalThis.document?.documentElement.addEventListener('pointerleave', () => among && leave());

/** Makes an element show something, or a few things in a row, while the mouse or the keyboard focus is on it. */
function useShowing(what: () => Partial<Pointed>[], key: string, { pause = PAUSE, linger = LINGER } = {}) {
  const mine = useRef<ReturnType<typeof present> | null>(null);
  const timer = useRef<number>(undefined);
  /** Where the mouse was lying when this came under it. */
  const slidUnder = useRef<string | null>(null);
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    mine.current?.end();
    mine.current = null;
  }, []);
  const show = (name: Element) => {
    hide();
    stay();
    mine.current = latest = present(what(), { sequence: name.closest('.sequence') });
  };
  const rest = ({ currentTarget }: PointerEvent) => {
    // What was there before stays until this comes.
    if (leaving || among) leave(pause + LINGER);
    timer.current = window.setTimeout(() => show(currentTarget), pause);
  };
  // What disappears under the pointer never sees it leave.
  useEffect(() => hide, [hide, key]);

  return {
    show,
    hide,
    shown: () => mine.current?.on() ?? false,
    handlers: {
      onPointerEnter: (event: PointerEvent) => {
        if (event.pointerType === 'touch') return;
        slidUnder.current = mouse === placeOf(event) ? mouse : null;
        if (!slidUnder.current) rest(event);
      },
      onPointerMove: (event: PointerEvent) => {
        if (!slidUnder.current || slidUnder.current === placeOf(event)) return;
        slidUnder.current = null;
        rest(event);
      },
      onPointerLeave: (event: PointerEvent) => {
        slidUnder.current = null;
        if (event.pointerType === 'touch') return;
        clearTimeout(timer.current);
        const { sequence } = usePointed.getState();
        if (sequence?.contains(event.currentTarget) && isIn(sequence, event)) {
          stay();
          among = sequence;
        } else leave(linger);
      },
      // A click means the thing itself, not the picture that was about to come.
      onPointerDown: () => clearTimeout(timer.current),
      onFocus: (event: FocusEvent) => {
        if (event.currentTarget.matches(':focus-visible')) show(event.currentTarget);
      },
      onBlur: () => mine.current?.on() && leave(linger),
    },
  };
}

type Showing = ReturnType<typeof useShowing>;

/** A finger cannot rest on something: what it tapped stays shown until it taps something else. */
function pin({ show, hide }: Showing, name: HTMLElement) {
  show(name);
  const away = ({ target }: Event) => {
    if (!name.contains(target as Node) && !(target as Element).closest('.board, button, a, [role=button]')) return;
    document.removeEventListener('pointerdown', away, true);
    if (name.contains(target as Node)) return;
    // Another move may be shown next, and until then the board stays as it is. To play on it, it has to go back at once.
    if ((target as Element).closest('.board')) hide();
    else leave(TAP);
  };
  document.addEventListener('pointerdown', away, true);
}

/** A click or a tap shows it, and with a finger the next tap ends that. */
function toggle(showing: Showing, event: MouseEvent<HTMLElement>) {
  if (!byFinger()) {
    // Enter goes on with what the page is about, instead of showing this once more.
    letGo(event);
    return showing.show(event.currentTarget);
  }
  if (showing.shown()) return showing.hide();
  pin(showing, event.currentTarget);
  if (!usePointed.getState().term) showBoard();
}

const usePointing = ({ fen, uci, kind = 'idea', shapes = [] }: MoveRef) =>
  useShowing(() => [{ move: { uci, before: fen, after: fenAfter(fen, [uci]), kind, shapes } }], `${fen} ${uci}`);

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
  const name = useRef<HTMLSpanElement>(null);
  /** It is the one on the board, also while a line plays itself and between two moves of a sequence. */
  const on = usePointed(({ sequence, move: now }) => now?.uci === move.uci && now.before === move.fen && !!sequence?.contains(name.current));
  return (
    <Word ref={name} className={`move-link${on ? ' on' : ''}`} {...showing.handlers} onClick={(event) => (onPlay ? inPlace(event.currentTarget, onPlay) : toggle(showing, event))}>
      {children ?? sanOf(move.fen, move.uci)}
    </Word>
  );
}

/** A square or a piece in a sentence, which lights up on the board. */
export function Spot({ spot }: { spot: SpotRef }) {
  const showing = useShowing(() => [{ spot }], spot.squares.join(' '));
  return (
    <Word className="spot-link" {...showing.handlers} onClick={(event) => toggle(showing, event)}>
      {spot.text}
    </Word>
  );
}

/** A few moves in a row: the board plays them one by one, and a click begins again. */
export function LineName({ line }: { line: LineRef }) {
  const showing = useShowing(() => framesOf(line), `${line.fen} ${line.line.join(' ')}`);
  return (
    <Word className="move-link play-link" {...showing.handlers} onClick={(event) => toggle(showing, event)}>
      <Play aria-hidden /> {line.text}
    </Word>
  );
}

/** A chess word, explained next to it. */
export function Term({ id, children }: { id: string; children: ReactNode }) {
  const word = useRef<HTMLSpanElement>(null);
  const showing = useShowing(() => [{ term: { id, word: word.current! } }], id, { pause: REST, linger: 0 });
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

/** A button about a move, such as a row in a list. With `twice` a finger sees the move first, and its next tap does what the button is for. */
export function MoveButton({ move, still = false, twice = false, onClick, ...button }: { move: MoveRef; still?: boolean; twice?: boolean } & ComponentProps<'button'>) {
  const showing = usePointing(move);
  return (
    <button
      {...(still ? {} : showing.handlers)}
      onClick={(event) => (twice && byFinger() && !showing.shown() ? pin(showing, event.currentTarget) : onClick?.(event))}
      {...button}
    />
  );
}

/**
 * Puts the moves of a text that follow one another into one element, with what is written between them. `moves` says where
 * they are, and `goesOn` whether one of them goes on from the one before it.
 */
export function inSequences(parts: ReactNode[], moves: number[], goesOn: (move: number, before: number) => boolean): ReactNode[] {
  const out: ReactNode[] = [];
  let done = 0;
  for (let i = 0; i < moves.length; i += 1) {
    const from = moves[i]!;
    while (i + 1 < moves.length && goesOn(moves[i + 1]!, moves[i]!)) i += 1;
    const to = moves[i]! + 1;
    if (to - from === 1) continue;
    out.push(...parts.slice(done, from), <span key={`${from} to ${to}`} className="sequence">{parts.slice(from, to)}</span>);
    done = to;
  }
  return [...out, ...parts.slice(done)];
}

/**
 * A sentence in which every move, piece and square can be pointed at, and the words of chess. `seen` are the ones explained
 * before. Without a board on the page there are no squares to show.
 */
export function Say({ said, seen, board = true }: { said: Said | string; seen?: readonly string[] | undefined; board?: boolean }) {
  const marked = new Set(seen);
  const parts = (typeof said === 'string' ? [said] : said)
    .flatMap<Said[number] | TermRef>((part) => (typeof part === 'string' ? withTerms(part, marked) : part))
    .flatMap<Said[number] | TermRef>((part) => (typeof part === 'string' && board ? withSpots(part) : part));
  const written = parts.map((part, i) =>
    typeof part === 'string' ? part
    : 'uci' in part ? <MoveName key={i} move={part} />
    : 'line' in part ? <LineName key={i} line={part} />
    : 'term' in part ? <Term key={i} id={part.term}>{part.text}</Term>
    : <Spot key={i} spot={part} />,
  );
  const moves = parts.flatMap((part, i) => (typeof part !== 'string' && ('uci' in part || 'line' in part) ? [i] : []));
  // With words between them, they are about different things.
  return inSequences(written, moves, (move, before) => parts.slice(before + 1, move).every((part) => typeof part === 'string' && !/\p{L}/u.test(part)));
}
