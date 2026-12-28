import { ArrowLeft, ArrowRight, Eye, Lightbulb, RotateCcw, SkipForward } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { fenAt, lastFen, lastMoveAt, moveLabel, sideAt } from '../chess/game.ts';
import { Answer } from '../coach/CoachPanel.tsx';
import type { Exercise } from '../practice/exercise.ts';
import { ExerciseStage } from '../practice/ExerciseStage.tsx';
import { leftovers } from '../practice/leftovers.ts';
import { useExercise, type Ended } from '../practice/useExercise.ts';
import { pointing } from '../review/explain.ts';
import { useSettings } from '../state/settings.ts';
import { Board } from '../ui/Board.tsx';
import { Link, useKeys } from '../ui/bits.tsx';
import { MoveButton, Say, usePointed } from '../ui/MoveName.tsx';
import { play, soundFor } from '../ui/sound.ts';
import { byFinger } from '../ui/touch.ts';
import { talkAbout } from '../ui/useWalk.ts';
import { inShort, type Show } from './show.ts';

/** The move of the game, another good one, or one that had to be looked for. */
type Found = 'same' | 'good' | 'missed';

/** Marks the address of a result, so that coming back to it does not start all over. */
export const DONE = 'done';
/** The last result of each game. */
const results = leftovers<Found[]>('tabiya-found', 24 * 3_600_000);
/** How far the user is with a game. After the phone has closed the app it goes on there. Whoever leaves the page begins anew. */
const going = leftovers<{ found: Found[]; index: number; /** How the move on the board ended. */ ended: Ended | null; slipped: boolean }>('tabiya-guess');

/** The user finds the moves of one side, one after the other, and hears about each. */
export function Guess({
  show: latest,
  done = false,
  onDone,
  back,
  onWatch,
  end,
}: {
  show: Show;
  /** The result has been reached before, and is to be seen again. */
  done?: boolean;
  onDone: () => void;
  back: string;
  onWatch: (ply?: number) => void;
  /** Where to go after the result. */
  end?: ReactNode;
}) {
  // New moves of a game that is still being played wait until this is over.
  const [show] = useState(latest);
  const { line, guess, hero, name, notes, effect } = show;
  const recordLesson = useSettings((s) => s.recordLesson);
  const [left] = useState(() => (done ? null : going.left(show.id)));
  /** What is known already about the move to find now, from before the app was closed. */
  const [before, setBefore] = useState(left);
  const [found, setFound] = useState<Found[]>(() => (done ? results.left(show.id) : left?.found) ?? []);
  const [index, setIndex] = useState(left?.index ?? found.length);
  const [ended, setEnded] = useState(left?.ended ?? null);
  const ply = guess[index];

  // The moves before the next one to find go by quickly, so it is clear how it came about.
  const until = ply === undefined ? 0 : Math.max(0, ply - 1);
  const [from, setFrom] = useState(left?.index ? guess[left.index - 1]! + 1 : 0);
  const [run, setRun] = useState(ended ? until : from);
  const still = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const ready = still || run >= until;
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => {
      play(soundFor(line.plies[run]!.san));
      setRun(run + 1);
    }, run > from ? Math.min(450, 7000 / (until - from)) : 700);
    return () => clearTimeout(timer);
  }, [run, from, until, ready, line]);

  const exercise = useMemo(
    (): Exercise | null =>
      ready && ply !== undefined
        ? {
            id: `${show.id}:${ply}`,
            fen: fenAt(line, ply),
            lead: lastMoveAt(line, ply) ?? undefined,
            solution: [line.plies[ply]!.uci],
            rule: 'best',
            mateIn: null,
          }
        : null,
    [ready, ply, show.id, line],
  );
  const state = useExercise(
    exercise,
    (outcome, other, how) => {
      setFound((f) => (f[index] ? f : Object.assign([...f], { [index]: outcome !== 'clean' ? 'missed' : other ? 'good' : 'same' })));
      setEnded(how);
    },
    { ended: before?.ended, slipped: before?.slipped === true },
  );
  const slipped = state ? state.outcome !== 'clean' : before?.slipped === true;
  useEffect(() => going.keep(show.id, ply === undefined ? null : { found, index, ended, slipped }), [show.id, ply, found, index, ended, slipped]);
  useEffect(() => () => going.keep(show.id, null), [show.id]);

  const right = found.filter((f) => f !== 'missed').length;
  const next = () => {
    if (index + 1 === guess.length) {
      recordLesson(show.id, right, guess.length);
      results.keep(show.id, found);
      onDone();
    }
    setBefore(null);
    setEnded(null);
    setIndex(index + 1);
    setFrom(ply! + 1);
    setRun(ply! + 1);
  };
  const dots = (
    <div className="session-dots" aria-label={`Move ${Math.min(index + 1, guess.length)} of ${guess.length}`}>
      {guess.map((_, i) => <i key={i} className={i === index ? 'now' : found[i] ? (found[i] === 'missed' ? 'wrong' : 'right') : ''} />)}
    </div>
  );

  if (ply === undefined)
    return (
      <Result show={show} found={found} back={back} dots={dots} onWatch={onWatch} end={end} onAgain={() => { setFound([]); setIndex(0); setFrom(0); setRun(0); }} />
    );

  const note = notes[ply];
  const earlier = notes[ply - 1];
  const does = note ? [] : pointing(fenAt(line, ply), line.plies[ply]!.uci, effect(ply));
  return (
    <ExerciseStage
      state={state}
      fen={fenAt(line, still ? until : run)}
      lastMove={line.plies[(still ? until : run) - 1]?.uci ?? null}
      waiting={
        <div className="card">
          <h3>{from ? 'And so it went on' : 'How it began'}</h3>
          <p className="preview-line">
            {line.plies.slice(from, run).map((p, i) => (
              <span key={i} className="done">{(sideAt(line, from + i) === 'white' || !i) && <i>{moveLabel(line, from + i)}</i>}{p.san}</span>
            ))}
          </p>
          <div className="row"><button className="button" onClick={() => setRun(until)}><SkipForward aria-hidden /> Skip</button></div>
        </div>
      }
      side={hero}
      title={show.title}
      back={back}
      place={dots}
      task={
        <>
          {earlier && <Answer text={earlier} starts={[fenAt(line, ply), fenAt(line, ply - 1)]} />}
          <p>{index ? `What did ${name} play?` : `You are ${name} now. Find the move.`}</p>
        </>
      }
      by={name}
      about={note ? <Answer text={note} starts={[fenAt(line, ply + 1), fenAt(line, ply)]} /> : does.length > 0 && <Say said={does} />}
      context={talkAbout(line, ply + 1, {
        user: hero,
        played: null,
        best: { line: line.plies.slice(ply, ply + 9).map((p) => p.uci), score: null },
        note: `${show.note} Now the student is trying to find the moves of ${name}. "Best move" below is what ${name} played.`,
        question: `Why did ${name} play ${line.plies[ply]!.san}?`,
      })}
      onNext={next}
      after={<button className="button primary" onClick={next} autoFocus={!byFinger()}>{index + 1 === guess.length ? 'Finish' : 'Next move'} <ArrowRight aria-hidden /></button>}
    />
  );
}

