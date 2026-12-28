import { ArrowLeft, ArrowRight, Lightbulb, RotateCcw, Timer, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { GameSummary } from '../../shared/types.ts';
import { fenAfter, positionFromFen, type Color } from '../chess/core.ts';
import { makePly } from '../chess/game.ts';
import { importPgn } from '../chess/pgn.ts';
import { answerTo, moveFacts } from '../chess/tactics.ts';
import { classicLine, loadClassics } from '../learn/classics.ts';
import { Rows, usePicture, usePointAt } from '../look/LookCard.tsx';
import { comesTo, pointAt, type Mark, type Picture, type Row } from '../look/pictures.ts';
import type { Review } from '../review/analyse.ts';
import { leadOf } from '../review/score.ts';
import { api } from '../state/api.ts';
import { useLibrary } from '../state/library.ts';
import { useSettings } from '../state/settings.ts';
import { Board, type BoardProps, type Shape } from '../ui/Board.tsx';
import { Link, Segmented, Switch, useKeys } from '../ui/bits.tsx';
import { MoveName, Say, Spot, playOnce, usePointed } from '../ui/MoveName.tsx';
import { play, soundFor } from '../ui/sound.ts';
import { TOUCH, byFinger, byHand, useTask } from '../ui/touch.ts';
import { leftovers } from './leftovers.ts';
import { DRILLS, ROUNDS, attacked, covers, deal, hop, inTheGame, pieceOn, reason, shuffled, stepsOf, takeOrLeave, type Drill, type DrillId, type Kind, type Round, type Source } from './vision.ts';

/** Seeing the board: ten quick rounds of one question, or as many squares as fit into half a minute. */
export function VisionPage({ id }: { id: string | null }) {
  const drill = DRILLS.find((d) => d.id === id);
  if (!drill)
    return (
      <div className="page finished">
        <h1>This exercise is not here</h1>
        <Link to="/practice" className="button">All practice</Link>
      </div>
    );
  return drill.id === 'square' ? <Squares drill={drill} /> : <Series key={drill.id} drill={drill} id={drill.id} />;
}

/** How many games to take positions from, and with how few of the user's own the famous ones help out. */
const [GAMES, FEW] = [14, 6];

async function loadSources(games: GameSummary[]): Promise<Source[]> {
  const own = shuffled(games.filter((g) => g.side), Math.random).slice(0, GAMES);
  const sources = await Promise.all(
    own.map(async ({ id, side, white, black }): Promise<Source[]> => {
      const game = await api.game(id).catch(() => null);
      const line = importPgn(game?.pgn ?? '').games[0]?.line;
      const known = (game?.review as Review | null)?.positions.map(({ score, line: [best] }) => ({ best, lead: leadOf(score, side!) }));
      return line ? [{ line, side: side!, game: { id, opponent: side === 'white' ? black : white }, known }] : [];
    }),
  );
  const famous = own.length < FEW ? shuffled(await loadClassics(), Math.random).map((classic): Source => ({ line: classicLine(classic), side: classic.hero })) : [];
  return [...sources.flat(), ...famous];
}

/** The series that were left in the middle, for when the user comes back to one of them. */
const series = leftovers<{ rounds: Round[]; results: boolean[]; again: boolean }>('tabiya-drills');

function Series({ drill, id }: { drill: Drill; id: Exclude<DrillId, 'square'> }) {
  const loaded = useLibrary((s) => s.loaded);
  const recordLesson = useSettings((s) => s.recordLesson);
  const best = useSettings((s) => s.lessons[`see:${id}`]);
  const [begun] = useState(() => series.left(id));
  const [rounds, setRounds] = useState(begun?.rounds ?? null);
  /** Counts how often new ones were dealt. */
  const [deals, setDeals] = useState(0);
  const [index, setIndex] = useState(begun?.results.length ?? 0);
  const [results, setResults] = useState(begun?.results ?? []);
  /** The rounds that went wrong, once more. That is not a new result. */
  const [again, setAgain] = useState(begun?.again ?? false);

  useEffect(() => {
    if (rounds) series.keep(id, index < rounds.length ? { rounds, results, again } : null);
  }, [id, rounds, index, results, again]);
  useEffect(() => {
    if (!loaded || rounds) return;
    let live = true;
    void loadSources(id === 'knight' ? [] : useLibrary.getState().games).then((sources) => live && setRounds(deal(id, sources, Math.random)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, loaded, deals]);

  if (!rounds) return <div className="page" aria-busy="true" />;
  const begin = (next: Round[] | null, repeat: boolean) => {
    setRounds(next);
    setIndex(0);
    setResults([]);
    setAgain(repeat);
  };
  const round = rounds[index];
  const right = results.filter(Boolean).length;
  if (!round) {
    const missed = rounds.filter((_, i) => !results[i]);
    return (
      <div className="page finished">
        <Trophy aria-hidden />
        <h1>{right} of {rounds.length}</h1>
        <p>{missed.length ? (best && !again ? `Your best so far is ${best.right} of ${best.of}. Look at the ones you missed again while they are fresh.` : 'Look at the ones you missed again while they are fresh.') : 'Every single one. In a game nobody tells you to look, so look before every move.'}</p>
        <div className="row">
          {missed.length > 0 && (
            <button className="button primary" autoFocus={!byFinger()} onClick={() => begin(missed, true)}><RotateCcw aria-hidden /> {missed.length === 1 ? 'The one I missed' : `The ${missed.length} I missed`}</button>
          )}
          <button className={`button${missed.length ? '' : ' primary'}`} autoFocus={!missed.length && !byFinger()} onClick={() => { begin(null, false); setDeals(deals + 1); }}>Ten new ones</button>
          <Link to="/practice" className="button">All practice</Link>
        </div>
      </div>
    );
  }
  const frame: Frame = {
    drill,
    place: (
      <div className="session-dots" aria-label={`Round ${index + 1} of ${rounds.length}`}>
        {rounds.map((_, i) => <i key={i} className={i === index ? 'now' : results[i] === undefined ? '' : results[i] ? 'right' : 'wrong'} />)}
      </div>
    ),
    last: index + 1 === rounds.length,
    onResult: (won) => {
      setResults([...results, won]);
      if (index + 1 === rounds.length && !again) recordLesson(`see:${id}`, right + Number(won), Math.max(ROUNDS, rounds.length));
    },
    onNext: () => setIndex(index + 1),
  };
  const key = `${deals} ${again} ${index}`;
  switch (round.kind) {
    case 'pick':
      return <PickRound key={key} round={round} frame={frame} />;
    case 'judge':
      return <JudgeRound key={key} round={round} frame={frame} />;
    case 'bait':
      return <BaitRound key={key} round={round} frame={frame} />;
    case 'moves':
      return <MovesRound key={key} round={round} frame={frame} />;
    case 'route':
      return <RouteRound key={key} round={round} frame={frame} />;
  }
}

type Frame = {
  drill: Drill;
  /** Where this round stands among the others. */
  place: ReactNode;
  last: boolean;
  onResult: (right: boolean) => void;
  onNext: () => void;
};
type RoundProps<K extends Kind> = { round: Extract<Round, { kind: K }>; frame: Frame };

/** A board with a question next to it. Moves that are pointed at in the text are shown on the board. */
function Stage({ drill, place, side, board, children }: { drill: Drill; place: ReactNode; side: Color; board: Partial<BoardProps> & { fen: string }; children: ReactNode }) {
  const preview = usePointed((s) => s.move);
  return (
    <div className="stage">
      <section className="table">
        <div className="table-in alone">
          <Board
            orientation={side}
            {...board}
            {...(preview && { fen: preview.after, lastMove: preview.uci, movable: null, shapes: [{ from: preview.uci.slice(0, 2), to: preview.uci.slice(2, 4), kind: preview.kind }] })}
          />
        </div>
      </section>
      <aside className="panel">
        <header className="panel-head">
          <Link to="/practice" className="icon-button"><ArrowLeft aria-label="Back" /></Link>
          <h1>{drill.name}</h1>
        </header>
        {place}
        <div className="panel-scroll">{children}</div>
      </aside>
    </div>
  );
}

/** The opponent's last move comes first, so that it is clear how the position came about. */
function useLead({ fen, lead }: Round) {
  const [ready, setReady] = useState(!lead);
  useEffect(() => {
    if (!lead) return;
    const timer = setTimeout(() => {
      play(soundFor(makePly(lead.fen, lead.uci)!.san));
      setReady(true);
    }, 600);
    return () => clearTimeout(timer);
  }, [lead]);
  return { ready, fen: ready ? fen : lead!.fen, lastMove: ready ? (lead?.uci ?? null) : null };
}

/** Runs something on Enter, unless a button or a link has the focus and gets it anyway. With nothing to run, the key is left to others. */
const useEnter = (run: (() => void) | null) =>
  useKeys((event) => {
    if (!run || event.key !== 'Enter' || (event.target as HTMLElement).closest('button, a')) return;
    // Otherwise the same press would also click whatever has the focus after this.
    event.preventDefault();
    run();
  });

const NOTHING: Pick<Picture, 'squares' | 'shapes'> = { squares: {}, shapes: [] };

/** Where a position comes from. */
function From({ round: { from, fen } }: { round: Round }) {
  if (!from) return null;
  const { game } = from.source;
  return <small>{game ? `Your game against ${game.opponent}` : 'A famous game'}, move {fen.split(' ')[5]}</small>;
}

/** How a round ended, what happened in the game, and the way on. */
function Ending({ right, title, round, frame, children }: { right: boolean; title: string; round: Round; frame: Frame; children?: ReactNode }) {
  useEnter(frame.onNext);
  const real = inTheGame(round);
  const card = useTask(right);
  return (
    <div className={`card exercise ${right ? 'good' : 'bad'}`} aria-live="polite" ref={card}>
      <h3>{title}</h3>
      {children}
      {real && <p><Say said={real} /></p>}
      <div className="row">
        <button className="button primary" onClick={frame.onNext} autoFocus={!byFinger()}>{frame.last ? 'Finish' : 'Next'} <ArrowRight aria-hidden /></button>
        {round.from?.source.game && <Link className="button" to={`/review/${round.from.source.game.id}?ply=${round.from.ply}`}>See it in the game</Link>}
      </div>
    </div>
  );
}

/** After a round: why, and whatever else there is to see where the pointer is. */
function Explained({ fen, side, rows, marks }: { fen: string; side: Color; rows: Row[]; marks: Pick<Picture, 'squares' | 'shapes'> }) {
  const pointed = usePointAt(fen, side);
  usePicture(fen, pointed ?? marks);
  return (
    <div className="card look">
      <div className="look-text"><Rows picture={pointed ?? { title: null, rows }} /></div>
      <p className="hint">{TOUCH ? 'Tap' : 'Point at'} any piece on the board to see who attacks it and who protects it.{!TOUCH && ' A click keeps it here.'}</p>
    </div>
  );
}

function Asking({ marks, fen, said, children }: { fen: string; marks: Pick<Picture, 'squares' | 'shapes'>; /** What the words after the task are about. */ said?: unknown; children: ReactNode }) {
  usePicture(fen, marks);
  const card = useTask(undefined, said);
  return <div className="card exercise" aria-live="polite" ref={card}>{children}</div>;
}

const NUMBERS = ['none', 'one', 'two', 'three', 'four', 'five'];
const listed = (names: string[]) => [names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]!];

/** Click the pieces that can be won, theirs or yours. */
function PickRound({ round, frame }: RoundProps<'pick'>) {
  const { fen, side, whose, answer } = round;
  const lead = useLead(round);
  const [clicked, setClicked] = useState<string[]>([]);
  /** The square the last click was on. */
  const [last, setLast] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const theirs = whose !== side;
  const missed = answer.filter((square) => !clicked.includes(square));
  const wrong = clicked.filter((square) => !answer.includes(square));
  const found = answer.length - missed.length;
  const right = !missed.length && !wrong.length;

  const click = (square: string) => {
    if (!lead.ready) return;
    setLast(square);
    if (clicked.includes(square) || !asked(square)) return;
    setClicked([...clicked, square]);
    play(answer.includes(square) ? 'right' : 'wrong');
  };
  const asked = (square: string) => {
    const piece = pieceOn(fen, square);
    return piece?.color === whose && piece.role !== 'king';
  };
  const finish = () => {
    if (!lead.ready || over) return;
    setOver(true);
    if (missed.length || !answer.length) play(right ? 'right' : 'wrong');
    frame.onResult(right);
  };
  // That there is nothing has to be said with a click. One press of the key too many would say it by accident.
  useEnter(over || !clicked.length ? null : finish);

  const tone: Mark = theirs ? 'chance' : 'danger';
  const marks = useMemo(
    () => ({
      shapes: [],
      squares: Object.fromEntries<Mark>([
        ...clicked.map((square): [string, Mark] => [square, answer.includes(square) ? tone : 'blocked']),
        ...(over ? missed.map((square): [string, Mark] => [square, 'bare']) : []),
      ]),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clicked, over],
  );
  return (
    <Stage {...frame} side={side} board={{ fen: lead.fen, lastMove: over ? null : lead.lastMove, onSquare: over ? undefined : click }}>
      {over ? (
        <>
          <Ending
            right={right}
            round={round}
            frame={frame}
            title={
              missed.length ? `You missed ${NUMBERS[missed.length]}.`
              : !answer.length ? (theirs ? `${right ? 'Right, there is' : 'There was'} nothing to take.` : `${right ? 'Right, nothing is' : 'Nothing was'} in danger.`)
              : wrong.length ? `You found ${answer.length === 1 ? 'it' : 'all of them'}, and ${NUMBERS[wrong.length] ?? wrong.length} too many.`
              : `Right, that is ${answer.length === 1 ? 'the only one' : 'all of them'}.`
            }
          >
            {wrong.length > 0 && answer.length > 0 && <p>Not right: <Say said={listed(wrong.map((square) => `the ${pieceOn(fen, square)!.role} on ${square}`))} />.</p>}
          </Ending>
          <Explained
            fen={fen}
            side={side}
            marks={marks}
            rows={[
              ...answer.map((square): Row => ({ tone: missed.includes(square) ? 'bare' : tone, said: reason(fen, square, side) })),
              ...[...new Set([...wrong, ...(answer.length ? [] : attacked(fen, whose).slice(0, 3))])].map((square): Row => ({ tone: 'blocked', said: reason(fen, square, side) })),
            ]}
          />
        </>
      ) : (
        <Asking fen={fen} marks={marks} said={last}>
          <div className="task">
            <p>{byHand(frame.drill.task)}</p>
            <From round={round} />
          </div>
          {last && (
            <p className="verdict">
              {asked(last) ? <>{answer.includes(last) ? 'Yes.' : 'No.'} <Say said={reason(fen, last, side)} /></>
                : pieceOn(fen, last)?.role === 'king' && pieceOn(fen, last)?.color === whose ? 'A king is never taken.'
                : byHand(`Click a piece of ${theirs ? 'theirs' : 'yours'}.`)}
            </p>
          )}
          <div className="row">
            <button className={`button${found ? ' primary' : ''}`} onClick={finish} disabled={!lead.ready}>
              {found ? 'That is all' : theirs ? 'There is nothing to take' : 'Nothing is in danger'}
            </button>
          </div>
        </Asking>
      )}
    </Stage>
  );
}

/** One move: will the piece survive on its new square? */
function JudgeRound({ round, frame }: RoundProps<'judge'>) {
  const { fen, side, uci, safe } = round;
  const lead = useLead(round);
  const [said, setSaid] = useState<boolean | null>(null);
  const after = useMemo(() => fenAfter(fen, [uci]), [fen, uci]);
  const to = uci.slice(2, 4);
  const { role } = pieceOn(fen, uci.slice(0, 2))!;
  const right = said === safe;
  const answer = (value: boolean) => {
    if (!lead.ready || said !== null) return;
    setSaid(value);
    play(value === safe ? 'right' : 'wrong');
    frame.onResult(value === safe);
  };
  useKeys((event) => {
    if (event.key === 'ArrowLeft') answer(true);
    if (event.key === 'ArrowRight') answer(false);
  });
  const marks = useMemo((): Pick<Picture, 'squares' | 'shapes'> => ({ squares: { [to]: safe ? 'out' : 'danger' }, shapes: pointAt(after, to, side).shapes }), [after, to, side, safe]);
  return (
    <Stage
      {...frame}
      side={side}
      board={said === null ? { fen: lead.fen, lastMove: lead.lastMove, shapes: lead.ready ? [{ from: uci.slice(0, 2), to, kind: 'idea' }] : [] } : { fen: after, lastMove: uci }}
    >
      {said === null ? (
        <Asking fen={fen} marks={NOTHING}>
          <div className="task">
            <p>You think about <MoveName move={{ fen, uci, kind: 'idea' }} />. Would the {role} be safe on {to}?</p>
            <From round={round} />
          </div>
          <div className="row">
            <button className="button" title="Left arrow key" onClick={() => answer(true)} disabled={!lead.ready}>Safe</button>
            <button className="button" title="Right arrow key" onClick={() => answer(false)} disabled={!lead.ready}>Not safe</button>
          </div>
        </Asking>
      ) : (
        <>
          <Ending right={right} round={round} frame={frame} title={`${right ? 'Right, it' : 'It'} is ${safe ? '' : 'not '}safe there.`} />
          <Explained fen={after} side={side} marks={marks} rows={[{ tone: safe ? 'out' : 'danger', said: reason(after, to, side) }]} />
        </>
      )}
    </Stage>
  );
}

/** A piece that looks free: take it, or not? What they answer is played on the board. */
function BaitRound({ round, frame }: RoundProps<'bait'>) {
  const { fen, side, square, free, line } = round;
  const lead = useLead(round);
  const [took, setTook] = useState<boolean | null>(null);
  const over = took !== null;
  const right = took === free;
  const answer = (take: boolean) => {
    if (!lead.ready || over) return;
    setTook(take);
    play(take === free ? 'right' : 'wrong');
    frame.onResult(take === free);
  };
  useKeys((event) => {
    if (event.key === 'ArrowLeft') answer(true);
    if (event.key === 'ArrowRight') answer(false);
  });
  useEffect(() => {
    if (!over || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let end: (() => void) | undefined;
    const timer = setTimeout(() => (end = playOnce({ text: '', fen, line, kind: free ? 'best' : 'played', answers: 'threat' })), 700);
    return () => {
      clearTimeout(timer);
      end?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
  const marks = useMemo((): Pick<Picture, 'squares' | 'shapes'> => ({ squares: { [square]: over ? (free ? 'chance' : 'danger') : 'goal' }, shapes: [] }), [square, over, free]);
  const it = `${pieceOn(fen, square)!.role} on ${square}`;
  return (
    <Stage {...frame} side={side} board={{ fen: lead.fen, lastMove: over ? null : lead.lastMove }}>
      {over ? (
        <>
          <Ending right={right} round={round} frame={frame} title={free ? (right ? 'Right, take it.' : 'You could take it.') : right ? 'Right, leave it.' : 'Better leave it.'}>
            {!free && <p>Before you take something, look at every check they have, and at what of yours is in danger.</p>}
          </Ending>
          <Explained fen={fen} side={side} marks={marks} rows={takeOrLeave({ fen, side, square, free, line }).map((said, i): Row => ({ tone: i ? 'risk' : free ? 'chance' : 'blocked', said }))} />
        </>
      ) : (
        <Asking fen={fen} marks={marks}>
          <div className="task">
            <p><Spot spot={{ text: `The ${it}`, squares: [square] }} /> looks free. Would you take it? Think of what they would answer.</p>
            <From round={round} />
          </div>
          <div className="row">
            <button className="button" title="Left arrow key" onClick={() => answer(true)} disabled={!lead.ready}>Take it</button>
            <button className="button" title="Right arrow key" onClick={() => answer(false)} disabled={!lead.ready}>Leave it</button>
          </div>
        </Asking>
      )}
    </Stage>
  );
}

/** Play every check. The pieces go back by themselves. */
function MovesRound({ round, frame }: RoundProps<'moves'>) {
  const { fen, side, answer } = round;
  const lead = useLead(round);
  const [tried, setTried] = useState<string[]>([]);
  const [last, setLast] = useState<string | null>(null);
  /** A move stays on the board for a moment, to be seen. */
  const [shown, setShown] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const missed = answer.filter((uci) => !tried.includes(uci));
  const wrong = tried.filter((uci) => !answer.includes(uci));
  const found = answer.filter((uci) => tried.includes(uci));
  const right = !missed.length && !wrong.length;

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(null), 650);
    return () => clearTimeout(timer);
  }, [shown]);
  const move = (raw: string) => {
    const uci = makePly(fen, raw)?.uci;
    if (!uci || !lead.ready || over) return;
    setLast(uci);
    setShown(uci);
    if (tried.includes(uci)) return;
    setTried([...tried, uci]);
    play(answer.includes(uci) ? 'right' : 'wrong');
  };
  const finish = () => {
    if (!lead.ready || over) return;
    setOver(true);
    setShown(null);
    if (missed.length) play('wrong');
    frame.onResult(right);
  };
  useEnter(over || !tried.length ? null : finish);

  const arrows = (list: string[], kind: Shape['kind']): Shape[] => list.map((uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), kind }));
  const shapes = shown || !lead.ready ? [] : [...arrows(found, 'best'), ...(over ? arrows(missed, 'idea') : [])];
  const pos = useMemo(() => positionFromFen(fen), [fen]);
  const rows = answer.map((uci): Row => {
    const facts = moveFacts(pos, uci)!;
    return { tone: missed.includes(uci) ? 'bare' : 'chance', said: [{ fen, uci, kind: 'best' }, ' ', ...comesTo(fen, { ...facts, but: answerTo(pos, facts) }, side), '.'] };
  });
  return (
    <Stage
      {...frame}
      side={side}
      board={{ ...(shown ? { fen: fenAfter(fen, [shown]), lastMove: shown } : { fen: lead.fen, lastMove: over ? null : lead.lastMove }), movable: lead.ready && !shown && !over ? side : null, onMove: move, shapes }}
    >
      {over ? (
        <>
          <Ending right={right} round={round} frame={frame} title={missed.length ? `You missed ${NUMBERS[missed.length]}.` : wrong.length ? `You found ${answer.length === 1 ? 'it' : 'all of them'}, but not only checks.` : `Right, that is ${answer.length === 1 ? 'the only check' : 'all of them'}.`}>
            <p>Look at every check before you look at anything else. Even one that gives up a piece can win.</p>
          </Ending>
          <Explained fen={fen} side={side} marks={NOTHING} rows={rows} />
        </>
      ) : (
        <Asking fen={fen} marks={NOTHING} said={last}>
          <div className="task">
            <p>{byHand(frame.drill.task)}</p>
            <From round={round} />
          </div>
          {last && (
            <p className="verdict">
              <MoveName move={{ fen, uci: last, kind: answer.includes(last) ? 'best' : 'played' }} /> {answer.includes(last) ? 'is one.' : 'is not a check.'} {found.length > 0 && `You have found ${NUMBERS[found.length]}.`}
            </p>
          )}
          <div className="row">
            <button className={`button${found.length ? ' primary' : ''}`} onClick={finish} disabled={!lead.ready}>That is all</button>
          </div>
        </Asking>
      )}
    </Stage>
  );
}

/** Take the knight to a square, past everything that could take it. */
function RouteRound({ round, frame }: RoundProps<'route'>) {
  const { fen: start, side, target, shortest } = round;
  /** The moves made so far, and the position after them. */
  const [way, setWay] = useState<string[]>([]);
  const [now, setNow] = useState(start);
  /** A move that did not work, on the board for a moment and in the text until the next one. */
  const [slip, setSlip] = useState<{ fen: string; uci: string; said: ReactNode; shapes: Shape[] } | null>(null);
  const [showing, setShowing] = useState(false);
  const [slips, setSlips] = useState(0);
  const [hint, setHint] = useState(false);
  const [end, setEnd] = useState<'there' | 'shown' | null>(null);
  const took = way.length;
  const clean = !slips && !hint;
  /** Whether the way found was as short as can be. */
  const found = end === 'there' && took === shortest.length;
  const right = found && clean;

  useEffect(() => {
    if (!showing) return;
    const timer = setTimeout(() => setShowing(false), 900);
    return () => clearTimeout(timer);
  }, [showing, slip]);
  const move = (uci: string) => {
    const to = uci.slice(2, 4);
    if (end || pieceOn(now, uci.slice(0, 2))?.role !== 'knight') return;
    const by = covers(now, to);
    const next = hop(now, uci);
    if (by.length || !next) {
      setSlip({
        fen: now,
        uci,
        shapes: by.map((from) => ({ from, to, kind: 'threat' })),
        said: by.length ? <>On {to} <Say said={[{ text: `the ${pieceOn(now, by[0]!)!.role} on ${by[0]}`, squares: [by[0]!] }, ' would take it.']} /></> : `On ${to} it gives check, and the king would have to move. Go another way.`,
      });
      setShowing(true);
      play(by.length ? 'wrong' : 'move');
      if (by.length) setSlips(slips + 1);
      return;
    }
    setSlip(null);
    setWay([...way, uci]);
    setNow(next);
    if (to !== target) return play(soundFor(makePly(now, uci)!.san));
    const good = clean && took + 1 === shortest.length;
    play(good ? 'right' : 'move');
    setEnd('there');
    frame.onResult(good);
  };
  const giveUp = () => {
    setEnd('shown');
    setSlip(null);
    frame.onResult(false);
  };

  // The knight stays where it arrived, unless there is a better way to show from the start.
  const board = end && !found ? start : now;
  // What Black covers explains the way round. It is the hint, too.
  const marks = useMemo(
    (): Pick<Picture, 'squares' | 'shapes'> => ({
      shapes: [],
      squares: { ...(end || hint ? Object.fromEntries(allSquares.filter((s) => covers(board, s).length).map((s): [string, Mark] => [s, 'covered'])) : {}), [target]: 'goal' },
    }),
    [board, end, hint, target],
  );
  const path = found ? way : shortest;
  const shapes: Shape[] = end ? path.map((uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), kind: 'best' })) : slip && showing ? slip.shapes : [];
  const shown = slip && showing ? fenAfter(slip.fen, [slip.uci]) : board;
  return (
    <Stage
      {...frame}
      side={side}
      board={{ fen: shown, lastMove: slip && showing ? slip.uci : null, movable: end || showing ? null : side, onMove: move, shapes }}
    >
      {end ? (
        <Ending
          right={right}
          round={round}
          frame={frame}
          title={end === 'shown' ? `It takes ${shortest.length} moves.` : right ? `Right, in ${took} moves.` : took > shortest.length ? `There, but it can be done in ${shortest.length} moves.` : hint ? 'There, with a hint.' : `There, after ${slips === 1 ? 'a slip' : `${NUMBERS[slips] ?? slips} slips`}.`}
        >
          <p className="sequence">{stepsOf(start, path).map((ref, i) => <span key={i}><MoveName move={{ ...ref, kind: 'best' }} /> </span>)}</p>
          <p>On the red squares something would take the knight.</p>
        </Ending>
      ) : null}
      {end ? <Marks fen={board} marks={marks} /> : (
        <Asking fen={shown} marks={marks} said={slip ?? took}>
          <div className="task"><p>{byHand(frame.drill.task)}</p></div>
          {slip ? <p className="verdict">{slip.said}</p> : took > 0 && <p className="verdict">{took === 1 ? 'One move' : `${took} moves`} so far.</p>}
          <div className="row">
            {!hint && <button className="button" onClick={() => setHint(true)}><Lightbulb aria-hidden /> Show what is covered</button>}
            <button className="button" onClick={giveUp}>Show me</button>
            {took > 0 && <button className="button" onClick={() => { setWay([]); setNow(start); setSlip(null); }}><RotateCcw aria-hidden /> Start over</button>}
          </div>
        </Asking>
      )}
    </Stage>
  );
}
const allSquares = Array.from({ length: 64 }, (_, i) => `${'abcdefgh'[i % 8]}${Math.floor(i / 8) + 1}`);

