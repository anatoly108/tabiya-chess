import { useState, type ReactNode } from 'react';
import { CardView } from './CardView.tsx';
import { keyOf, type Card } from './cards.ts';

/** Goes through exercises one after the other. */
export function CardSession({
  cards,
  title,
  back,
  finish,
}: {
  cards: Card[];
  title: string;
  /** Where the arrow next to the title leads. */
  back: string;
  /** What to show at the end, given how many were solved at the first try. */
  finish: (right: number) => ReactNode;
}) {
  const [index, setIndex] = useState(0);
  /** Whether each one was solved at the first try, once it is done. */
  const [results, setResults] = useState<(boolean | undefined)[]>([]);
  const card = cards[index];
  if (!card) return finish(results.filter(Boolean).length);
  return (
    <CardView
      key={keyOf(card)}
      card={card}
      title={title}
      back={back}
      place={
        <div className="session-dots" aria-label={`Exercise ${index + 1} of ${cards.length}`}>
          {cards.map((_, i) => (
            <i key={i} className={i === index ? 'now' : results[i] === undefined ? '' : results[i] ? 'right' : 'wrong'} />
          ))}
        </div>
      }
      last={index + 1 === cards.length}
      replay={results[index] !== undefined}
      onResult={(clean) => setResults((r) => Object.assign([...r], { [index]: r[index] ?? clean }))}
      onNext={() => setIndex(index + 1)}
      onPrevious={index ? () => setIndex(index - 1) : undefined}
    />
  );
}