/** How it went, the lesson, and another look at the moves that were not found. */
function Result({
  show,
  found,
  back,
  dots,
  onWatch,
  onAgain,
  end,
}: {
  show: Show;
  found: Found[];
  back: string;
  dots: ReactNode;
  onWatch: (ply?: number) => void;
  onAgain: () => void;
  end?: ReactNode;
}) {
  const { line, guess, hero, name } = show;
  const pointed = usePointed((s) => s.move);
  const same = found.filter((f) => f === 'same').length;
  const good = found.filter((f) => f === 'good').length;
  const missed = guess.filter((_, i) => found[i] === 'missed');
  useKeys((event) => event.key === 'ArrowLeft' && onWatch(line.plies.length - 1));
  return (
    <div className="stage">
      <section className="table">
        <div className="table-in alone">
          <Board
            fen={pointed?.after ?? lastFen(line)}
            orientation={hero}
            lastMove={pointed?.uci ?? line.plies.at(-1)!.uci}
            shapes={pointed ? [{ from: pointed.uci.slice(0, 2), to: pointed.uci.slice(2, 4), kind: pointed.kind }] : []}
          />
        </div>
      </section>
      <aside className="panel">
        <header className="panel-head">
          <Link to={back} className="icon-button"><ArrowLeft aria-label="Back" /></Link>
          <h1>{show.title}</h1>
        </header>
        {dots}
        <div className="panel-scroll">
          <div className={`card result${missed.length ? '' : ' won'}`}>
            <h2>{same + good} of {guess.length}</h2>
            <p>
              {!missed.length && !good
                ? `Every single move as ${name} played it.`
                : `${same ? `${same === 1 ? 'One move' : `${same} moves`} as ${name} played ${same === 1 ? 'it' : 'them'}` : `None as ${name} played it`}${good ? `, ${good} more just as good` : ''}.`}
            </p>
          </div>
          <p className="remember"><Lightbulb aria-hidden /><span><Say said={show.lesson} /></span></p>
          {missed.length > 0 && (
            <section>
              <h2>Worth another look</h2>
              <ul className="moments">
                {missed.map((ply) => (
                  <li key={ply}>
                    <MoveButton move={{ fen: fenAt(line, ply), uci: line.plies[ply]!.uci, kind: 'best' }} onClick={() => onWatch(ply + 1)}>
                      <Eye aria-hidden />
                      <span>
                        <strong>{moveLabel(line, ply)}{line.plies[ply]!.san}</strong>
                        <small>{inShort(show, ply)}</small>
                      </span>
                    </MoveButton>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="row">
            {end}
            <button className="button" onClick={onAgain}><RotateCcw aria-hidden /> Again</button>
            <button className="button" onClick={() => onWatch()}><Eye aria-hidden /> Watch the game</button>
          </div>
        </div>
      </aside>
    </div>
  );
}
