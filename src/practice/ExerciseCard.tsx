import { Lightbulb, MessageCircleQuestion, RotateCcw } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { fenAfter, positionFromFen, turnOf } from '../chess/core.ts';
import { extend, fenAt, lastFen, newLine, type GameLine } from '../chess/game.ts';
import { describe, describeAnswer } from '../chess/tactics.ts';
import { MoveName, Say, type MoveRef } from '../ui/MoveName.tsx';
import { answerLength } from './exercise.ts';
import { Finders } from './Finders.tsx';
import type { ExerciseState } from './useExercise.ts';

const roleOn = (fen: string, square: string) =>
  positionFromFen(fen).board.getRole('abcdefgh'.indexOf(square[0]!) + 8 * (Number(square[1]) - 1)) ?? 'piece';

const moves = (n: number, more = '') => `${n} ${more}${n === 1 ? 'move' : 'moves'}`;

const Moves = ({ line }: { line: GameLine }) =>
  line.plies.map((p, i) => <Fragment key={i}><MoveName move={{ fen: fenAt(line, i), uci: p.uci, kind: 'best' }} /> </Fragment>);

/** The task, what happened, and what to do next. */
export function ExerciseCard({
  state,
  task,
  onAsk,
  after,
  by,
  about,
}: {
  state: ExerciseState;
  task: ReactNode;
  onAsk?: (() => void) | undefined;
  /** Buttons once it is over, such as "Next". */
  after: ReactNode;
  /** Whose move it was, when it comes from a famous game. */
  by?: string | undefined;
  /** What to say about the move, instead of what the app works out by itself. */
  about?: ReactNode;
}) {
  const { status, wrong, answer, slow, hint, next, exercise, line, side, alternative, left } = state;
  const over = status === 'solved' || status === 'revealed';
  const ready = status === 'your-turn' || status === 'wrong';
  const first: MoveRef = { fen: exercise.fen, uci: exercise.solution[0]!, kind: 'best' };
  const solution = extend(newLine(exercise.fen), exercise.solution.slice(0, answerLength(exercise)));
  const said = describe(exercise.fen, exercise.solution, exercise.lead);
  const what =
    about ? about
    : exercise.mateIn && exercise.mateIn > 1 ? <>It forces checkmate in {moves(exercise.mateIn)}: <Moves line={solution} /></>
    // The notation already says as much.
    : said === 'Gives check.' || said === 'It is checkmate.' ? null
    : said;
  const mates = exercise.rule === 'mate' ? exercise.mateIn! : null;
  const took = Math.ceil(line.plies.length / 2);
  return (
    <div className={`card exercise ${status === 'solved' ? 'good' : status === 'wrong' && !slow ? 'bad' : ''}`} aria-live="polite">
      {status === 'solved' ? (
        alternative && mates !== null ? (
          <>
            <h3>Correct, that is checkmate too.</h3>
            <p><Moves line={line} /></p>
            <p>
              {took > mates ? `There is also a quicker one, in ${moves(mates)}: ` : 'There is another one, just as quick: '}
              <Moves line={solution} />
            </p>
          </>
        ) : (
          <>
            <h3>{alternative ? 'That works too.' : by ? `Yes, that is what ${by} played.` : state.clean ? 'Yes, that is it.' : 'Found it.'}</h3>
            <div>
              {alternative
                ? <>{by ? `${by} played` : exercise.rule === 'line' ? 'The idea here was' : 'Stockfish slightly prefers'} <MoveName move={first} />. {what}</>
                : <><Moves line={line} />{mates === null && what}</>}
            </div>
          </>
        )
      ) : status === 'revealed' ? (
        <>
          <h3>{by ? `${by} played` : 'The answer is'} <MoveName move={first} />.</h3>
          <div>{what ?? 'Play it through once more, and look at what each move forces.'}</div>
        </>
      ) : (
        <>
          <h3>{side === 'white' ? 'White' : 'Black'} to move</h3>
          <div className="task">{task}</div>
          {wrong && status === 'wrong' && (
            <p className="verdict">
              <MoveName move={{ fen: lastFenBefore(state), uci: wrong, kind: 'played' }} />{' '}
              {slow ? `leads to checkmate too, but it takes ${moves(slow)}. Look for a quicker way.` : <>is not it. <WhyNot fen={lastFenBefore(state)} uci={wrong} answer={answer} /></>}
            </p>
          )}
          {left !== null && status !== 'wrong' && (
            <p className="verdict">
              {alternative ? `That forces checkmate too, in ${moves(left, 'more ')}.` : `Right. Checkmate in ${moves(left, 'more ')}.`}
            </p>
          )}
          {hint > 0 && next && (
            <p className="verdict">
              {hint === 1
                ? `Look at the ${roleOn(state.fen, next.slice(0, 2))} on ${next.slice(0, 2)}.`
                : <>The move is <MoveName move={{ fen: state.fen, uci: next, kind: 'hint' }} />.</>}
            </p>
          )}
        </>
      )}
      <div className="row">
        {over ? (
          <>
            {after}
            {onAsk && <button className="button" onClick={onAsk}><MessageCircleQuestion aria-hidden /> Why?</button>}
            {status === 'solved' && alternative && <button className="button" onClick={state.reveal}>Show the other one</button>}
            <button className="button" onClick={state.retry}><RotateCcw aria-hidden /> {status === 'revealed' ? 'Play it myself' : 'Again'}</button>
          </>
        ) : (
          <>
            {next && hint < 2 && (
              <button className="button" onClick={state.giveHint} disabled={!ready}>
                <Lightbulb aria-hidden /> {hint === 0 ? 'Hint' : 'Another hint'}
              </button>
            )}
            <button className="button" onClick={state.reveal} disabled={!ready}>Show me</button>
            {line.plies.length > 0 && ready && <button className="button" onClick={state.retry}><RotateCcw aria-hidden /> Start over</button>}
          </>
        )}
      </div>
      {over && <Finders fen={exercise.fen} uci={status === 'solved' ? line.plies[0]!.uci : first.uci} several={answerLength(exercise) > 1} />}
    </div>
  );
}

/** What the other side would do about a wrong move. */
function WhyNot({ fen, uci, answer }: { fen: string; uci: string; answer: string[] }) {
  const after = fenAfter(fen, [uci]);
  const wins = answer[0] ? describeAnswer(after, answer, { fen, uci }) : null;
  if (!wins) return 'Look for checks, captures and attacks.';
  return <>{turnOf(after) === 'white' ? 'White' : 'Black'} answers <MoveName move={{ fen: after, uci: answer[0]!, kind: 'threat' }} />. <Say said={wins} /></>;
}

/** The wrong move may still be on the board; its name belongs to the position before it. */
function lastFenBefore(state: ExerciseState): string {
  const { line, wrong } = state;
  const last = line.plies.at(-1);
  if (last && last.uci === wrong) return line.plies.at(-2)?.fen ?? line.startFen;
  return lastFen(line);
}
