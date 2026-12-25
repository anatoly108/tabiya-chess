import { ArrowLeft, ArrowRight, Eye, Lightbulb, RotateCcw, SkipForward } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { fenAt, lastFen, moveLabel, moveNumber, sideAt } from '../chess/game.ts';
import { Answer } from '../coach/CoachPanel.tsx';
import type { Exercise } from '../practice/exercise.ts';
import { ExerciseStage } from '../practice/ExerciseStage.tsx';
import { useExercise } from '../practice/useExercise.ts';
import { useSettings } from '../state/settings.ts';
import { Board } from '../ui/Board.tsx';
import { Link, useKeys } from '../ui/bits.tsx';
import { MoveButton, usePointed } from '../ui/MoveName.tsx';
import { play, soundFor } from '../ui/sound.ts';
import { lastMoveAt, talkAbout } from '../ui/useWalk.ts';
import type { Show } from './show.ts';

/** The move of the game, another good one, or one that had to be looked for. */
type Found = 'same' | 'good' | 'missed';

/** The user finds the moves of one side, one after the other, and hears about each. */
export function Guess({ show, back, onWatch, end }: { show: Show; back: string; onWatch: (ply?: number) => void; /** Where to go after the result. */ end?: ReactNode }) {
  const { line, guess, hero, name, notes } = show;
  const recordLesson = useSettings((s) => s.recordLesson);
  const [index, setIndex] = useState(0);
  const [found, setFound] = useState<Found[]>([]);
  const ply = guess[index];

  // The moves before the first one to find go by quickly, so it is clear how it came about.
  const first = Math.max(0, guess[0]! - 1);
  const [run, setRun] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? first : 0));
  useEffect(() => {
    if (run >= first) return;
    const timer = setTimeout(() => {
      play(soundFor(line.plies[run]!.san));
      setRun(run + 1);
    }, run ? Math.min(450, 7000 / first) : 700);
    return () => clearTimeout(timer);
  }, [run, first, line]);
  const ready = run >= first;

  const exercise = useMemo(
    (): Exercise | null =>
      ready && ply !== undefined
        ? {
            id: `${show.id}:${ply}`,
            fen: fenAt(line, ply),
            lead: lastMoveAt(line, ply) ?? undefined,
            solution: line.plies.slice(ply, ply + 9).map((p) => p.uci),
            rule: 'best',
            mateIn: null,
          }
        : null,
    [ready, ply, show.id, line],
  );
  const state = useExercise(exercise, (outcome, other) => setFound((f) => Object.assign([...f], { [index]: outcome !== 'clean' ? 'missed' : other ? 'good' : 'same' })));

  const right = found.filter((f) => f !== 'missed').length;
  const next = () => {
    if (index + 1 === guess.length) recordLesson(show.id, right, guess.length);
    setIndex(index + 1);
  };
  const dots = (
    <div className="session-dots" aria-label={`Move ${Math.min(index + 1, guess.length)} of ${guess.length}`}>
      {guess.map((_, i) => <i key={i} className={i === index ? 'now' : found[i] ? (found[i] === 'missed' ? 'wrong' : 'right') : ''} />)}
    </div>
  );

  if (ply === undefined)
    return (
      <Result show={show} found={found} back={back} dots={dots} onWatch={onWatch} end={end} onAgain={() => { setFound([]); setIndex(0); }} />
    );

  const note = notes[ply];
  const before = notes[ply - 1];
  return (
    <ExerciseStage
      state={state}
      fen={fenAt(line, run)}
      lastMove={line.plies[run - 1]?.uci ?? null}
      waiting={
        <div className="card">
          <h3>How it began</h3>
          <p className="preview-line">
            {line.plies.slice(0, run).map((p, i) => (
              <span key={i} className="done">{sideAt(line, i) === 'white' && <i>{moveNumber(line, i)}.</i>}{p.san}</span>
            ))}
          </p>
          <div className="row"><button className="button" onClick={() => setRun(first)}><SkipForward aria-hidden /> Skip</button></div>
        </div>
      }
      side={hero}
      title={show.title}
      back={back}
      place={dots}
      task={
        <>
          {before && <Answer text={before} starts={[fenAt(line, ply), fenAt(line, ply - 1)]} />}
          <p>{index ? `What did ${name} play?` : `You are ${name} now. Find the move.`}</p>
        </>
      }
      by={name}
      about={note && <Answer text={note} starts={[fenAt(line, ply + 1), fenAt(line, ply)]} />}
      context={talkAbout(line, ply + 1, {
        user: hero,
        played: null,
        best: { line: line.plies.slice(ply, ply + 9).map((p) => p.uci), score: null },
        note: `This is a famous game, ${show.white} against ${show.black}, ${show.about}. The student is trying to find the moves of ${name}. "Best move" below is what ${name} played.`,
        question: `Why did ${name} play ${line.plies[ply]!.san}?`,
      })}
      onNext={next}
      after={<button className="button primary" onClick={next} autoFocus>{index + 1 === guess.length ? 'Finish' : 'Next move'} <ArrowRight aria-hidden /></button>}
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
  const { line, guess, hero, name, notes } = show;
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
          <p className="remember"><Lightbulb aria-hidden /><span>{show.lesson}</span></p>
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
                        <small>{(notes[ply] ?? '').split(/(?<=[.!?]) /)[0]}</small>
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
