import { Lightbulb, MessageCircleQuestion, RotateCcw } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { COLOR_NAME, opposite, positionFromFen } from '../chess/core.ts';
import { extend, fenAt, lastFen, newLine, type GameLine } from '../chess/game.ts';
import { isLoud } from '../chess/tactics.ts';
import { inFull, playIt, quietly, sentences, tells, trouble } from '../review/explain.ts';
import { compared, leadOf, winChance } from '../review/score.ts';
import { MoveName, Say, type MoveRef, type Said } from '../ui/MoveName.tsx';
import { useTask } from '../ui/touch.ts';
import { answerLength } from './exercise.ts';
import { Finders } from './Finders.tsx';
import type { ExerciseState } from './useExercise.ts';

const roleOn = (fen: string, square: string) =>
  positionFromFen(fen).board.getRole('abcdefgh'.indexOf(square[0]!) + 8 * (Number(square[1]) - 1)) ?? 'piece';

const moves = (n: number, more = '') => `${n} ${more}${n === 1 ? 'move' : 'moves'}`;

const Moves = ({ line }: { line: GameLine }) => (
  <span className="sequence">
    {line.plies.map((p, i) => <Fragment key={i}><MoveName move={{ fen: fenAt(line, i), uci: p.uci, kind: 'best' }} /> </Fragment>)}
    <Say said={playIt(line.startFen, line.plies.map(({ uci }) => uci), 'best')} />
  </span>
);

