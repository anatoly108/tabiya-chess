import { ArrowRight, ChevronLeft, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Mistake } from '../../shared/types.ts';
import { inWords, turnOf } from '../chess/core.ts';
import { fenAt } from '../chess/game.ts';
import { importPgn } from '../chess/pgn.ts';
import type { CoachContext } from '../coach/facts.ts';
import { api } from '../state/api.ts';
import { useLibrary } from '../state/library.ts';
import { useSettings } from '../state/settings.ts';
import { Link } from '../ui/bits.tsx';
import { MoveName } from '../ui/MoveName.tsx';
import { ExerciseStage } from './ExerciseStage.tsx';
import { patternOf, positionOf, type Card } from './cards.ts';
import { mistakeExercise, type Exercise } from './exercise.ts';
import { puzzleExercise } from './patterns.ts';
import { useExercise } from './useExercise.ts';

/** One exercise from the user's own games or about a pattern. */
export function CardView({
  card,
  title,
  back,
  place,
  last,
  replay,
  onResult,
  onNext,
  onPrevious,
}: {
  card: Card;
  title: string;
  /** Where the arrow next to the title leads. */
  back: string;
  /** Where this one stands among the others. */
  place: ReactNode;
  last: boolean;
  /** Done before: playing it again does not change when it comes back. */
  replay: boolean;
  onResult?: (clean: boolean) => void;
  onNext: () => void;
  onPrevious?: (() => void) | undefined;
}) {
  const { attempt, finish } = useLibrary();
  const known = useLibrary((s) => card.from === 'game' && s.games.some((g) => g.id === card.mistake.gameId));
  const recordPattern = useSettings((s) => s.recordPattern);
  const longest = useSettings((s) => s.settings.mateLimit);
  const [lead, setLead] = useState<Exercise['lead'] | null>(card.from === 'pattern' ? undefined : null);
  const [history, setHistory] = useState<string[]>([]);

  // The move before a mistake is often the whole point, so fetch it from the game.
  useEffect(() => {
    if (card.from !== 'game') return;
    let live = true;
    const { gameId, ply } = card.mistake;
    api
      .game(gameId)
      .then((game) => {
        const line = importPgn(game.pgn).games[0]?.line;
        if (!live) return;
        setHistory(line?.plies.slice(0, ply).map((p) => p.san) ?? []);
        setLead(line && ply > 0 ? { fen: fenAt(line, ply - 1), uci: line.plies[ply - 1]!.uci } : undefined);
      })
      .catch(() => live && setLead(undefined));
    return () => {
      live = false;
    };
  }, [card]);

  const exercise = useMemo(
    () => (lead === null ? null : card.from === 'game' ? mistakeExercise(card.mistake, longest, lead) : puzzleExercise(card.puzzle)),
    [card, lead, longest],
  );
  const state = useExercise(exercise, (outcome) => {
    const clean = outcome === 'clean';
    onResult?.(clean);
    void finish(card, outcome).catch(() => undefined);
    if (replay) return;
    if (card.from === 'game') void attempt(card.mistake.id, clean).catch(() => undefined);
    else recordPattern(card.pattern, card.puzzle[0], clean);
  });

  const over = state?.status === 'solved' || state?.status === 'revealed';
  const start = positionOf(card);
  const side = turnOf(start);
  const pattern = patternOf(card);
  const context: CoachContext | null = exercise && {
    fen: exercise.fen,
    history,
    previous: exercise.lead,
    user: side,
    opening: null,
    played: card.from === 'game' ? card.mistake.played : null,
    best: { line: exercise.solution, score: null },
    note: pattern ? `This is a puzzle about this pattern: ${pattern.name}. ${pattern.idea}` : 'This position is from one of the student’s own games.',
  };

  return (
    <ExerciseStage
      state={state}
      fen={start}
      side={side}
      title={title}
      back={back}
      place={place}
      task={card.from === 'game' ? <OwnTask mistake={card.mistake} longest={longest} /> : <p>{pattern!.task}</p>}
      context={context}
      onNext={onNext}
      after={<button className="button primary" onClick={onNext} autoFocus>{last ? 'Finish' : 'Next'} <ArrowRight aria-hidden /></button>}
      extra={
        <>
          {card.from === 'game' && known && (
            <Link className="text-link" to={`/review/${card.mistake.gameId}?ply=${card.mistake.ply + 1}`}>See it in the game</Link>
          )}
          {pattern && <p className="pattern-idea"><Sparkles aria-hidden />{pattern.idea}</p>}
        </>
      }
      foot={
        (onPrevious || replay) && (
          <>
            <button className="button" onClick={onPrevious} disabled={!onPrevious}><ChevronLeft aria-hidden /> Previous</button>
            {!over && <button className="button" onClick={onNext}>{last ? 'Finish' : 'Skip'}</button>}
          </>
        )
      }
    />
  );
}

function OwnTask({ mistake, longest }: { mistake: Mistake; longest: number }) {
  const played = <><MoveName move={{ fen: mistake.fen, uci: mistake.played, kind: 'played' }} />, {inWords(mistake.fen, mistake.played)}</>;
  const task =
    mistake.kind === 'missed-mate'
      ? <>You had checkmate in {mistake.mateIn} and played {played}. {(mistake.mateIn ?? 1) > longest ? 'Find its first move.' : 'Find the mate.'}</>
      : mistake.kind === 'blunder'
        ? <>You played {played}. It went wrong. What is better?</>
        : <>Your opponent just made a mistake. You played {played}. How do you punish it?</>;
  return (
    <>
      <p>{task}</p>
      <small>
        {mistake.white} vs {mistake.black}
        {mistake.playedOn ? `, ${mistake.playedOn}` : ''}, move {mistake.fen.split(' ')[5]}
      </small>
    </>
  );
}