function Marks({ fen, marks }: { fen: string; marks: Pick<Picture, 'squares' | 'shapes'> }) {
  usePicture(fen, marks);
  return null;
}

// ---- Name that square --------------------------------------------------------------------------------

const SECONDS = 30;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** Half a minute of finding squares by their names. */
function Squares({ drill }: { drill: Drill }) {
  const recordLesson = useSettings((s) => s.recordLesson);
  const best = useSettings((s) => s.lessons['see:square']);
  const [side, setSide] = useState<Color>('white');
  const [help, setHelp] = useState(false);
  const [run, setRun] = useState<{ until: number; asked: string; since: number } | null>(null);
  const [left, setLeft] = useState(SECONDS);
  /** What was found, how long each took, and the squares clicked by mistake. */
  const [found, setFound] = useState<{ square: string; took: number }[]>([]);
  const [slips, setSlips] = useState<string[]>([]);
  const [slip, setSlip] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  const another = (but?: string) => shuffled(allSquares.filter((s) => s !== but), Math.random)[0]!;
  const begin = () => {
    const now = Date.now();
    setFound([]);
    setSlips([]);
    setSlip(null);
    setOver(false);
    setLeft(SECONDS);
    setRun({ until: now + SECONDS * 1000, asked: another(), since: now });
    play('start');
  };
  const until = run?.until;
  useEffect(() => {
    if (!until) return;
    const timer = setInterval(() => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 100);
    return () => clearInterval(timer);
  }, [until]);
  const timeUp = run !== null && left === 0;
  useEffect(() => {
    if (!timeUp) return;
    setRun(null);
    setOver(true);
    play('win');
    // With the letters in view it is another exercise.
    if (!help && found.length) recordLesson('see:square', Math.min(60, found.length), 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp]);
  useEffect(() => {
    if (!slip) return;
    const timer = setTimeout(() => setSlip(null), 900);
    return () => clearTimeout(timer);
  }, [slip]);
  useEnter(run ? null : begin);
  const card = useTask(`${run !== null} ${over}`);

  const click = (square: string) => {
    if (!run) return;
    const now = Date.now();
    if (square !== run.asked) {
      setSlip(square);
      setSlips([...slips, square]);
      return play('wrong');
    }
    setSlip(null);
    setFound([...found, { square, took: now - run.since }]);
    setRun({ ...run, asked: another(square), since: now });
    play('move');
  };

  const slow = [...found].sort((a, b) => b.took - a.took).slice(0, 3).filter(({ took }) => took > 2000);
  const marks = useMemo((): Pick<Picture, 'squares' | 'shapes'> => ({ squares: slip ? { [slip]: 'danger' } : {}, shapes: [] }), [slip]);
  return (
    <Stage
      drill={drill}
      place={<p className="place">{best ? `Your best: ${best.right} in ${SECONDS} seconds` : `How many can you find in ${SECONDS} seconds?`}</p>}
      side={side}
      board={{
        fen: START,
        coordinates: help,
        onSquare: run ? click : undefined,
        children: run && <div className="asked-square" aria-live="assertive"><b key={found.length}>{run.asked}</b></div>,
      }}
    >
      <Marks fen={START} marks={marks} />
      <div className={`card exercise${over ? ' good' : ''}`} aria-live="polite" ref={card}>
        {run ? (
          <>
            <h3 className="countdown"><Timer aria-hidden /> {left} seconds left</h3>
            <p>{found.length === 1 ? 'One square' : `${found.length} squares`} so far.</p>
            <p className="verdict">{slip ? `That was ${slip}. Look for ${run.asked}.` : '\u00a0'}</p>
          </>
        ) : (
          <>
            <h3>{over ? `${found.length === 1 ? 'One square' : `${found.length} squares`} in ${SECONDS} seconds.` : byHand('Click the square you are told.')}</h3>
            {over ? (
              <>
                {slips.length > 0 && <p>{byHand(slips.length === 1 ? 'One click' : `${slips.length} clicks`)} went to the wrong square.</p>}
                {slow.length > 0 && <p>You had to look longest for {slow.map(({ square }, i) => <span key={square}>{i > 0 && (i === slow.length - 1 ? ' and ' : ', ')}<Spot spot={{ text: square, squares: [square] }} /></span>)}.</p>}
              </>
            ) : (
              <p>The letter is the column, a to h from White’s left. The number is the row, 1 to 8 from White’s side. Once you see squares without counting, every move you read jumps out at you.</p>
            )}
            <div className="row">
              <button className="button primary" onClick={begin} autoFocus={!byFinger()}>{over ? 'Again' : 'Start'}</button>
              {over && <Link to="/practice" className="button">All practice</Link>}
            </div>
          </>
        )}
      </div>
      {!run && (
        <>
          <Segmented label="Which side you sit on" value={side} onChange={setSide} options={[{ value: 'white', label: 'As White' }, { value: 'black', label: 'As Black' }]} />
          <Switch checked={help} onChange={setHelp}>Show the letters and numbers</Switch>
        </>
      )}
    </Stage>
  );
}
