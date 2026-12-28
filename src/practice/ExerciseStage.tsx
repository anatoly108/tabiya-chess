import { ArrowLeft, Eye, Grid3x3 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { walked, type FreeBoard } from '../board/lines.ts';
import { TryOut } from '../board/TryOut.tsx';
import type { Color } from '../chess/core.ts';
import { extend, fenAt, newLine } from '../chess/game.ts';
import { canAsk } from '../coach/canAsk.ts';
import { CoachPanel } from '../coach/CoachPanel.tsx';
import { contextKey, type CoachContext } from '../coach/facts.ts';
import { LookCard } from '../look/LookCard.tsx';
import { WhyMate } from '../look/WhyMate.tsx';
import { Board } from '../ui/Board.tsx';
import { Link, useKeys } from '../ui/bits.tsx';
import { usePointed, type Said } from '../ui/MoveName.tsx';
import { TOUCH } from '../ui/touch.ts';
import { drawExercise } from './drawExercise.ts';
import { ExerciseCard } from './ExerciseCard.tsx';
import type { ExerciseState } from './useExercise.ts';

/** An exercise on its board, and beside it the task, the ways to look and the coach. */
export function ExerciseStage({
  state,
  fen,
  lastMove = null,
  waiting,
  side,
  title,
  back,
  place,
  task,
  by,
  about,
  context,
  after,
  onNext,
  explain = false,
  slip,
  meanwhile,
  extra,
  foot,
}: {
  /** Null until the exercise begins. */
  state: ExerciseState | null;
  /** What to show until then. */
  fen: string;
  lastMove?: string | null;
  waiting?: ReactNode;
  side: Color;
  title: string;
  /** Where the arrow next to the title leads. */
  back: string;
  /** Where this one stands among the others. */
  place: ReactNode;
  task: ReactNode;
  by?: string | undefined;
  about?: ReactNode;
  context: CoachContext | null;
  /** The button that goes on, once it is over. */
  after: ReactNode;
  onNext: () => void;
  /** Shows right away why the king is mated, instead of offering to. */
  explain?: boolean;
  /** The move of the game, and what was wrong with it. */
  slip?: Said | undefined;
  /** To be said while it is not over yet. */
  meanwhile?: ReactNode;
  /** More to read once it is over. */
  extra?: ReactNode;
  foot?: ReactNode;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  /** Other moves that are being tried, once it is over. */
  const [trying, setTrying] = useState<FreeBoard | null>(null);
  /** What was tried before, for when the user comes back to it. */
  const [kept, setKept] = useState<{ id: string; board: FreeBoard } | null>(null);
  const preview = usePointed((s) => s.move);
  const over = state?.status === 'solved' || state?.status === 'revealed';
  /** With a finger, reading about one piece after the other would play a move. */
  const reading = TOUCH && looking && !over;
  useKeys((event) => {
    if (event.key === 'Enter' && over && !trying && !(event.target as HTMLElement).closest('button, a')) onNext();
  });
  const drawn = state ? drawExercise(state) : null;
  const asked = asking !== null && asking === state?.exercise.id;
  const tryOut = (uci?: string) => {
    const board = kept?.id === state!.exercise.id ? { ...kept.board, ply: 0 } : toTry(state!);
    state!.settle();
    setTrying(uci === undefined ? board : walked(board, [...state!.line.plies.map((p) => p.uci), uci]));
  };
  if (trying) {
    const leave = (board: FreeBoard) => {
      setKept({ id: state!.exercise.id, board });
      setTrying(null);
    };
    return <TryOut from={trying} side={side} about={title} onBack={leave} />;
  }

  return (
    <div className="stage">
      <section className="table">
        <div className="table-in alone">
          <Board
            fen={preview ? preview.after : (state?.fen ?? fen)}
            orientation={side}
            lastMove={preview ? preview.uci : state ? state.lastMove : lastMove}
            movable={preview || !state || reading ? null : over ? 'both' : state.status === 'your-turn' || state.status === 'wrong' ? side : null}
            onMove={(uci) => (over ? tryOut(uci) : state?.move(uci))}
            shapes={preview ? [{ from: preview.uci.slice(0, 2), to: preview.uci.slice(2, 4), kind: preview.kind }] : (drawn?.shapes ?? [])}
            badge={drawn?.badge ?? null}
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
          {!state && waiting}
          {state && <ExerciseCard state={state} task={task} by={by} about={about} onAsk={asked || !context || !canAsk(context) ? undefined : () => setAsking(state.exercise.id)} slip={slip} after={after} />}
          {looking && state ? (
            <LookCard fen={state.fen} user={side} last={lastOf(state)} quiet={!over} onMove={reading ? () => setLooking(false) : undefined} />
          ) : (
            over && state && <WhyMate key={state.fen} fen={state.fen} user={side} open={explain} />
          )}
          {over ? extra : meanwhile}
          {over && <button className="text-link" onClick={() => tryOut()}><Grid3x3 aria-hidden />Try other moves</button>}
          {asked && over && context && <CoachPanel key={contextKey(context)} threadKey={`practice|${contextKey(context)}`} context={context} autoAsk />}
        </div>
        {foot && <div className="panel-foot row between">{foot}</div>}
      </aside>
    </div>
  );
}

/** The answer as a line on the free board, from where the exercise began. A way the user found is there as well. */
function toTry({ exercise, line }: ExerciseState): FreeBoard {
  const answer = extend(newLine(exercise.fen), exercise.solution);
  const same = line.plies.every(({ uci }, i) => uci === answer.plies[i]?.uci);
  return same ? { line: answer, ply: 0, others: [] } : { line, ply: 0, others: [answer.plies] };
}

/** The move that led to the position on the board. */
const lastOf = ({ line, exercise, status }: ExerciseState) =>
  line.plies.length ? { fen: fenAt(line, line.plies.length - 1), uci: line.plies.at(-1)!.uci } : status === 'leading' ? null : (exercise.lead ?? null);
