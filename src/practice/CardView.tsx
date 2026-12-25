import { ArrowLeft, ArrowRight, ChevronLeft, Eye, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Mistake } from '../../shared/types.ts';
import { inWords, turnOf } from '../chess/core.ts';
import { fenAt } from '../chess/game.ts';
import { importPgn } from '../chess/pgn.ts';
import { CoachPanel } from '../coach/CoachPanel.tsx';
import { contextKey, type CoachContext } from '../coach/facts.ts';
import { LookCard } from '../look/LookCard.tsx';
import { WhyMate } from '../look/WhyMate.tsx';
import { api } from '../state/api.ts';
import { useLibrary } from '../state/library.ts';
import { useSettings } from '../state/settings.ts';
import { Board, type Shape } from '../ui/Board.tsx';
import { Link, useKeys } from '../ui/bits.tsx';
import { LABELS } from '../ui/labels.tsx';
import { MoveName, usePointed } from '../ui/MoveName.tsx';
import { ExerciseCard } from './ExerciseCard.tsx';
import { patternOf, positionOf, type Card } from './cards.ts';
import { mistakeExercise, type Exercise } from './exercise.ts';
import { puzzleExercise } from './patterns.ts';
import { useExercise, type ExerciseState } from './useExercise.ts';

/** One exercise with its board. */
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
  const [asking, setAsking] = useState(false);
  const [looking, setLooking] = useState(false);
  const preview = usePointed((s) => s.move);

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
  useKeys((event) => {
    if (event.key === 'Enter' && over && !(event.target as HTMLElement).closest('button')) onNext();
  });

  const start = positionOf(card);
  const fen = state?.fen ?? start;
  const side = turnOf(start);
  const shapes: Shape[] = [];
  if (preview) shapes.push({ from: preview.uci.slice(0, 2), to: preview.uci.slice(2, 4), kind: preview.kind });
  else if (state?.next && state.hint > 0)
    shapes.push({ from: state.next.slice(0, 2), ...(state.hint === 2 ? { to: state.next.slice(2, 4) } : {}), kind: 'hint' });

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
    <div className="stage">
      <section className="table">
        <div className="table-in alone">
        <Board
          fen={preview ? preview.after : fen}
          orientation={side}
          lastMove={preview ? preview.uci : (state?.lastMove ?? null)}
          movable={!preview && (state?.status === 'your-turn' || state?.status === 'wrong') ? side : null}
          onMove={state?.move ?? (() => undefined)}
          shapes={shapes}
          badge={
            state?.status === 'wrong' && state.wrong && state.lastMove === state.wrong
              ? { square: state.wrong.slice(2, 4), ...(state.slow ? { glyph: '…', tone: LABELS.inaccuracy.tone } : { glyph: '✕', tone: LABELS.blunder.tone }) }
              : state?.status === 'solved' && state.lastMove
                ? { square: state.lastMove.slice(2, 4), glyph: '✓', tone: LABELS.best.tone }
                : null
          }
        />
        </div>
      </section>
      <aside className="panel">
        <header className="panel-head">
          <Link to={back} className="icon-button"><ArrowLeft aria-label="Back" /></Link>
          <h1>{title}</h1>
          <button className="icon-button" aria-pressed={looking} onClick={() => setLooking(!looking)} title="Look at the board in different ways" aria-label="Look"><Eye /></button>
        </header>
        {place}
        <div className="panel-scroll">
          {state && (
            <ExerciseCard
              state={state}
              task={card.from === 'game' ? <OwnTask mistake={card.mistake} longest={longest} /> : <p>{pattern!.task}</p>}
              onAsk={asking ? undefined : () => setAsking(true)}
              after={
                <button className="button primary" onClick={onNext} autoFocus>
                  {last ? 'Finish' : 'Next'} <ArrowRight aria-hidden />
                </button>
              }
            />
          )}
          {looking && state ? (
            <LookCard fen={state.fen} user={side} last={lastOf(state)} without={over ? [] : ['threat']} />
          ) : (
            over && state && <WhyMate key={state.fen} fen={state.fen} user={side} />
          )}
          {over && card.from === 'game' && known && (
            <Link className="text-link" to={`/review/${card.mistake.gameId}?ply=${card.mistake.ply + 1}`}>See it in the game</Link>
          )}
          {pattern && over && <p className="pattern-idea"><Sparkles aria-hidden />{pattern.idea}</p>}
          {asking && over && context && (
            <CoachPanel
              threadKey={`practice|${contextKey(context)}`}
              context={context}
              autoAsk
            />
          )}
        </div>
        {(onPrevious || replay) && (
          <div className="panel-foot row between">
            <button className="button" onClick={onPrevious} disabled={!onPrevious}><ChevronLeft aria-hidden /> Previous</button>
            {!over && <button className="button" onClick={onNext}>{last ? 'Finish' : 'Skip'}</button>}
          </div>
        )}
      </aside>
    </div>
  );
}

/** The move that led to the position on the board. */
const lastOf = ({ line, exercise, status }: ExerciseState) =>
  line.plies.length ? { fen: fenAt(line, line.plies.length - 1), uci: line.plies.at(-1)!.uci } : status === 'leading' ? null : (exercise.lead ?? null);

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

