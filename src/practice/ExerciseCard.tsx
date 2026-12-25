import { Lightbulb, MessageCircleQuestion } from 'lucide-react';
import type { ReactNode } from 'react';
import { positionFromFen, sanOf } from '../chess/core.ts';
import { lastFen } from '../chess/game.ts';
import { describe } from '../chess/tactics.ts';
import type { ExerciseState } from './exercise.ts';

const roleOn = (fen: string, square: string) =>
  positionFromFen(fen).board.getRole('abcdefgh'.indexOf(square[0]!) + 8 * (Number(square[1]) - 1)) ?? 'piece';

/** The task, what happened, and what to do next. */
export function ExerciseCard({
  state,
  task,
  onAsk,
  after,
}: {
  state: ExerciseState;
  task: ReactNode;
  onAsk?: (() => void) | undefined;
  /** Buttons once it is over, such as "Next". */
  after: ReactNode;
}) {
  const { status, wrong, hint, next, exercise, line, side } = state;
  const over = status === 'solved' || status === 'revealed';
  const first = exercise.solution[0]!;
  const said = describe(exercise.fen, exercise.solution, exercise.lead);
  // The notation already says as much.
  const what = said === 'Gives check.' || said === 'It is checkmate.' ? null : said;
  return (
    <div className={`card exercise ${status === 'solved' ? 'good' : status === 'wrong' ? 'bad' : ''}`} aria-live="polite">
      {status === 'solved' ? (
        <>
          <h3>{state.alternative ? 'That works too.' : state.clean ? 'Yes, that is it.' : 'Found it.'}</h3>
          <p>
            {state.alternative
              ? <>Stockfish slightly prefers <b>{sanOf(exercise.fen, first)}</b>. {what}</>
              : <><b>{line.plies.map((p) => p.san).join(' ')}</b> {what}</>}
          </p>
        </>
      ) : status === 'revealed' ? (
        <>
          <h3>The answer is {sanOf(exercise.fen, first)}.</h3>
          <p>{what ?? 'Play it through once more, and look at what each move forces.'}</p>
        </>
      ) : (
        <>
          <h3>{side === 'white' ? 'White' : 'Black'} to move</h3>
          <div className="task">{task}</div>
          {wrong && status === 'wrong' && <p className="verdict">{sanOf(lastFenBefore(state), wrong)} is not it. Look for checks, captures and attacks.</p>}
          {hint > 0 && next && (
            <p className="verdict">
              {hint === 1
                ? `Look at the ${roleOn(state.fen, next.slice(0, 2))} on ${next.slice(0, 2)}.`
                : `The move is ${sanOf(state.fen, next)}.`}
            </p>
          )}
        </>
      )}
      <div className="row">
        {over ? (
          <>
            {after}
            {onAsk && <button className="button" onClick={onAsk}><MessageCircleQuestion aria-hidden /> Why?</button>}
            {status === 'revealed' && <button className="button" onClick={state.retry}>Play it myself</button>}
          </>
        ) : (
          <>
            {next && hint < 2 && (
              <button className="button" onClick={state.giveHint} disabled={status !== 'your-turn' && status !== 'wrong'}>
                <Lightbulb aria-hidden /> {hint === 0 ? 'Hint' : 'Another hint'}
              </button>
            )}
            <button className="button" onClick={state.reveal} disabled={status !== 'your-turn' && status !== 'wrong'}>Show me</button>
          </>
        )}
      </div>
    </div>
  );
}

/** The wrong move may still be on the board; its name belongs to the position before it. */
function lastFenBefore(state: ExerciseState): string {
  const { line, wrong } = state;
  const last = line.plies.at(-1);
  if (last && last.uci === wrong) return line.plies.at(-2)?.fen ?? line.startFen;
  return lastFen(line);
}
