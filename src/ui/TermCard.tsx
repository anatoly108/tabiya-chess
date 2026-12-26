import { useEffect, useLayoutEffect, useRef } from 'react';
import { termById, type Example, type Term } from '../data/terms.ts';
import { LABELS } from './labels.tsx';
import { MiniBoard } from './MiniBoard.tsx';
import { stopPointing, usePointed } from './MoveName.tsx';
import { useScene } from './useScene.ts';

/** How far the card stays away from the word and from the edges of the window. */
const GAP = 8;

/** The words of chess, and the names a move can get. */
export function explanationOf(id: string): Term | undefined {
  const label = Object.entries(LABELS).find(([name]) => id === `label-${name}`)?.[1];
  return label ? { id, name: label.name, text: label.about } : termById(id);
}

/** Next to the chess word being pointed at: what it means, and what it looks like. */
export function TermCard() {
  const pointed = usePointed((s) => s.term);
  const term = pointed && explanationOf(pointed.id);
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const card = ref.current;
    if (!card || !pointed) return;
    // As a popover it lies above dialogs too.
    card.showPopover();
    const word = pointed.word.getBoundingClientRect();
    const { width, height } = card.getBoundingClientRect();
    const x = Math.max(GAP, Math.min(innerWidth - width - GAP, word.left + word.width / 2 - width / 2));
    const above = word.top - GAP - height;
    const below = word.bottom + GAP;
    card.style.translate = `${x}px ${above >= GAP && below + height > innerHeight - GAP ? above : below}px`;
  }, [pointed]);

  useEffect(() => {
    if (!pointed) return;
    const { x, y } = pointed.word.getBoundingClientRect();
    // The word moves away from under its card. A list that scrolls somewhere else does not matter.
    const onScroll = () => {
      const now = pointed.word.getBoundingClientRect();
      if (Math.hypot(now.x - x, now.y - y) > GAP) stopPointing();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Only the card closes, and not the page or the dialog under it as well.
      event.preventDefault();
      event.stopPropagation();
      stopPointing();
    };
    addEventListener('scroll', onScroll, true);
    addEventListener('keydown', onKey, true);
    return () => {
      removeEventListener('scroll', onScroll, true);
      removeEventListener('keydown', onKey, true);
    };
  }, [pointed]);

  if (!term) return null;
  return (
    <div ref={ref} key={term.id} id="term-card" className="term-card" popover="manual" role="tooltip">
      {term.show && <Movie example={term.show} />}
      <p><strong>{term.name}</strong> {term.text}</p>
    </div>
  );
}

/** A small board on which an example plays itself. */
export function Movie({ example }: { example: Example }) {
  const { fen, before, move, arrows, lit } = useScene(example);
  return <MiniBoard fen={move ? before : fen} orientation="white" {...(move && { move, played: true })} arrows={arrows} lit={lit} />;
}
