import { Dumbbell, Lightbulb, Minus, Repeat, TrendingDown, TrendingUp } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { Color } from '../../shared/types.ts';
import { fenAfter, opposite, sanOf } from '../chess/core.ts';
import { LESSONS } from '../data/repertoire.ts';
import { ChessCom } from '../games/ChessCom.tsx';
import { leaveGame } from '../play/controller.ts';
import { bookKey, targetFor } from '../play/openings.ts';
import { deal, useBook } from '../play/SetupView.tsx';
import { usePlay } from '../play/store.ts';
import { useLibrary } from '../state/library.ts';
import { navigate } from '../state/router.ts';
import { useSettings } from '../state/settings.ts';
import { Link, dayWithin } from '../ui/bits.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { ADVICE, clockAdvice, lessonOf, openingAdvice, stageAdvice, times } from './advice.ts';
import { GameByGame, StageChart, StepChart } from './charts.tsx';
import { deckId, toAnswer, toFix } from './decks.ts';
import { isTheirs, type CauseId } from './facts.ts';
import { FEWEST, examplesOf, type Cause, type Opening, type Report, type Seen } from './report.ts';
import { gamesToRead, useReport } from './store.ts';

/** What the user's own games say about them, and what to do about it. */
export function YouPage() {
  const { loaded, games, queue } = useLibrary();
  const { report, read, progress, problem } = useReport();
  if (report) return <ReportPage report={report} />;
  if (!loaded || (!read && !problem)) {
    return (
      <div className="page finished" aria-busy="true">
        {progress && (
          <div className="rival-reading" role="status">
            <p>Reading your games, {progress.done} of {progress.total}</p>
            <span className="meter"><i style={{ width: `${(progress.done / progress.total) * 100}%` }} /></span>
          </div>
        )}
      </div>
    );
  }
  const ready = gamesToRead(games).length;
  return (
    <div className="page narrow">
      <header className="page-head"><h1>Your chess</h1></header>
      {problem ? (
        <p className="field-error" role="alert">{problem}</p>
      ) : (
        <>
          <p>
            This page shows what costs you the most in your own games, whether it gets better, and what to practise first.{' '}
            {queue.length > 0 ? `Your games are being analysed. It appears once ${FEWEST} of them are done.` : `It needs at least ${FEWEST} games you have played, ${ready ? `and there ${ready === 1 ? 'is one' : `are ${ready}`} so far` : 'and there are none yet'}.`}
          </p>
          {!queue.length && <ChessCom />}
          <div className="row"><Link to="/games" className="button">Your games</Link></div>
        </>
      )}
    </div>
  );
}

function ReportPage({ report }: { report: Report }) {
  const { games, causes, focus, next, stages } = report;
  const [picked, setPicked] = useState<CauseId | null>(null);
  const costs = useRef<HTMLDivElement>(null);
  const pick = (id: CauseId) => {
    setPicked(id);
    // On a phone the answer to the tap comes up below the list, out of sight.
    const detail = costs.current!.querySelector('.cause')!;
    if (detail.getBoundingClientRect().top > innerHeight * 0.6) detail.scrollIntoView({ behavior: 'smooth' });
  };
  const shown = causes.find(({ id }) => id === picked) ?? causes.find(({ id }) => id === focus) ?? causes[0];
  const lesson = lessonOf(report);
  const stage = stageAdvice(stages);
  const clock = clockAdvice(report);
  return (
    <div className="page you">
      <header className="page-head">
        <h1>Your chess</h1>
        <p>From your last {games.length} games</p>
      </header>
      <Numbers report={report} />

      {shown && (
        <section>
          <header>
            <h2>What costs you the most</h2>
            {lesson && <p>{lesson}</p>}
          </header>
          <div className="costs" ref={costs}>
            <ul className="cost-list">
              {causes.map(({ id, share }) => (
                <li key={id} className={id === 'other' ? 'rest' : undefined}>
                  <button aria-pressed={id === shown.id} onClick={() => pick(id)}>
                    <span>{ADVICE[id].name}{id === focus && <em>Work on this first</em>}</span>
                    <span className="cost"><i style={{ width: `${(share / Math.max(...causes.map((c) => c.share))) * 100}%` }} /><b>{Math.round(share * 100)}%</b></span>
                  </button>
                </li>
              ))}
            </ul>
            <Detail key={shown.id} cause={shown} report={report} />
          </div>
        </section>
      )}

      <div className="two">
        {next.steps.length > 0 && (
          <section>
            <header>
              <h2>What players rated {next.rating} do differently</h2>
              <small>The widest gap comes first.</small>
            </header>
            <div className="sheet"><StepChart next={next} /></div>
          </section>
        )}
        {stage && (
          <section>
            <header>
              <h2>When it goes wrong</h2>
              <small>Mistakes in 100 moves, by the number of the move.</small>
            </header>
            <div className="sheet">
              <StageChart stages={stages} worst={stage.worst} />
              <p>{stage.text}</p>
              {clock && <p>{clock}</p>}
            </div>
          </section>
        )}
      </div>

      <GameByGame games={games} />
      <Openings openings={report.openings} />
    </div>
  );
}

