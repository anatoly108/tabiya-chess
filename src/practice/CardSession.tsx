import { useState, type ReactNode } from 'react';
import { CardView } from './CardView.tsx';
import { keyOf, type Card } from './cards.ts';
import { START, type Progress } from './today.ts';

/** Goes through exercises one after the other. */
export function CardSession({
  cards,
  title,
  back,
  begin = START,
  onProgress,
  again = false,
  finish,
}: {
  cards: Card[];
  title: string;
  /** Where the arrow next to the title leads. */
  back: string;
  /** Where it was left the last time. */
  begin?: Progress | undefined;
  onProgress?: ((progress: Progress) => void) | undefined;
  /** They were all done a moment ago, so playing them once more does not change when they come back. */
  again?: boolean;
  /** What to show at the end, given how many were solved at the first try and which were not. */
  finish: (right: number, missed: Card[]) => ReactNode;
}) {
  const [{ index, results, ended = [] }, setProgress] = useState(begin);
  const go = (progress: Progress) => {
    setProgress(progress);
    onProgress?.(progress);
  };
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
      replay={again || typeof results[index] === 'boolean'}
      onResult={(clean, how) =>
        go({
          index,
          results: cards.map((_, i) => (i === index ? (results[i] ?? clean) : (results[i] ?? null))),
          ended: cards.map((_, i) => (i === index ? how : (ended[i] ?? null))),
        })
      }
      onNext={() => go({ index: index + 1, results, ended })}
      onPrevious={index ? () => go({ index: index - 1, results, ended }) : undefined}
    />
  );
}
