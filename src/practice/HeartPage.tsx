// Openings by heart: the first moves from memory, line by line.
import { ArrowLeft, ArrowRight, Check, Eye, Grid3x3, Lightbulb, Repeat, Swords, Trash2, Trophy, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { walked, type FreeBoard } from '../board/lines.ts';
import { TryOut } from '../board/TryOut.tsx';
import { COLOR_NAME, fenAfter, opposite, sanOf } from '../chess/core.ts';
import { epds, extend, fenAt, lastFen, lastMoveAt, makePly, moveLabel, newLine, sideAt, type GameLine } from '../chess/game.ts';
import { LESSONS, lessonById, noteFor, type Lesson } from '../data/repertoire.ts';
import { liveEngine } from '../engine/browser.ts';
import { PHONE } from '../phone/here.ts';
import { useBook } from '../play/SetupView.tsx';
import { PlayOn } from '../rivals/PlayOn.tsx';
import { sentences, trouble } from '../review/explain.ts';
import { compared, leadOf, mateFor, toWhite, winChance } from '../review/score.ts';
import { useLibrary } from '../state/library.ts';
import { comesBack, inDays, type OpeningProgress } from '../state/recall.ts';
import { navigate } from '../state/router.ts';
import { useSettings } from '../state/settings.ts';
import { Board, type Shape } from '../ui/Board.tsx';
import { Link, ask, dayWithin, useClock, useKeys } from '../ui/bits.tsx';
import { Glyph, LABELS, isError } from '../ui/labels.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { MoveButton, MoveName, Say, usePointed, type Said } from '../ui/MoveName.tsx';
import { play, soundFor } from '../ui/sound.ts';
import { byFinger, keepInPanel } from '../ui/touch.ts';
import { count } from '../words.ts';
import { familyOf } from '../you/report.ts';
import { useReport } from '../you/store.ts';
import { CleanRuns } from './CleanRuns.tsx';
import { SITTING, dueNow, keepSitting, learning, leftSitting, lineOf, otherLesson, sideOf, whereLeft, worthLearning, type At, type Left, type Run } from './heart.ts';
import { GoingOn, Plans } from './Plans.tsx';

const SIDES = ['white', 'black'] as const;

export function HeartPage({ id }: { id: string | null }) {
  const loaded = useLibrary((s) => s.loaded);
  const lesson = id === null || id === 'now' ? undefined : lessonById(id);
  if (!loaded) return <div className="page" aria-busy="true" />;
  return lesson ? <Sitting key={lesson.id} page={lesson.id} first={[lesson]} /> : id === 'now' ? <Due /> : <Lines />;
}

/** Everything that is due, as it was when the page was opened, or what was left of it when the phone closed the app. */
function Due() {
  const [due] = useState(() => dueNow(useSettings.getState().openings, Date.now()).slice(0, SITTING));
  const [left] = useState(() => leftSitting('now') !== null);
  return due.length || left ? <Sitting page="now" first={due} /> : <Lines />;
}

// ---- All lines -----------------------------------------------------------------------------------

function Lines() {
  useClock();
  const openings = useSettings((s) => s.openings);
  const [all, setAll] = useState(false);
  const known = learning(openings);
  const due = dueNow(openings, Date.now()).length;
  const next = known.find(({ back }) => back > Date.now());
  return (
    <div className="page wide">
      <header className="page-head">
        <h1>Openings by heart</h1>
        <Link to="/practice" className="button">All practice</Link>
      </header>
      <p className="hint">Learn the first moves with a reason for each of them, then play them from memory. Every line comes back a little before you would forget it.</p>

      {known.length > 0 && (
        <section>
          <header className="section-head">
            <div>
              <h2>Your lines</h2>
              <small>{due ? `${count(due, 'line is', 'lines are')} due.${due > SITTING ? ` ${SITTING} are enough for one sitting.` : ''}` : next ? `Nothing is due. The next one comes back ${inDays(next.back, Date.now())}.` : ''}</small>
            </div>
            {due > 0 && <GoThrough due={due} />}
          </header>
          <div className="tiles">{known.map(({ lesson }) => <LineTile key={lesson.id} lesson={lesson} removable />)}</div>
        </section>
      )}

      <Next />

      <section>
        <header className="section-head">
          <div>
            <h2>All openings</h2>
            <small>{LESSONS.length} lines, for both sides of the board.</small>
          </div>
          <button className="button" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Hide them' : 'Show them'}</button>
        </header>
        {all && SIDES.map((side) => (
          <div key={side} className="lines-of">
            <h3><span className={`disc ${side}`} /> You play {COLOR_NAME[side]}</h3>
            <div className="tiles">{LESSONS.filter((lesson) => sideOf(lesson) === side).map((lesson) => <LineTile key={lesson.id} lesson={lesson} />)}</div>
          </div>
        ))}
      </section>
    </div>
  );
}

const GoThrough = ({ due }: { due: number }) => (
  <Link to="/practice/openings/now" className="button primary"><Repeat aria-hidden /> Go through {due > SITTING ? `${SITTING} of them` : due === 1 ? 'it' : 'them'}</Link>
);

/** Lines the user has not learned yet, chosen by what comes up in their games. */
function Next() {
  const openings = useSettings((s) => s.openings);
  const library = useLibrary((s) => s.games);
  const choice = useMemo(() => SIDES.map((side) => ({ side, list: worthLearning(library, openings, side).slice(0, 3) })), [library, openings]);
  return (
    <section>
      <header>
        <h2>Worth learning next</h2>
        <small>{choice.some(({ list }) => list.some(({ met }) => met)) ? 'What you meet most in your own games.' : 'What everybody meets sooner or later.'}</small>
      </header>
      <div className="next-lines">
        {choice.map(({ side, list }) => (
          <div key={side} className="lines-of">
            <h3><span className={`disc ${side}`} /> You play {COLOR_NAME[side]}</h3>
            <div className="tiles">{list.map(({ lesson, met }) => <LineTile key={lesson.id} lesson={lesson} met={met} />)}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

const whenBack = (progress: OpeningProgress) => {
  const back = comesBack(progress);
  return back <= Date.now() ? 'Due now' : `Comes back ${inDays(back, Date.now())}`;
};

/** The position a line leads to, and how well it is known. */
function LineTile({ lesson, met = 0, removable = false }: { lesson: Lesson; met?: number; removable?: boolean }) {
  const progress = useSettings((s) => s.openings[lesson.id]);
  const forget = useSettings((s) => s.forgetOpening);
  const line = lineOf(lesson);
  return (
    <div className="line-tile">
      <Link to={`/practice/openings/${lesson.id}`} className="tile">
        <MiniBoard fen={lastFen(line)} orientation={sideOf(lesson)} />
        <span>
          <strong>{lesson.name}</strong>
          <small>{progress ? `You play ${COLOR_NAME[sideOf(lesson)]}` : lesson.about}</small>
          {progress ? (
            <small className="line-known">
              <CleanRuns clean={progress.clean} />
              {whenBack(progress)}
            </small>
          ) : met > 0 ? (
            <small className="line-met">In {count(met, 'game')} of yours</small>
          ) : null}
        </span>
      </Link>
      {removable && (
        <button
          className="icon-button"
          aria-label={`Stop learning ${lesson.name}`}
          title="Stop learning this line"
          onClick={async () => {
            if (await ask({ title: `Stop learning ${lesson.name}?`, text: 'It does not come back any more. You can start again whenever you like.', yes: 'Stop', no: 'Keep it' })) forget(lesson.id);
          }}
        >
          <Trash2 />
        </button>
      )}
    </div>
  );
}

// ---- Going through lines ---------------------------------------------------------------------------

const BEGIN: At = { step: 0, clean: true };

function Sitting({ page, first }: { page: string; first: Lesson[] }) {
  const known = useSettings((s) => s.openings);
  const record = useSettings((s) => s.recordOpening);
  const [left] = useState(() => leftSitting(page));
  // A new line is shown once, and then asked right away.
  const [runs, setRuns] = useState<Run[]>(
    () => left?.runs ?? first.flatMap((lesson): Run[] => [...(known[lesson.id]?.runs ? [] : [{ lesson, taught: true, clean: null }]), { lesson, taught: false, clean: null }]),
  );
  const [index, setIndex] = useState(left?.index ?? 0);
  const [at, setAt] = useState(left?.at ?? BEGIN);
  const run = runs[index];
  const going = run !== undefined;
  useEffect(() => keepSitting(page, going ? { runs, index, at } : null), [page, going, runs, index, at]);
  useEffect(() => () => keepSitting(page, null), [page]);
  if (!run) return <Finished runs={runs.filter(({ taught }) => !taught)} />;
  const { lesson } = run;
  const done = (clean: boolean) => {
    if (run.clean !== null) return;
    record(lesson.id, run.taught ? null : clean);
    const now = runs.map((one, i) => (i === index ? { ...one, clean: run.taught || clean } : one));
    // What went wrong comes up once more at the end.
    const again = !run.taught && !clean && !now.slice(index + 1).some((one) => one.lesson === lesson);
    setRuns(again ? [...now, { lesson, taught: false, clean: null }] : now);
  };
  const last = index + 1 === runs.length;
  return (
    <LineRun
      key={`${index} ${run.taught}`}
      lesson={lesson}
      taught={run.taught}
      at={at}
      onAt={setAt}
      place={
        <div className="session-dots" aria-label={`Line ${index + 1} of ${runs.length}`}>
          {runs.map(({ clean }, i) => <i key={i} className={i === index ? 'now' : clean === null ? '' : clean ? 'right' : 'wrong'} />)}
        </div>
      }
      onDone={done}
      onTeach={() => {
        setRuns([...runs.slice(0, index), { lesson, taught: true, clean: null }, ...runs.slice(index)]);
        setAt(BEGIN);
      }}
      onNext={() => {
        setIndex(index + 1);
        setAt(BEGIN);
      }}
      next={run.taught ? 'Now from memory' : last ? 'Finish' : runs[index + 1]!.lesson === lesson ? 'Once more' : 'Next line'}
    />
  );
}

/** Long enough to see what the move did. */
const REPLY = 700;

type Tried = { uci: string; after: string; back: boolean; said: Said; /** It does harm, and is not only another plan. */ bad: boolean };

/** One line on the board. The other side answers by itself. */
function LineRun({
  lesson,
  taught,
  at: { step, clean },
  onAt,
  place,
  onDone,
  onTeach,
  onNext,
  next,
}: {
  lesson: Lesson;
  taught: boolean;
  at: At;
  onAt: Dispatch<SetStateAction<At>>;
  place: ReactNode;
  onDone: (clean: boolean) => void;
  /** Shows the line first, before it is asked. */
  onTeach: () => void;
  onNext: () => void;
  next: string;
}) {
  const line = lineOf(lesson);
  const side = sideOf(lesson);
  const book = useBook();
  const [help, setHelp] = useState<0 | 1 | 2>(taught ? 2 : 0);
  const [tried, setTried] = useState<Tried | null>(null);
  /** Other moves that are being tried, once it is over. */
  const [trying, setTrying] = useState<FreeBoard | null>(null);
  /** What was tried before, for when the user comes back to it. */
  const [kept, setKept] = useState<FreeBoard | null>(null);
  const [playingOn, setPlayingOn] = useState(false);
  const pointed = usePointed((s) => s.move);
  const over = step === line.plies.length;
  const [wasOver] = useState(over);
  const mine = !over && sideAt(line, step) === side;
  const fen = fenAt(line, step);
  const wanted = mine ? line.plies[step]! : null;
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  const slip = () => onAt((at) => ({ ...at, clean: false }));
  const go = () => {
    play(soundFor(line.plies[step]!.san));
    onAt((at) => ({ ...at, step: step + 1 }));
    setTried(null);
    setHelp(taught ? 2 : 0);
  };
  /** The answer waits while something else is on the board, or nobody would see it. */
  const away = pointed !== null;
  useEffect(() => {
    if (over || mine || away) return;
    const timer = setTimeout(go, REPLY);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new position starts the clock, not every new drawing
  }, [step, over, mine, away]);
  useEffect(() => {
    if (!over) return;
    if (!wasOver) play('right');
    done.current(clean);
  }, [over, wasOver, clean]);
  // On a phone on its side what is said about a move would push the buttons out of sight.
  const buttons = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!over) keepInPanel(buttons.current);
  }, [over, step, help, tried]);
  useKeys((event) => {
    if (event.key === 'Enter' && over && !trying && !playingOn && !(event.target as HTMLElement).closest('button, a')) onNext();
  });

  const move = (uci: string) => {
    const made = wanted && makePly(fen, uci);
    if (!made) return;
    if (made.uci === wanted.uci) return go();
    play(soundFor(made.san));
    const it = { fen, uci: made.uci, kind: 'played' as const };
    const other = otherLesson(lesson, step, made.san);
    // Another opening is no mistake, only another plan.
    if (!other && !taught) {
      slip();
      play('wrong');
    }
    const named = book?.nameOf(epds(extend({ ...line, plies: line.plies.slice(0, step) }, [made.uci])));
    const name = named && named.ply === step + 1 ? named.name : null;
    const what: Said = other ? [it, ` is fine too: it begins another opening, ${other.name}. This line goes on with a different move.`]
      : name && name !== lesson.name ? [it, familyOf(name) === familyOf(lesson.book[0]!) ? ` leads to another variation of this opening: ${name}.` : ` belongs to another opening: ${name}.`]
      : [it, ' is not the move of this line.'];
    const now: Tried = { uci: made.uci, after: made.fen, back: false, said: what, bad: false };
    setTried(now);
    // It stays on the board long enough to be seen.
    setTimeout(() => setTried((t) => (t === now || t?.after === now.after ? { ...t, back: true } : t)), 650);
    if (!other)
      void harm(fen, made.uci).then((found) => found && setTried((t) => (t?.after === now.after ? { ...t, said: sentences(what, found.said), bad: found.bad } : t)));
  };

  const facts = useReport().games;
  const left = useMemo(() => (over && !taught ? whereLeft(lesson, facts) : []), [over, taught, lesson, facts]);

  const shapes: Shape[] = pointed ? [{ from: pointed.uci.slice(0, 2), to: pointed.uci.slice(2, 4), kind: pointed.kind }]
    : wanted && help && (!tried || tried.back) ? [{ from: wanted.uci.slice(0, 2), ...(help === 2 ? { to: wanted.uci.slice(2, 4) } : {}), kind: taught ? 'best' : 'hint' }]
    : [];
  const shown = tried && !tried.back ? tried : null;
  if (trying) {
    const leave = (board: FreeBoard) => {
      setKept(board);
      setTrying(null);
    };
    return <TryOut from={trying} side={side} about={lesson.name} onBack={leave} />;
  }
  const board = kept ?? { line, ply: step, others: [] };
  return (
    <div className="stage">
      <section className="table">
        <div className="table-in alone">
          <Board
            fen={pointed ? pointed.after : shown ? shown.after : fen}
            orientation={side}
            lastMove={pointed ? pointed.uci : shown ? shown.uci : (line.plies[step - 1]?.uci ?? null)}
            movable={pointed || shown ? null : over ? 'both' : wanted ? side : null}
            onMove={(uci) => (over ? setTrying(walked(board, [...line.plies.map((p) => p.uci), uci])) : move(uci))}
            shapes={shapes}
          />
        </div>
      </section>
      <aside className="panel">
        <header className="panel-head">
          <Link to="/practice/openings" className="icon-button"><ArrowLeft aria-label="Back" /></Link>
          <h1>{lesson.name}</h1>
        </header>
        {place}
        <div className="panel-scroll">
          <div className={`card lesson ${over ? 'good' : tried?.bad && !taught ? 'bad' : ''}`} aria-live="polite">
            {over ? (
              <Over lesson={lesson} taught={taught} clean={clean} />
            ) : (
              <>
                {taught && step < 2 && <Plans lesson={lesson} />}
                {!taught && step > 1 && mine && <Note line={line} ply={step - 2} />}
                {step > 0 && <Note line={line} ply={step - 1} />}
                {!step && !wanted && <p className="their-move">You play Black. White begins.</p>}
                {wanted && (
                  <p className="your-move">
                    {help === 2 ? <><MoveName move={{ fen, uci: wanted.uci, kind: 'best' }} /> <Say said={noteAt(line, step)} /></>
                      : help === 1 ? <Say said={`Look at the piece on ${wanted.uci.slice(0, 2)}.`} />
                      : step < 2 ? `You play ${COLOR_NAME[side]}. What is your first move?`
                      : 'Your move. What comes next?'}
                  </p>
                )}
                {tried && <p className="verdict"><Say said={tried.said} /></p>}
              </>
            )}
            <div className="row" ref={buttons}>
              {over ? (
                <>
                  <button className="button primary" onClick={onNext} autoFocus={!byFinger()}>{next} <ArrowRight aria-hidden /></button>
                  {!taught && !PHONE && <button className="button" onClick={() => setPlayingOn(true)}><Swords aria-hidden /> Play on from here</button>}
                </>
              ) : (
                !taught && (
                  <>
                    <button className="button" disabled={!wanted || help === 2} onClick={() => { slip(); setHelp(help === 0 ? 1 : 2); }}>
                      <Lightbulb aria-hidden /> {help === 0 ? 'Hint' : 'Show me'}
                    </button>
                    {step < 2 && <button className="button" onClick={onTeach}><Eye aria-hidden /> Show me the line first</button>}
                    {step > 1 && <button className="button" onClick={onNext}>Skip</button>}
                  </>
                )
              )}
            </div>
          </div>
          {step > 0 && <Sofar line={line} step={step} />}
          {over && !taught && left.length > 0 && <InYourGames lesson={lesson} left={left} />}
          {over && <button className="text-link" onClick={() => setTrying(board)}><Grid3x3 aria-hidden />Try other moves</button>}
        </div>
      </aside>
      {playingOn && <PlayOn from={line} color={side} opponent={null} onClose={() => setPlayingOn(false)} />}
    </div>
  );
}

/** What the other side can do about a move that is not in the line, or that it is not so bad. */
async function harm(fen: string, uci: string): Promise<Pick<Tried, 'said' | 'bad'> | null> {
  const after = makePly(fen, uci)!.fen;
  const side = sideAt(newLine(fen), 0);
  const limit = { nodes: 250_000 };
  const [then, before] = await Promise.all([liveEngine.search({ fen: after, limit }), liveEngine.search({ fen, limit })]);
  if (!then.lines[0] || !before.lines[0]) return null;
  const was = toWhite(before.lines[0].score, side);
  const score = toWhite(then.lines[0].score, opposite(side));
  if (winChance(was, side) - winChance(score, side) < 5) return { said: ['It is playable, but this line goes on with another one.'], bad: false };
  const { pv } = then.lines[0];
  // A pawn that is won back much later was still there to be taken.
  const why = [trouble(fen, uci, pv, mateFor(score, opposite(side)), leadOf(score, opposite(side))), trouble(fen, uci, pv.slice(0, 1), null)];
  return { said: why.find((said) => said.length) ?? [compared(score, was)], bad: true };
}

const noteAt = (line: GameLine, ply: number): Said => [noteFor(line.plies.slice(0, ply + 1).map(({ san }) => san)) ?? ''];

const Note = ({ line, ply }: { line: GameLine; ply: number }) => (
  <p className="their-move"><MoveName move={{ ...lastMoveAt(line, ply + 1)!, kind: 'idea' }} /> <Say said={noteAt(line, ply)} /></p>
);

/** The moves so far. Each of them can be pointed at. */
const Sofar = ({ line, step }: { line: GameLine; step: number }) => (
  <p className="so-far">
    {line.plies.slice(0, step).map(({ uci }, i) => (
      <span key={i}>{(i % 2 === 0) && <i>{moveLabel(line, i)}</i>}<MoveName move={{ fen: fenAt(line, i), uci, kind: 'idea' }} /> </span>
    ))}
  </p>
);

function Over({ lesson, taught, clean }: { lesson: Lesson; taught: boolean; clean: boolean }) {
  const progress = useSettings((s) => s.openings[lesson.id]);
  const line = lineOf(lesson);
  const last = line.plies.length - 1;
  const theirs = sideAt(line, last) !== sideOf(lesson);
  return (
    <>
      <h3>{taught ? 'That is the whole line.' : clean ? 'By heart, without a slip.' : 'Done. Once more a little later.'}</h3>
      {!taught && clean && progress && <p>It comes back {inDays(comesBack(progress), Date.now())}.</p>}
      {/* The reason for a move comes with the next one, and here there is none. */}
      {!taught && theirs && <Note line={line} ply={last - 1} />}
      {(!taught || theirs) && <Note line={line} ply={last} />}
      <GoingOn lesson={lesson} />
    </>
  );
}

/** Moments in the user's games where something else was played than the line has. */
function InYourGames({ lesson, left }: { lesson: Lesson; left: Left[] }) {
  const line = lineOf(lesson);
  return (
    <section>
      <h2>In your own games</h2>
      <ul className="moments">
        {left.slice(0, 4).map(({ game, ply, uci }) => {
          const fen = fenAt(line, ply);
          const { label, reply } = game.judged[ply]!;
          const answer = isError(label) ? reply : null;
          return (
            <li key={game.id}>
              {/* Pointed at, the board shows the move and the answer that hurts. */}
              <MoveButton
                move={{ fen, uci, kind: 'played', shapes: answer ? [{ from: answer.slice(0, 2), to: answer.slice(2, 4), kind: 'threat' }] : [] }}
                onClick={() => navigate(`/review/${game.id}?ply=${ply + 1}`)}
              >
                <Glyph label={label} />
                <span>
                  <strong>{moveLabel(line, ply)}{sanOf(fen, uci)} instead of {line.plies[ply]!.san}</strong>
                  <small>
                    {[`Against ${game.opponent}`, dayWithin(game.playedOn)].filter(Boolean).join(', ')}.{' '}
                    {answer ? `${LABELS[label].name}. The best answer was ${sanOf(fenAfter(fen, [uci]), answer)}.` : 'It was no mistake, only another way to play.'}
                  </small>
                </span>
              </MoveButton>
            </li>
          );
        })}
      </ul>
      {left.length > 4 && <p className="hint">And in {count(left.length - 4, 'more game')}.</p>}
    </section>
  );
}

function Finished({ runs }: { runs: Run[] }) {
  const openings = useSettings((s) => s.openings);
  const lessons = [...new Set(runs.map(({ lesson }) => lesson))];
  /** The first time from memory is the one that counts. Null when it was skipped. */
  const clean = (lesson: Lesson) => runs.find((run) => run.lesson === lesson)!.clean;
  const right = lessons.filter(clean).length;
  return (
    <div className="page finished lines-done">
      <Trophy aria-hidden />
      <h1>{lessons.length === 1 ? (right ? `${lessons[0]!.name}, by heart` : `${lessons[0]!.name}`) : `${right} of ${lessons.length} by heart`}</h1>
      <ul className="learned">
        {lessons.map((lesson) => (
          <li key={lesson.id}>
            <span>
              <strong>{lesson.name}</strong>
              <small>You play {COLOR_NAME[sideOf(lesson)]}</small>
            </span>
            {clean(lesson) === null ? <small>Skipped</small> : (
              <small className={clean(lesson) ? 'kept' : 'slipped'}>
                {clean(lesson) ? <Check aria-hidden /> : <X aria-hidden />} {whenBack(openings[lesson.id]!)}
              </small>
            )}
          </li>
        ))}
      </ul>
      <div className="row">
        <Link to="/practice/openings" className="button primary">All lines</Link>
        <Link to="/practice" className="button">All practice</Link>
      </div>
    </div>
  );
}

/** For the practice page: what is due, or else what to begin with. */
export function HeartSection() {
  const openings = useSettings((s) => s.openings);
  const games = useLibrary((s) => s.games);
  const due = dueNow(openings, Date.now());
  const shown = useMemo(() => {
    const own = learning(openings).map(({ lesson }) => ({ lesson, met: 0 }));
    const [white, black] = SIDES.map((side) => worthLearning(games, openings, side));
    const fresh = [0, 1, 2].flatMap((i) => [white![i]!, black![i]!]);
    return [...own, ...fresh].slice(0, 6);
  }, [openings, games]);
  return (
    <section>
      <header className="section-head">
        <div>
          <h2>Openings by heart</h2>
          <small>{due.length ? `${count(due.length, 'line is', 'lines are')} due. About a minute${due.length > 1 ? ' each' : ''}.` : 'The first moves from memory, a few lines at a time.'}</small>
        </div>
        <div className="row">
          {due.length > 0 && <GoThrough due={due.length} />}
          <Link to="/practice/openings" className="button">All lines <ArrowRight aria-hidden /></Link>
        </div>
      </header>
      <div className="tiles first-row">{shown.map(({ lesson, met }) => <LineTile key={lesson.id} lesson={lesson} met={met} />)}</div>
    </section>
  );
}
