import { ArrowLeft, ArrowRight, Hand, Lightbulb, Play, RotateCcw, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { extend, lastFen, newLine, type GameLine } from '../chess/game.ts';
import { movesToWin } from '../chess/tables.ts';
import { usePicture } from '../look/LookCard.tsx';
import { useSettings } from '../state/settings.ts';
import { Board, type Badge, type Shape } from '../ui/Board.tsx';
import { Link, Switch, useKeys } from '../ui/bits.tsx';
import { LABELS } from '../ui/labels.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { MoveName, Say, usePointed } from '../ui/MoveName.tsx';
import { play, soundFor } from '../ui/sound.ts';
import { byFinger, useTask } from '../ui/touch.ts';
import { ENDINGS, adviceFor, finishAfter, finishAfterReply, replyTo, viewOf, type Advice, type Ending, type Finish } from './endgames.ts';
import { WonPositions } from './WonPositions.tsx';

/** Wins in a row, without help, until it counts as known. */
const ENOUGH = 5;

export function EndgamesPage() {
  return (
    <div className="page wide">
      <header className="page-head">
        <h1>Endgames</h1>
        <Link to="/learn" className="button">All lessons</Link>
      </header>
      <p className="hint">A new position every time, against a defender who makes no mistakes. Five in a row without help, and you know it for life.</p>
      <div className="tiles">{ENDINGS.map((lesson) => <EndingTile key={lesson.id} lesson={lesson} />)}</div>
      <WonPositions />
    </div>
  );
}

export function EndingTile({ lesson }: { lesson: Ending }) {
  const result = useSettings((s) => s.lessons[`endgame:${lesson.id}`]);
  return (
    <Link to={`/learn/endgames/${lesson.id}`} className="tile">
      <MiniBoard fen={lesson.sample} orientation={lesson.side} />
      <span>
        <strong>{lesson.name}</strong>
        <small className="tile-about">{lesson.about}</small>
        <Pips done={result?.right ?? 0} />
      </span>
    </Link>
  );
}

const Pips = ({ done }: { done: number }) => (
  <span className="pips" role="img" aria-label={`${done} of ${ENOUGH} in a row`}>
    {Array.from({ length: ENOUGH }, (_, i) => <i key={i} className={i < done ? 'on' : ''} />)}
  </span>
);

export function EndingPage({ id }: { id: string }) {
  const lesson = ENDINGS.find((e) => e.id === id);
  if (lesson) return <Trainer lesson={lesson} />;
  return (
    <div className="page finished">
      <h1>This lesson is not here</h1>
      <Link to="/learn/endgames" className="button">All endgames</Link>
    </div>
  );
}

const placesIn = (line: GameLine) => [line.startFen, ...line.plies.map((p) => p.fen)];

function Trainer({ lesson }: { lesson: Ending }) {
  const { side } = lesson;
  const record = useSettings((s) => s.recordStreak);
  const before = useSettings((s) => s.lessons[`endgame:${lesson.id}`]);
  const [line, setLine] = useState(() => newLine(lesson.deal(Math.random)));
  const [waiting, setWaiting] = useState(false);
  const [finish, setFinish] = useState<Finish | null>(null);
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [showing, setShowing] = useState(false);
  const [helped, setHelped] = useState(false);
  /** Wins in a row, over all visits. A loss ends it. */
  const [streak, setStreak] = useState(before?.streak ?? before?.right ?? 0);
  const [marked, setMarked] = useState(true);
  const pointed = usePointed((s) => s.move);
  const timer = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // The first question to the endgame table works it out, which takes a moment. Better now than in the middle of a move.
  useEffect(() => {
    const early = setTimeout(() => movesToWin(line.startFen), 250);
    return () => clearTimeout(early);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fen = lastFen(line);
  const moves = Math.ceil(line.plies.length / 2);
  const quickest = useMemo(() => {
    const plies = lesson.id === 'queen' || lesson.id === 'rook' ? movesToWin(line.startFen) : null;
    return plies === null ? null : (plies + 1) / 2;
  }, [lesson, line.startFen]);

  const end = (result: Finish) => {
    setFinish(result);
    setShowing(false);
    play(result.won ? 'right' : 'wrong');
    if (result.won && (helped || showing)) return;
    const now = result.won ? streak + 1 : 0;
    setStreak(now);
    record(`endgame:${lesson.id}`, now, ENOUGH);
  };
  const deal = () => {
    clearTimeout(timer.current);
    setLine(newLine(lesson.deal(Math.random)));
    setFinish(null);
    setAdvice(null);
    setShowing(false);
    setWaiting(false);
    setHelped(false);
  };
  const move = (uci: string) => {
    if (finish || waiting) return;
    const moved = extend(line, [uci]);
    if (moved.plies.length === line.plies.length) return;
    play(soundFor(moved.plies.at(-1)!.san));
    setLine(moved);
    setAdvice(null);
    const done = finishAfter(lesson, lastFen(moved), Math.ceil(moved.plies.length / 2));
    if (done) return end(done);
    setWaiting(true);
    timer.current = window.setTimeout(() => {
      const answered = extend(moved, [replyTo(lesson, lastFen(moved), placesIn(moved))]);
      play(soundFor(answered.plies.at(-1)!.san));
      setLine(answered);
      setWaiting(false);
      const after = finishAfterReply(lesson, lastFen(answered));
      if (after) end(after);
    }, 420);
  };
  const giveHint = () => {
    setHelped(true);
    setAdvice(adviceFor(lesson, fen, placesIn(line)));
  };
  const takeBack = () => {
    // Back to the position the user moved in, whoever moved last.
    const keep = (line.plies.length - 1) & ~1;
    setLine({ ...line, plies: line.plies.slice(0, keep) });
    setFinish(null);
    setAdvice(null);
    setHelped(true);
  };

  // "Show me" plays the user's side by the method: first the thought, then the move.
  useEffect(() => {
    if (!showing || waiting || finish) return;
    const next = adviceFor(lesson, fen, placesIn(line));
    if (!next) return setShowing(false);
    setAdvice(next);
    const step = setTimeout(() => move(next.uci), 1400 + next.text.length * 24);
    return () => clearTimeout(step);
    // `move` is new on every render; the position is what counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showing, waiting, finish, fen, lesson]);

  useKeys((event) => {
    if (event.key === 'Enter' && finish && !(event.target as HTMLElement).closest('button, a')) (finish.won ? deal : takeBack)();
  });

  const view = useMemo(() => viewOf(lesson, fen), [lesson, fen]);
  const picture = useMemo(() => ({ squares: marked && !finish ? view.squares : {}, shapes: [] }), [marked, finish, view]);
  usePicture(fen, picture);

  const last = line.plies.at(-1);
  /** What the other side does about a slip. */
  const punished = useMemo(() => {
    if (!finish || finish.won || !line.plies.length || (line.plies.length & 1) === 0) return null;
    try {
      return replyTo(lesson, fen, [], () => 0);
    } catch {
      return null;
    }
  }, [finish, line, lesson, fen]);
  const shapes: Shape[] = pointed ? [{ from: pointed.uci.slice(0, 2), to: pointed.uci.slice(2, 4), kind: pointed.kind }]
    : advice ? [{ from: advice.uci.slice(0, 2), to: advice.uci.slice(2, 4), kind: 'hint' }]
    : punished ? [{ from: punished.slice(0, 2), to: punished.slice(2, 4), kind: 'threat' }]
    : [];
  const badge: Badge | null = finish && last ? (finish.won ? { square: last.uci.slice(2, 4), glyph: '✓', tone: LABELS.best.tone } : { square: last.uci.slice(2, 4), glyph: '✕', tone: LABELS.blunder.tone }) : null;
  const known = streak === ENOUGH && !helped;
  const card = useTask(`${line.startFen} ${finish !== null}`, advice);

  return (
    <div className="stage">
      <section className="table">
        <div className="table-in alone">
          <Board
            fen={pointed ? pointed.after : fen}
            orientation={side}
            lastMove={pointed ? pointed.uci : (last?.uci ?? null)}
            movable={pointed || finish || waiting || showing ? null : side}
            onMove={move}
            shapes={shapes}
            badge={pointed ? null : badge}
          />
        </div>
      </section>
      <aside className="panel">
        <header className="panel-head">
          <Link to="/learn/endgames" className="icon-button"><ArrowLeft aria-label="All endgames" /></Link>
          <h1>{lesson.name}</h1>
        </header>
        <div className="session-dots" aria-label={`${streak} of ${ENOUGH} in a row`}>
          {Array.from({ length: ENOUGH }, (_, i) => <i key={i} className={i < streak ? 'right' : ''} />)}
        </div>
        <div className="panel-scroll">
          <div className={`card exercise${finish ? (finish.won ? ' good' : ' bad') : ''}`} aria-live="polite" ref={card}>
            {finish ? (
              <>
                <h3>{!finish.won ? 'Not this time.' : known ? 'Five in a row. This one is yours.' : helped ? 'That is how it goes.' : 'Well done.'}</h3>
                <p>
                  <Say said={finish.text} />
                  {finish.won && quickest !== null && moves > quickest && ` The quickest way takes ${quickest}.`}
                </p>
                {finish.won && !helped && streak < ENOUGH && <p className="hint">{streak} of {ENOUGH} in a row.</p>}
                <div className="row">
                  {!finish.won && <button className="button primary" onClick={takeBack} autoFocus={!byFinger()}><Undo2 aria-hidden /> Take it back</button>}
                  <button className={`button${finish.won ? ' primary' : ''}`} onClick={deal} autoFocus={finish.won && !byFinger()}>{finish.won ? 'Next position' : 'New position'} <ArrowRight aria-hidden /></button>
                </div>
              </>
            ) : (
              <>
                <h3>{lesson.goal}</h3>
                {advice ? <p className="verdict"><MoveName move={{ fen, uci: advice.uci, kind: 'hint' }} /> <Say said={advice.text} /></p> : marked && view.text && <p><Say said={view.text} /></p>}
                <div className="row">
                  {showing ? (
                    <button className="button primary" onClick={() => { setShowing(false); setAdvice(null); }}><Hand aria-hidden /> Let me go on</button>
                  ) : (
                    <>
                      <button className="button" onClick={giveHint} disabled={waiting || advice !== null}><Lightbulb aria-hidden /> Hint</button>
                      <button className="button" onClick={() => { setHelped(true); setShowing(true); }}><Play aria-hidden /> Show me</button>
                      <button className="button" onClick={deal}><RotateCcw aria-hidden /> New position</button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
          <Switch checked={marked} onChange={setMarked}>
            <strong>{side === 'black' || lesson.id === 'pawn' ? 'Mark the squares that matter' : 'Show the box'}</strong>
          </Switch>
          <section>
            <h2>How it is done</h2>
            <ol className="method">{lesson.steps.map((step) => <li key={step}><span><Say said={step} /></span></li>)}</ol>
          </section>
        </div>
      </aside>
    </div>
  );
}