/** The task, what happened, and what to do next. */
export function ExerciseCard({
  state,
  task,
  onAsk,
  after,
  by,
  about,
  slip,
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
  /** The move of the game, and what was wrong with it. Said once it is over. */
  slip?: Said | undefined;
}) {
  const { status, wrong, hint, next, exercise, line, side, alternative } = state;
  const over = status === 'solved' || status === 'revealed';
  const ready = status === 'your-turn' || status === 'wrong';
  const first: MoveRef = { fen: exercise.fen, uci: exercise.solution[0]!, kind: 'best' };
  const solution = extend(newLine(exercise.fen), exercise.solution.slice(0, answerLength(exercise)));
  const said = exercise.trick?.said ?? tells(exercise.fen, exercise.solution, exercise.lead);
  const what =
    about ? about
    : exercise.mateIn && exercise.mateIn > 1 ? <>It forces checkmate in {moves(exercise.mateIn)}: <Moves line={solution} /></>
    // The notation already says as much.
    : said.length && said[0] !== 'Gives check.' && said[0] !== 'It is checkmate.' ? <Say said={exercise.rule === 'best' ? inFull(said, exercise.fen, exercise.solution, 'best', exercise.lead) : said} />
    // One move that does nothing in particular: the moves after it show what it is for.
    : exercise.rule === 'best' ? <Say said={quietly(exercise.fen, exercise.solution)} />
    : null;
  const slow = status === 'wrong' && wrong!.why.slow;
  const mates = exercise.rule === 'mate' ? exercise.mateIn! : null;
  const took = Math.ceil(line.plies.length / 2);
  const card = useTask(`${exercise.id} ${over}`, `${status} ${hint}`);
  // A move that is still being looked at, or was wrong, does not count yet.
  const settled = line.plies.length - (status === 'checking' || (status === 'wrong' && line.plies.at(-1)?.uci === wrong!.uci) ? 1 : 0);
  return (
    <div className={`card exercise ${status === 'solved' ? 'good' : status === 'wrong' && !slow ? 'bad' : ''}`} aria-live="polite" ref={card}>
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
            <h3>{alternative ? 'That works too.' : by ? `Yes, that is what ${by} played.` : state.outcome === 'clean' ? 'Yes, that is it.' : state.outcome === 'helped' ? 'Found it.' : 'That is the move.'}</h3>
            <div>
              {alternative
                ? <>{by ? `${by} played` : exercise.rule === 'line' ? 'The idea here was' : 'Stockfish slightly prefers'} <MoveName move={first} />. {what}</>
                : <><p><Moves line={line} /></p>{(about || mates === null) && what}</>}
            </div>
          </>
        )
      ) : status === 'revealed' ? (
        <>
          <h3>{by ? `${by} played` : 'The answer is'} <MoveName move={first} />.</h3>
          <div>{what ?? (solution.plies.length > 1 ? 'Play it through once more, and look at what each move forces.' : 'Look at every square the king could go to, and what covers it.')}</div>
        </>
      ) : (
        <>
          <h3>{COLOR_NAME[side]} to move{status === 'checking' && <span className="dots" role="status" aria-label="Looking at your move"><i /><i /><i /></span>}</h3>
          {settled === 0 ? <div className="task">{task}</div> : <GoingOn state={state} settled={settled} />}
          {wrong && status === 'wrong' && (
            <p className="verdict">
              <MoveName move={{ fen: lastFenBefore(state), uci: wrong.uci, kind: 'played' }} />{' '}
              {slow ? `leads to checkmate too, but it takes ${moves(slow)}. Look for a quicker way.` : <Say said={whyNot(state)} />}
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
      {over && slip && <p className="own-slip"><Say said={slip} /></p>}
      <div className="row">
        {over ? (
          // Other buttons, not the same ones with other words: the keyboard would press one of them by accident.
          <Fragment key="over">
            {after}
            {onAsk && <button className="button" onClick={onAsk}><MessageCircleQuestion aria-hidden /> Why?</button>}
            {status === 'solved' && alternative && <button className="button" onClick={state.reveal}>Show the other one</button>}
            <button className="button" onClick={state.retry}><RotateCcw aria-hidden /> {status === 'revealed' ? 'Play it myself' : 'Again'}</button>
          </Fragment>
        ) : (
          <Fragment key="open">
            {/* It stays in its place while there is nothing to hint at, or the next button would slide under the mouse. */}
            <button className="button" onClick={state.giveHint} disabled={!ready || !next || hint === 2}>
              <Lightbulb aria-hidden /> {hint === 0 ? 'Hint' : 'Another hint'}
            </button>
            <button className="button" onClick={state.reveal} disabled={!ready}>Show me</button>
            {line.plies.length > 0 && ready && <button className="button" onClick={state.retry}><RotateCcw aria-hidden /> Start over</button>}
          </Fragment>
        )}
      </div>
      {over && <Finders fen={exercise.fen} uci={status === 'solved' ? line.plies[0]!.uci : first.uci} />}
    </div>
  );
}

/** After a right move the task has changed: what the move did, what the other side answered, and how much is left. */
function GoingOn({ state: { line, left, alternative, exercise, side }, settled }: { state: ExerciseState; settled: number }) {
  const { trick } = exercise;
  const right = left === null ? 'Right.' : alternative ? `That forces checkmate too, in ${moves(left, 'more ')}.` : `Right. Checkmate in ${moves(left, 'more ')}.`;
  // The other side has not answered yet, so there is time to look.
  if (settled % 2) return <p className="verdict">{right} {trick?.ply === settled - 1 && !alternative && <Say said={trick.said} />}</p>;
  const reply = line.plies[settled - 1]!;
  return <p className="verdict">{right} {COLOR_NAME[opposite(side)]} answered <MoveName move={{ fen: fenAt(line, settled - 1), uci: reply.uci, kind: 'threat' }} />. What now?</p>;
}

/** What is the matter with a wrong move: the answer to it, or else what it gives away. */
function whyNot(state: ExerciseState): Said {
  const { exercise, side, line } = state;
  const { uci, why } = state.wrong!;
  const fen = lastFenBefore(state);
  const own = uci === exercise.played && fen === line.startFen;
  const { tried, best } = why.scores ?? {};
  const seen = trouble(fen, uci, why.answer, why.mated, tried && leadOf(tried, opposite(side)));
  const right = fen === exercise.fen ? exercise.solution[0]! : state.next;
  const look = !right || isLoud(positionFromFen(fen), right) ? 'Look for checks, captures and attacks.' : 'The move to find is a quiet one. What does your opponent want, and which of your pieces could do more?';
  return sentences(
    own ? 'is what you played in the game.' : 'is not it.',
    seen.length ? seen
    : exercise.mateIn !== null && tried ? `${winChance(tried, side) >= 80 ? 'You would still be winning, but it does not force checkmate.' : 'It lets the checkmate go.'} Look at every check.`
    : tried && best ? `${compared(tried, best)} ${look}`
    : look,
  );
}

/** The wrong move may still be on the board; its name belongs to the position before it. */
function lastFenBefore(state: ExerciseState): string {
  const { line, wrong } = state;
  const last = line.plies.at(-1);
  if (last && last.uci === wrong?.uci) return line.plies.at(-2)?.fen ?? line.startFen;
  return lastFen(line);
}
