import { ArrowRight, Check, Dumbbell, Lightbulb } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { fenAfter, turnOf } from '../chess/core.ts';
import { MATES, MATE_GROUPS, type MatePattern } from '../data/mates.ts';
import type { Exercise } from '../practice/exercise.ts';
import { ExerciseStage } from '../practice/ExerciseStage.tsx';
import { loadPuzzles } from '../practice/patterns.ts';
import { useExercise } from '../practice/useExercise.ts';
import { navigate } from '../state/router.ts';
import { useSettings } from '../state/settings.ts';
import { Link } from '../ui/bits.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { Say } from '../ui/MoveName.tsx';
import { TOUCH } from '../ui/touch.ts';

/** How many puzzles there are for each pattern. */
function useCounts(): Record<string, number> {
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    let live = true;
    void loadPuzzles().then((all) => live && setCounts(Object.fromEntries(Object.entries(all).map(([id, list]) => [id, list.length]))));
    return () => {
      live = false;
    };
  }, []);
  return counts;
}

export function MatesPage() {
  return (
    <div className="page wide">
      <header className="page-head">
        <h1>Checkmates to know by sight</h1>
        <Link to="/learn" className="button">All lessons</Link>
      </header>
      <p className="hint">Strong players do not calculate these, they see them.{!TOUCH && ' Point at a board to see the last move.'}</p>
      {MATE_GROUPS.map(({ name, about, mates }) => (
        <section key={name}>
          <header>
            <h2>{name}</h2>
            <small>{about}</small>
          </header>
          <div className="tiles">{mates.map((mate) => <MateTile key={mate.id} mate={mate} />)}</div>
        </section>
      ))}
    </div>
  );
}

/** The bare pattern, one move before the end. */
export function MateTile({ mate }: { mate: MatePattern }) {
  const { fen, solution, id } = mate;
  const before = useMemo(() => fenAfter(fen, solution.slice(0, -1)), [fen, solution]);
  const [played, setPlayed] = useState(false);
  const seen = useSettings((s) => s.lessons[`mate:${id}`]);
  const solved = useSettings((s) => s.patterns[id]?.solved.length ?? 0);
  const total = useCounts()[id];
  return (
    <Link to={`/learn/mates/${id}`} className="tile" onPointing={setPlayed}>
      <MiniBoard fen={before} orientation={turnOf(fen)} move={solution.at(-1)} played={played} />
      <span>
        <strong>{mate.name}</strong>
        <small className="tile-about">{mate.idea}</small>
        {seen && <small className="tile-done"><Check aria-hidden /> {solved && total ? `${solved} of ${total} found in real games` : 'Seen'}</small>}
      </span>
    </Link>
  );
}

/** One pattern: play the bare example, see why it is mate, then look for it in real games. */
export function MatePage({ id }: { id: string }) {
  const index = MATES.findIndex((m) => m.id === id);
  const mate = MATES[index];
  const recordLesson = useSettings((s) => s.recordLesson);
  const exercise = useMemo(
    (): Exercise | null => (mate ? { id: `mate:${id}`, fen: mate.fen, solution: mate.solution, rule: 'mate', mateIn: (mate.solution.length + 1) / 2 } : null),
    [mate, id],
  );
  const state = useExercise(exercise, () => recordLesson(`mate:${id}`, 1, 1));
  if (!mate)
    return (
      <div className="page finished">
        <h1>This checkmate is not here</h1>
        <Link to="/learn/mates" className="button">All checkmates</Link>
      </div>
    );
  const next = MATES[(index + 1) % MATES.length]!;
  const practise = `/practice/${id}`;
  return (
    <ExerciseStage
      state={state}
      fen={mate.fen}
      side={turnOf(mate.fen)}
      title={mate.name}
      back="/learn/mates"
      place={null}
      task={<><p><Say said={mate.idea} /></p><p>{mate.solution.length > 1 ? 'Checkmate in two moves.' : 'Checkmate in one move.'}</p></>}
      about={<p><Say said={mate.idea} /></p>}
      context={{
        fen: mate.fen,
        history: [],
        previous: null,
        user: turnOf(mate.fen),
        opening: null,
        played: null,
        best: { line: mate.solution, score: null },
        note: `This is a bare example of a checkmate pattern called "${mate.name}". ${mate.idea}`,
        question: `How do I spot “${mate.name}” in my own games?`,
      }}
      onNext={() => navigate(practise)}
      after={<Link className="button primary" to={practise}><Dumbbell aria-hidden /> Find it in real games</Link>}
      explain
      extra={<p className="remember"><Lightbulb aria-hidden /><span><Say said={mate.remember} /></span></p>}
      foot={<Link className="button" to={`/learn/mates/${next.id}`}>Next: {next.name} <ArrowRight aria-hidden /></Link>}
    />
  );
}
