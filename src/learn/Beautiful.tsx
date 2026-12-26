import { ArrowRight, Check, Dumbbell, Lightbulb, Play, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Classic } from '../data/classics.ts';
import { COLOR_NAME, fenAfter, sanOf } from '../chess/core.ts';
import { Answer } from '../coach/CoachPanel.tsx';
import type { Exercise } from '../practice/exercise.ts';
import { ExerciseStage } from '../practice/ExerciseStage.tsx';
import { patternById } from '../practice/patterns.ts';
import { useExercise } from '../practice/useExercise.ts';
import { navigate } from '../state/router.ts';
import { useSettings, type LessonResult } from '../state/settings.ts';
import { Link } from '../ui/bits.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { Say } from '../ui/MoveName.tsx';
import { TOUCH } from '../ui/touch.ts';
import { talkAbout } from '../ui/useWalk.ts';
import { clueOf, momentOf, nextToFind, plyOf } from './classics.ts';
import { showClassic } from './show.ts';
import { useClassics } from './useClassics.ts';

const keyOf = (id: string) => `move:${id}`;
const foundIn = (lessons: Record<string, LessonResult>, classics: Classic[]) => classics.filter(({ id }) => lessons[keyOf(id)]?.right).length;

/** The way in from the other pages. */
export function BeautifulLink() {
  const classics = useClassics();
  const lessons = useSettings((s) => s.lessons);
  const found = classics ? foundIn(lessons, classics) : 0;
  return (
    <Link to="/learn/moves" className="solved-link">
      <Sparkles aria-hidden />
      <span>
        <strong>The most beautiful moves</strong>
        <small>{found ? `${found} of ${classics!.length} found` : 'One move from each famous game, the one people still talk about. Can you find it?'}</small>
      </span>
      <ArrowRight aria-hidden />
    </Link>
  );
}

/** All of them side by side. A move shows itself once it was found, or looked up. */
export function BeautifulPage() {
  const classics = useClassics();
  const lessons = useSettings((s) => s.lessons);
  if (!classics) return <div className="page" aria-busy="true" />;
  const found = foundIn(lessons, classics);
  const next = nextToFind(classics, ({ id }) => lessons[keyOf(id)]);
  const tried = classics.some(({ id }) => lessons[keyOf(id)]);
  return (
    <div className="page wide">
      <header className="page-head">
        <h1>The most beautiful moves</h1>
        <div className="row">
          {next && <Link to={`/learn/moves/${next.id}`} className="button primary"><Play aria-hidden /> {tried ? 'Go on' : 'Start'}</Link>}
          <Link to="/learn" className="button">All lessons</Link>
        </div>
      </header>
      <p className="hint">
        One move from each famous game. Look at the board, read the clue, and find it.{' '}
        {tried && `${found} of ${classics.length} found. `}
        {!TOUCH && (tried ? 'Point at a board to see its move again.' : 'After that, it shows itself when you point at its board.')}
      </p>
      <div className="tiles">{classics.map((classic) => <MoveTile key={classic.id} classic={classic} />)}</div>
    </div>
  );
}

function MoveTile({ classic }: { classic: Classic }) {
  const result = useSettings((s) => s.lessons[keyOf(classic.id)]);
  const [pointed, setPointed] = useState(false);
  const { fen, rest: [uci] } = useMemo(() => momentOf(classic), [classic]);
  const played = pointed && !!result;
  return (
    <Link to={`/learn/moves/${classic.id}`} className="tile" onPointing={setPointed}>
      <MiniBoard fen={fen} orientation={classic.hero} move={result ? uci : undefined} played={played} />
      <span>
        <strong>{classic.title}</strong>
        <small>{COLOR_NAME[classic.hero]} to move</small>
        <small>
          {played ? <b>{classic.key}{sanOf(fen, uci)}</b>
            : result ? <span className="tile-done">{result.right ? <><Check aria-hidden /> Found</> : 'Seen'}</span>
            : clueOf(classic)}
        </small>
      </span>
    </Link>
  );
}

/** One famous move to find. */
export function BeautifulMove({ id }: { id: string }) {
  const classics = useClassics();
  const classic = classics?.find((c) => c.id === id);
  if (!classics) return <div className="page" aria-busy="true" />;
  if (!classic)
    return (
      <div className="page finished">
        <h1>This move is not here</h1>
        <Link to="/learn/moves" className="button">All of them</Link>
      </div>
    );
  return <Find classics={classics} classic={classic} />;
}

function Find({ classics, classic }: { classics: Classic[]; classic: Classic }) {
  const { id, name, hero, notes, key: label, from, mate = null } = classic;
  const lessons = useSettings((s) => s.lessons);
  const record = useSettings((s) => s.recordLesson);
  const longest = useSettings((s) => s.settings.mateLimit);
  const { line, key, fen, lead, rest } = useMemo(() => momentOf(classic), [classic]);
  const exercise = useMemo((): Exercise => ({ id: keyOf(id), fen, lead, solution: rest, rule: mate && mate <= longest ? 'mate' : 'best', mateIn: mate }), [id, fen, lead, rest, mate, longest]);
  const state = useExercise(exercise, (outcome) => record(keyOf(id), outcome === 'shown' ? 0 : 1, 1));
  const context = useMemo(() => talkAbout(line, key + 1, { note: showClassic(classic).note, question: `Why did ${name} play ${line.plies[key]!.san}?` }), [line, key, classic, name]);
  const next = nextToFind(classics, (one) => lessons[keyOf(one.id)], id);
  const onwards = next ? `/learn/moves/${next.id}` : '/learn/moves';
  const over = state?.status === 'solved' || state?.status === 'revealed';
  const idea = classic.practise ? patternById(classic.practise) : null;
  return (
    <ExerciseStage
      state={state}
      fen={fen}
      side={hero}
      title={classic.title}
      back="/learn/moves"
      place={
        <div className="session-dots many" aria-label={`${foundIn(lessons, classics)} of ${classics.length} found`}>
          {classics.map((one) => <i key={one.id} className={one.id === id ? 'now' : lessons[keyOf(one.id)]?.right ? 'right' : ''} />)}
        </div>
      }
      task={
        <>
          <p>{clueOf(classic)}</p>
          <small>{classic.white} vs {classic.black}, {classic.place}, {classic.when}, move {parseInt(label)}</small>
        </>
      }
      by={name}
      about={<Answer text={notes[label]!} starts={[fenAfter(fen, rest.slice(0, 1)), fen]} />}
      context={context}
      onNext={() => navigate(onwards)}
      after={<Link className="button primary" to={onwards}>{next ? 'Next move' : 'All of them'} <ArrowRight aria-hidden /></Link>}
      extra={
        <>
          <p className="remember"><Lightbulb aria-hidden /><span><Say said={classic.lesson} /></span></p>
          {key + 1 < line.plies.length
            ? <Link className="text-link" to={`/learn/games/${id}?ply=${key + 1}&from=moves`}><Play aria-hidden />See how the game went on</Link>
            : <Link className="text-link" to={`/learn/games/${id}?ply=${plyOf(from)}&from=moves`}><Play aria-hidden />See how the game came to this</Link>}
          {idea && <Link className="text-link" to={`/practice/${idea.id}`}><Dumbbell aria-hidden />Practise this idea: {idea.name}</Link>}
        </>
      }
      foot={
        <>
          <Link className="button" to="/learn/moves">All of them</Link>
          {!over && next && <Link className="button" to={onwards}>Skip</Link>}
        </>
      }
    />
  );
}
