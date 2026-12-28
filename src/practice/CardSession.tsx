import { Flame } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { useSettings } from '../state/settings.ts';
import { CardView } from './CardView.tsx';
import { keyOf, type Card } from './cards.ts';
import { firstTries, type Progress } from './today.ts';

/** How a session went, in a few words and in some more. */
export type Went = { short: string; more: string };

function wentOf(progress: Progress, of: number, hardcore: boolean): Went {
  const [solved, first] = [progress.results.filter(Boolean).length, firstTries(progress)];
  if (hardcore) return { short: `${first} of ${of} at the first try`, more: '' };
  return {
    short: `${solved} of ${of} solved`,
    more: !first ? '' : first < solved ? `${first} of them at the first try.` : solved > 1 ? 'All of them at the first try.' : 'At the first try.',
  };
}

/** Goes through exercises one after the other. */
export function CardSession({
  cards,
  title,
  back,
  progress,
  onProgress,
  begun,
  tried = [],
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
  /** Those that came up already in this sitting and were not solved, by their keys. */
  tried?: readonly string[] | undefined;
  /** What to show at the end, given which ones were not solved. */
  finish: (went: Went, missed: Card[]) => ReactNode;
}) {
  const hardcore = useSettings((s) => s.settings.hardcore);
  const { index, results, ended = [], slipped } = progress;
  const card = cards[index];
  if (!card) return finish(wentOf(progress, cards.length, hardcore), cards.filter((_, i) => !results[i]));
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
          {hardcore && <span title="Hardcore: only the first try counts"><Flame aria-label="Hardcore: only the first try counts" /></span>}
        </div>
      }
      last={index + 1 === cards.length}
      ended={ended[index]}
      slipped={slipped}
      begun={begun}
      before={typeof results[index] === 'boolean' || tried.includes(keyOf(card)) ? 'now' : undefined}
      onSlip={() => onProgress({ index, results, ended, slipped: true })}
      onResult={(solved, how) =>
        onProgress({
          index,
          results: cards.map((_, i) => (i !== index ? (results[i] ?? null) : hardcore ? (results[i] ?? solved) : results[i] || solved)),
          // Whether it was at the first try does not change any more.
          ended: cards.map((_, i) => (i !== index ? (ended[i] ?? null) : { ...how, clean: ended[i]?.clean ?? how.clean })),
        })
      }
      onNext={() => onProgress({ index: index + 1, results, ended })}
      onPrevious={index ? () => onProgress({ index: index - 1, results, ended }) : undefined}
    />
  );
}