function Numbers({ report: { rating, accuracy, record, games } }: { report: Report }) {
  const since = dayWithin(games[0]!.playedOn);
  return (
    <div className="numbers">
      {rating && (
        <div>
          <span>Rating</span>
          <strong>{rating.now}</strong>
          <small>{rating.change ? `${Math.abs(rating.change)} ${rating.change > 0 ? 'up' : 'down'} since ${since}` : `The same as on ${since}`}</small>
        </div>
      )}
      {accuracy && (
        <div>
          <span>Accuracy</span>
          <strong>{Math.round(accuracy.now)}%</strong>
          <small>{accuracy.before === null ? 'on average' : `in your last ${accuracy.games} games, ${Math.round(accuracy.before)}% in the ${accuracy.games} before`}</small>
        </div>
      )}
      <div>
        <span>Won</span>
        <strong>{record.won}</strong>
        <small>{record.lost} lost{record.drawn > 0 && `, ${record.drawn} drawn`}</small>
      </div>
    </div>
  );
}

function Detail({ cause, report }: { cause: Cause; report: Report }) {
  const { id, slips, trend } = cause;
  const { name, about, ask, train } = ADVICE[id];
  const mistakes = useLibrary((s) => s.mistakes);
  const longest = useSettings((s) => s.settings.mateLimit);
  const examples = useMemo(() => examplesOf(cause), [cause]);
  const answers = toAnswer(report, id, longest).length;
  const fixes = toFix(report, id, mistakes, longest).length;
  const moved = slips.filter((slip) => slip.moved).length;
  return (
    <div className="sheet cause">
      <header>
        <h3>{name}</h3>
        <p>
          {about} {capital(times(slips.length))} in {report.games.length} games.
          {id === 'hang' && moved > 0 && moved < slips.length && ` ${capital(times(moved))} the piece had just moved there, ${times(slips.length - moved)} it already stood there.`}
        </p>
        {trend && <Trend {...trend} />}
      </header>
      <p className="remember"><Lightbulb aria-hidden /><span>Before you move, ask: {ask}</span></p>
      {examples.length > 0 && <div className="tiles">{examples.map((slip) => <Example key={`${slip.game.id} ${slip.ply}`} slip={slip} />)}</div>}
      <div className="row">
        {answers > 0 && <Link to={`/practice/${deckId({ way: 'answer', cause: id })}`} className="button primary"><Repeat aria-hidden /> Find their answer</Link>}
        {fixes > 0 && <Link to={`/practice/${deckId({ way: 'fix', cause: id })}`} className={`button${answers ? '' : ' primary'}`}><Dumbbell aria-hidden /> Find the better move</Link>}
        {train.map(({ to, name: label }) => <Link key={to} to={to} className="button">{label}</Link>)}
      </div>
    </div>
  );
}

