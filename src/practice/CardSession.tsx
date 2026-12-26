import type { ReactNode, RefObject } from 'react';
import { CardView } from './CardView.tsx';
import { keyOf, type Card } from './cards.ts';
import type { Progress } from './today.ts';

/** Goes through exercises one after the other. */
export function CardSession({
  cards,
  title,
  back,
  progress,
  onProgress,
  begun,
  again = false,
  finish,
}: {
  cards: Card[];
  title: string;
  /** Where the arrow next to the title leads. */
  back: string;
  progress: Progress;
  onProgress: (progress: Progress) => void;
  /** Told whether something has been tried already in the exercise on the board. */
  begun?: RefObject<boolean> | undefined;
  /** They were all done a moment ago, so playing them once more does not change when they come back. */
  again?: boolean;
  /** What to show at the end, given how many were solved at the first try and which were not. */
  finish: (right: number, missed: Card[]) => ReactNode;
}) {
  const { index, results, ended = [], slipped } = progress;
  const card = cards[index];
  if (!card) return finish(results.filter(Boolean).length, cards.filter((_, i) => !results[i]));
  return (
    <CardView
      key={keyOf(card)}
      card={card}
      title={title}
      back={back}
      place={
        <div className="session-dots" aria-label={`Exercise ${index + 1} of ${cards.length}`}>
          {cards.map((_, i) => (
            <i key={i} className={i === index ? 'now' : typeof results[i] !== 'boolean' ? '' : results[i] ? 'right' : 'wrong'} />
          ))}
        </div>
      }
      last={index + 1 === cards.length}
      ended={ended[index]}
      slipped={slipped}
      begun={begun}
      replay={again || typeof results[index] === 'boolean'}
      onSlip={() => onProgress({ index, results, ended, slipped: true })}
      onResult={(clean, how) =>
        onProgress({
          index,
          results: cards.map((_, i) => (i === index ? (results[i] ?? clean) : (results[i] ?? null))),
          ended: cards.map((_, i) => (i === index ? how : (ended[i] ?? null))),
        })
      }
      onNext={() => onProgress({ index: index + 1, results, ended })}
      onPrevious={index ? () => onProgress({ index: index - 1, results, ended }) : undefined}
    />
  );
}