const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);

function Trend({ games, now, before }: NonNullable<Cause['trend']>) {
  const Icon = now < before ? TrendingDown : now > before ? TrendingUp : Minus;
  return (
    <p className={`trend ${now < before ? 'good' : now > before ? 'bad' : ''}`}>
      <Icon aria-hidden />
      <span>{now < before ? 'Getting better' : now > before ? 'More often lately' : 'As often as before'}: {times(now)} in your last {games} games, {times(before)} in the {games} before.</span>
    </p>
  );
}

/** One moment from a game. Pointing at it plays what the opponent could do, or what would have been better. */
function Example({ slip }: { slip: Seen }) {
  const { cause, fen, uci, reply, better, mateIn, ply, game } = slip;
  const [played, setPlayed] = useState(false);
  const theirs = isTheirs(cause);
  const shown = theirs ? fenAfter(fen, [uci]) : fen;
  const move = theirs ? reply[0]! : better!;
  const name = sanOf(shown, move);
  return (
    <Link to={`/review/${game.id}?ply=${ply + 1}`} className="tile" onPointing={setPlayed}>
      <MiniBoard fen={shown} orientation={game.side} move={move} played={played} />
      <span>
        <strong>You played {sanOf(fen, uci)}</strong>
        <small className="tile-about">{theirs ? 'They could play' : mateIn ? 'There was' : 'Better was'} <b>{name}</b>{mateIn ? (mateIn === 1 ? ', checkmate' : `, checkmate in ${mateIn}`) : ''}</small>
        <small>{game.opponent}, move {fen.split(' ')[5]}</small>
      </span>
    </Link>
  );
}

const SIDES: Color[] = ['white', 'black'];

function Openings({ openings }: { openings: Opening[] }) {
  const [all, setAll] = useState(false);
  const FEW = 4;
  const bySide = SIDES.map((side) => ({ side, list: openings.filter((o) => o.side === side) })).filter(({ list }) => list.length);
  if (!bySide.length) return null;
  const more = bySide.some(({ list }) => list.length > FEW);
  return (
    <section>
      <header className="section-head">
        <div>
          <h2>Your openings</h2>
          <small>How the games ended, and your chances after ten moves.</small>
        </div>
        {more && <button className="text-link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `All ${openings.length}`}</button>}
      </header>
      <div className="two">
        {bySide.map(({ side, list }) => (
          <div key={side} className="sheet">
            <h3><span className={`disc ${side}`} /> As {side === 'white' ? 'White' : 'Black'}</h3>
            <ul className="own-openings">{(all ? list : list.slice(0, FEW)).map((opening) => <OpeningRow key={opening.name} opening={opening} />)}</ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function OpeningRow({ opening }: { opening: Opening }) {
  const { name, side, won, drawn, lost, afterTen } = opening;
  const book = useBook();
  const start = usePlay((s) => s.start);
  const advice = openingAdvice(opening);
  // The lessons in which the user plays this side, or else the plain line from the book.
  const lessons = LESSONS.filter((lesson) => lesson.bot === opposite(side) && lesson.book.some((family) => family.startsWith(name)));
  const keys = lessons.length ? lessons.map(({ id }) => id) : [bookKey(name)];
  const known = targetFor(keys[0]!, book) !== null;
  const practise = async () => {
    if (!(await leaveGame())) return;
    const setup = { ...useSettings.getState().settings.setup, color: side, openings: keys, guide: 'show' as const };
    start(setup, deal(setup, book).target);
    navigate('/');
  };
  return (
    <li>
      <span>
        <strong>{name}</strong>
        <small>
          {[`${won} won`, drawn ? `${drawn} drawn` : '', `${lost} lost`].filter(Boolean).join(', ')}
          {afterTen !== null && `, ${Math.round(afterTen)}% after ten moves`}
        </small>
        {advice && <small className="own-advice">{advice}</small>}
      </span>
      {known && <button className="button" onClick={() => void practise()}>Practise</button>}
    </li>
  );
}
