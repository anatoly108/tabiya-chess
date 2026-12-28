import {
  ArrowLeft, ArrowLeftRight, Copy, Download, Eye, Flag, GitBranchPlus, GitFork, Handshake, History, Lightbulb, MessageCircleQuestion,
  MoreHorizontal, Plus, RotateCcw, Trash2, Undo2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { canAsk } from '../coach/canAsk.ts';
import { CoachPanel } from '../coach/CoachPanel.tsx';
import { contextKey, type CoachContext } from '../coach/facts.ts';
import { COLOR_NAME, INITIAL_FEN, opposite, parseSanLine, positionFromFen, turnOf, type Color } from '../chess/core.ts';
import { epds, fenAt, lastFen, moveLabel, type GameEnd, type GameLine } from '../chess/game.ts';
import type { Previous } from '../chess/tactics.ts';
import { THREADS, liveEngine } from '../engine/browser.ts';
import { LookCard } from '../look/LookCard.tsx';
import { WhyMate } from '../look/WhyMate.tsx';
import { lessonById } from '../data/repertoire.ts';
import { GoingOn, Plans } from '../practice/Plans.tsx';
import { playedOut, quietly, sentences, tells, trouble } from '../review/explain.ts';
import { leadOf, toWhite } from '../review/score.ts';
import { navigate } from '../state/router.ts';
import { Board, type Shape } from '../ui/Board.tsx';
import { Switch, ask, copyText, pgnFileName, saveFile, toast, useKeys } from '../ui/bits.tsx';
import { letGo } from '../ui/letGo.ts';
import { MoveName, Say, Term, stopPointing, usePointed } from '../ui/MoveName.tsx';
import { MoveList, PlayerStrip, StepButtons } from '../ui/table.tsx';
import { showTask } from '../ui/touch.ts';
import { useClocks } from './clock.ts';
import { SavedGames } from './SavedGames.tsx';
import { endGame, keepMove, leaveGame, offerDraw, store, switchGame, takeBack, userMove, worthKeeping } from './controller.ts';
import { loadBook, nextInLine, noteAt } from './openings.ts';
import { deal, useBook } from './SetupView.tsx';
import { activeGame, botName, floorOf, opponentOf, sessionPgn, sharedMoves, usePlay, type LiveGame, type Session } from './store.ts';

type Tool = 'none' | 'look' | 'ask' | 'games';
/** `line` is what the engine expects after the move. */
type Hint = { fen: string; uci: string; line: string[]; /** How far ahead that leaves the user, in pawns. */ lead?: number; step: 1 | 2 };

/** The move before `ply`, with the position it was played in. */
const moveBefore = (line: GameLine, ply: number): Previous =>
  ply > 0 ? { fen: fenAt(line, ply - 1), uci: line.plies[ply - 1]!.uci } : null;

export function GameView({ session }: { session: Session }) {
  const { viewing, thinking, engineError, look } = usePlay();
  const book = useBook();
  const game = activeGame(session);
  const { line, pause } = game;
  const count = line.plies.length;
  const ply = viewing ?? count;
  const fen = fenAt(line, ply);
  const live = viewing === null;
  const turn = turnOf(lastFen(line));
  const clocks = useClocks((s) => (s.game === game.id ? s.left : null)) ?? game.clocks;

  const [flipped, setFlipped] = useState(false);
  const [tool, setTool] = useState<Tool>('none');
  const [hint, setHint] = useState<Hint | null>(null);
  const preview = usePointed((s) => s.move);
  const orientation = flipped ? opposite(session.user) : session.user;

  // On a phone the page is still scrolled down to where the Start button was.
  useEffect(() => {
    scrollTo(0, 0);
  }, []);

  // Anything drawn for one position makes no sense in the next.
  const cards = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setHint(null);
    stopPointing();
  }, [fen, game.id]);
  // What is new comes first, unless it is the look the user has just asked for. On a phone the board stays in view with it.
  useEffect(() => {
    cards.current?.scrollTo(0, 0);
  }, [fen, game.id, pause, game.end]);
  useEffect(() => void showTask(), [game.id, pause, game.end]);
  useEffect(() => {
    const box = cards.current;
    if (tool === 'look' && box && box.scrollHeight > box.clientHeight) box.querySelector('.look')!.scrollIntoView({ block: 'nearest' });
  }, [tool]);
  // The end of a game has the board for itself.
  const playing = useRef<string | null>(null);
  useEffect(() => {
    if (game.end && playing.current === game.id) setTool((now) => (now === 'look' ? 'none' : now));
    playing.current = game.end ? null : game.id;
  }, [game.id, game.end]);

  const opening = useMemo(() => book?.nameOf(epds(line).slice(0, ply + 1)) ?? null, [book, line, ply]);
  const next = game.lesson === 'on' && live && !pause ? nextInLine(line, session.target) : null;
  // As it is told now, and not as it was when the game began.
  const lesson = session.target && lessonById(session.target.key);
  const usersTurn = !game.end && (game.both || turn === session.user);
  const lessonMove = next && usersTurn ? (parseSanLine(fen, [next.san])?.[0] ?? null) : null;

  const showing = lessonMove && session.setup.guide === 'show';
  const what = hint && hint.fen === fen ? tells(fen, hint.line, moveBefore(line, ply), hint.lead) : [];

  const shapes: Shape[] = [];
  if (preview) shapes.push({ from: preview.uci.slice(0, 2), to: preview.uci.slice(2, 4), kind: preview.kind });
  else if (pause?.kind === 'left-line') shapes.push({ from: line.plies.at(-1)!.uci.slice(2, 4), kind: 'played' });
  else if (pause) shapes.push({ from: line.plies.at(-1)!.uci.slice(2, 4), kind: 'threat' });
  else if (showing) shapes.push({ from: lessonMove.uci.slice(0, 2), to: lessonMove.uci.slice(2, 4), kind: 'best' });
  else if (hint && hint.fen === fen)
    shapes.push({ from: hint.uci.slice(0, 2), ...(hint.step === 2 ? { to: hint.uci.slice(2, 4) } : {}), kind: 'hint' });

  const askHint = async () => {
    if (tool === 'look') setTool('none');
    if (hint && hint.fen === fen) return setHint({ ...hint, step: 2 });
    if (lessonMove) {
      usePlay.getState().patchGame(game.id, { clean: false });
      return setHint({ fen, uci: lessonMove.uci, line: [lessonMove.uci], step: 1 });
    }
    try {
      const { best, lines } = await liveEngine.search({ fen, limit: { nodes: 400_000 * THREADS } });
      if (!best) return;
      // At the very end it may have changed its mind. What the move is good for shows only in the moves after it.
      const first = lines[0]?.pv[0] === best ? lines[0] : (await liveEngine.search({ fen, limit: { nodes: 200_000 * THREADS }, searchMoves: [best] })).lines[0];
      if (first && fenAt(activeGame(usePlay.getState().session!).line, ply) === fen)
        setHint({ fen, uci: best, step: 1, line: first.pv, lead: leadOf(toWhite(first.score, turnOf(fen)), turnOf(fen)) });
    } catch {
      toast('The engine could not find a hint. Try again.', true);
    }
  };

  useKeys((event) => {
    const moves: Record<string, () => void> = {
      ArrowLeft: () => look(ply - 1),
      ArrowRight: () => look(ply + 1),
      Home: () => look(0),
      End: () => look(null),
      f: () => setFlipped(!flipped),
      h: () => void (usersTurn && live && askHint()),
      p: () => switchGame(usePlay.getState().split),
    };
    const action = moves[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  });

  const resign = async () => {
    const sure = await ask({
      title: 'Resign this game?',
      text: 'Lost positions are often saved at this level, and defending is good practice.',
      yes: 'Resign',
      no: 'Play on',
    });
    if (sure) endGame({ winner: opposite(session.user), reason: 'resignation' });
  };
  const newGame = async () => {
    if (await leaveGame()) usePlay.getState().quit();
  };

  const context: CoachContext = {
    fen,
    history: line.plies.slice(0, ply).map((p) => p.san),
    previous: moveBefore(line, ply),
    user: session.user,
    opening: opening?.name ?? null,
    played: null,
    best: null,
  };
  const opponent = opponentOf(session.setup);
  const strip = (color: Color) => {
    const you = color === session.user;
    return (
      <PlayerStrip
        color={color}
        name={you ? 'You' : opponent.name}
        detail={you ? null : opponent.detail}
        fen={fen}
        clock={clocks?.[color] ?? null}
        active={!game.end && turn === color}
        thinking={!you && thinking}
      />
    );
  };

  return (
    <div className="stage at-play">
      <section className="table">
        <div className={`table-in${game.parent ? ' parallel' : ''}`}>
        {strip(opposite(orientation))}
        <Board
          key={game.id}
          fen={preview ? preview.after : fen}
          orientation={orientation}
          lastMove={preview ? preview.uci : (line.plies[ply - 1]?.uci ?? null)}
          movable={preview || !live || pause || game.end ? null : game.both ? 'both' : session.user}
          premove={live && !game.end && !game.both && !pause}
          onMove={userMove}
          shapes={shapes}
          fallen={live && game.end?.reason === 'checkmate' ? opposite(game.end.winner!) : null}
        />
        {strip(orientation)}
        </div>
      </section>

      <aside className="panel">
        <header className="game-bar">
          <button className="button" onClick={() => void newGame()}><Plus aria-hidden /> New game</button>
          <button className="button" aria-pressed={tool === 'games'} onClick={() => setTool(tool === 'games' ? 'none' : 'games')}><History aria-hidden /> Your games</button>
        </header>
        <GameTabs session={session} />
        {game.parent && <ParallelBar session={session} game={game} />}
        <div className="opening-now">
          <span>{opening?.name ?? (line.startFen !== INITIAL_FEN ? 'From a set position' : ply ? <Term id="book">Out of the book</Term> : 'Starting position')}</span>
          {session.target && <TargetNote session={session} />}
        </div>

        {tool === 'games' ? (
          <div className="tool-view">
            <button className="back" onClick={() => setTool('none')}><ArrowLeft aria-hidden /> Back to this game</button>
            <SavedGames onOpen={() => setTool('none')} />
          </div>
        ) : tool === 'ask' ? (
          <div className="tool-view">
            <button className="back" onClick={() => setTool('none')}><ArrowLeft aria-hidden /> Back to the moves</button>
            <CoachPanel
              threadKey={`play|${contextKey(context)}`}
              context={context}
              suggestions={['What is my opponent threatening?', 'What is a good plan from here?']}
            />
          </div>
        ) : (
          <>
            <div className="cards" aria-live="polite" ref={cards}>
              {engineError && (
                <div className="card bad">
                  <p>The chess engine stopped.</p>
                  <button className="button" onClick={() => usePlay.setState({ engineError: false })}>Start it again</button>
                </div>
              )}
              {!live && (
                <div className="card past">
                  <p>{ply ? <>You are looking at the position after <MoveName move={moveBefore(line, ply)!}>{moveLabel(line, ply - 1)}{line.plies[ply - 1]!.san}</MoveName>.</> : 'You are looking at the start of the game.'}</p>
                  <button className="button" onClick={() => look(null)}>Back to now</button>
                </div>
              )}
              {live && pause && <PauseCard session={session} />}
              {live && !pause && game.end && <ResultCard session={session} game={game} end={game.end} opening={opening} onNew={() => void newGame()} />}
              {next && !game.end && <LessonCard session={session} next={next} usersTurn={usersTurn} hint={hint} />}
              {live && !pause && !game.end && game.lesson === 'done' && session.target && count >= session.target.moves.length && count < session.target.moves.length + 2 && (
                <div className="card good">
                  <h3>That is the whole line.</h3>
                  {lesson ? <GoingOn lesson={lesson} /> : <p>From here you play on your own.</p>}
                </div>
              )}
              {hint && hint.fen === fen && !next && (
                <div className="card hinted">
                  <p>
                    {hint.step === 1
                      ? `Look at your ${positionFromFen(fen).board.getRole(squareIndex(hint.uci))} on ${hint.uci.slice(0, 2)}.`
                      : <><MoveName move={{ fen, uci: hint.uci, kind: 'hint' }} /> <Say said={what.length ? [...what, ...playedOut(fen, hint.line, 'hint')] : quietly(fen, hint.line)} /></>}
                  </p>
                  <div className="row">
                    {hint.step === 1 && <button className="button" onClick={() => void askHint()}>Show the move</button>}
                    {canAsk(context) && <button className="button" onClick={() => setTool('ask')}>Why?</button>}
                  </div>
                </div>
              )}
              {tool === 'look' && <LookCard fen={fen} user={session.user} last={moveBefore(line, ply)} />}
            </div>
            <MoveList
              line={line}
              current={ply}
              onSelect={(n) => look(n)}
              forks={forksOf(session, game)}
              from={game.parent ? game.fork : 0}
            />
          </>
        )}

        <div className="panel-foot tools">
          <StepButtons ply={ply} last={count} onStep={(n) => look(n)} />
          <div className="tool-row">
            <button onClick={takeBack} disabled={count <= floorOf(session, game) && !game.end}><Undo2 aria-hidden />Take back</button>
            <button onClick={() => void askHint()} disabled={!usersTurn || !live || !!pause || !!showing}><Lightbulb aria-hidden />Hint</button>
            <button aria-pressed={tool === 'look'} onClick={() => { setTool(tool === 'look' ? 'none' : 'look'); setHint(null); }}><Eye aria-hidden />Look</button>
            <button aria-pressed={tool === 'ask'} onClick={() => setTool(tool === 'ask' ? 'none' : 'ask')}><MessageCircleQuestion aria-hidden />Coach</button>
            <button onClick={() => switchGame(usePlay.getState().split)} title="Copy this position and play it separately"><GitFork aria-hidden />Parallel</button>
            <MoreMenu
              game={game}
              opponent={opponent.name}
              onFlip={() => setFlipped(!flipped)}
              onResign={() => void resign()}
              onCopy={() => void copyText(sessionPgn(session, game, opening), 'PGN copied')}
              onSave={() => saveFile(pgnFileName(session.user === 'white' ? 'You' : botName(session.setup), session.user === 'black' ? 'You' : botName(session.setup), session.startedOn), sessionPgn(session, game, opening))}
            />
          </div>
        </div>
      </aside>
    </div>
  );
}

const squareIndex = (uci: string) => 'abcdefgh'.indexOf(uci[0]!) + 8 * (Number(uci[1]) - 1);

function forksOf(session: Session, game: LiveGame): Record<number, number> {
  const forks: Record<number, number> = {};
  for (const id of session.order) {
    const other = session.games[id]!;
    // After a take back the position it was copied from may be gone from this game.
    if (other.parent === game.id && sharedMoves(game.line, other.line) >= other.fork)
      forks[other.fork] = (forks[other.fork] ?? 0) + 1;
  }
  return forks;
}

function GameTabs({ session }: { session: Session }) {
  const tabs = useRef<HTMLDivElement>(null);
  const { active, order } = session;
  useEffect(() => {
    const tab = tabs.current?.querySelector<HTMLElement>('[aria-selected=true]');
    // Leave room for the "+" that stays in view at the end of the row.
    if (tab) tabs.current!.scrollTo({ left: tab.offsetLeft - tabs.current!.clientWidth + tab.offsetWidth + 64 });
  }, [active, order.length]);
  if (order.length < 2) return null;
  return (
    <div className="game-tabs" role="tablist" aria-label="Games" ref={tabs}>
      {session.order.map((id) => {
        const game = session.games[id]!;
        return (
          <button key={id} role="tab" aria-selected={id === session.active} onClick={(event) => { letGo(event); switchGame(() => usePlay.getState().switchTo(id)); }}>
            {game.parent && <GitFork aria-hidden />}
            {game.name}
          </button>
        );
      })}
      <button className="add" aria-label="New parallel game from this position" title="New parallel game from this position" onClick={() => switchGame(usePlay.getState().split)}><GitBranchPlus aria-hidden /></button>
    </div>
  );
}

function ParallelBar({ session, game }: { session: Session; game: LiveGame }) {
  const parent = session.games[game.parent!]!;
  const last = game.line.plies[game.fork - 1];
  return (
    <div className="parallel-bar">
      <p>
        A copy of {parent.parent ? parent.name : 'your game'}
        {last ? ` after ${moveLabel(game.line, game.fork - 1)}${last.san}` : ' from the start'}. Nothing here changes it.
      </p>
      <Switch
        checked={game.both}
        onChange={(both) => {
          usePlay.getState().setBoth(both);
          // On a phone this switch is below the board, and the next thing to do is on it.
          scrollTo({ top: 0, behavior: 'smooth' });
        }}
      >
        Move both sides myself
      </Switch>
      <div className="row">
        <button className="button" onClick={() => switchGame(() => usePlay.getState().switchTo(game.parent!))}><ArrowLeft aria-hidden /> Back to {parent.parent ? parent.name : 'your game'}</button>
        <button className="icon-button" aria-label={`Delete ${game.name}`} title="Delete this parallel game" onClick={() => switchGame(() => usePlay.getState().drop(game.id))}><Trash2 /></button>
      </div>
    </div>
  );
}

function TargetNote({ session }: { session: Session }) {
  const { target, setup } = session;
  const game = activeGame(session);
  if (!target || game.lesson !== 'on') return null;
  // With several openings in play, finding out which one it is belongs to the exercise.
  if (setup.openings.length > 1 && setup.guide === 'test') return <small>One of your {setup.openings.length} openings</small>;
  return (
    <small className="progress" title={`${target.name}: ${game.line.plies.length} of ${target.moves.length} moves`}>
      <i style={{ width: `${(game.line.plies.length / target.moves.length) * 100}%` }} />
    </small>
  );
}

function LessonCard({
  session,
  next,
  usersTurn,
  hint,
}: {
  session: Session;
  next: { san: string; note: string | null };
  usersTurn: boolean;
  hint: Hint | null;
}) {
  const game = activeGame(session);
  const ply = game.line.plies.length;
  const last = moveBefore(game.line, ply);
  const fen = lastFen(game.line);
  const uci = parseSanLine(fen, [next.san])?.[0]?.uci;
  const move = uci ? <MoveName move={{ fen, uci, kind: 'best' }} /> : <b>{next.san}</b>;
  const lastNote = last ? noteAt(game.line, ply - 1) : null;
  const { target, setup } = session;
  const show = setup.guide === 'show';
  return (
    <div className="card lesson">
      {ply < 2 && target?.lesson && show && <Plans lesson={target.lesson} />}
      {last && usersTurn && (
        <p className="their-move">
          <MoveName move={last} /> {lastNote && <Say said={[lastNote]} />}
        </p>
      )}
      {usersTurn &&
        (show ? (
          <p className="your-move">
            {move} <Say said={[next.note ?? 'The next move of this line.']} />
          </p>
        ) : (
          <p className="your-move">
            {!hint ? 'Your move. What comes next?' : hint.step === 1 ? <Say said={[`Look at the piece on ${hint.uci.slice(0, 2)}.`]} /> : <>{move} <Say said={[next.note ?? 'The next move of this line.']} /></>}
          </p>
        ))}
      {!usersTurn && <p className="their-move">{last && lastNote ? <><MoveName move={last} /> <Say said={[lastNote]} /></> : 'Your opponent is moving.'}</p>}
    </div>
  );
}

function PauseCard({ session }: { session: Session }) {
  const { pause, line } = activeGame(session);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => setRevealed(false), [pause]);
  if (!pause) return null;
  const last = moveBefore(line, line.plies.length)!;
  const played = <MoveName move={{ ...last, kind: 'played' }}>{line.plies.at(-1)!.san}</MoveName>;
  if (pause.kind === 'left-line') {
    const expected = parseSanLine(last.fen, [pause.expected])?.[0]?.uci;
    const note = noteAt({ ...line, plies: [...line.plies.slice(0, -1), { ...line.plies.at(-1)!, san: pause.expected }] }, line.plies.length - 1);
    return (
      <div className="card bad">
        <h3>{played} leaves the line.</h3>
        <p>{revealed ? <>The line goes {expected ? <MoveName move={{ fen: last.fen, uci: expected, kind: 'best' }} /> : pause.expected}. {note && <Say said={[note]} />}</> : 'It may still be playable, but it is not the move you are learning.'}</p>
        <div className="row">
          <button className="button primary" onClick={takeBack}>Try again</button>
          {!revealed && <button className="button" onClick={() => setRevealed(true)}>Tell me</button>}
          <button className="button" onClick={keepMove}>Play on</button>
        </div>
      </div>
    );
  }
  const choices = (keep: string, extra?: ReactNode) => (
    <div className="row">
      <button className="button primary" onClick={takeBack}>Take it back</button>
      {extra}
      <button className="button" onClick={keepMove}>{keep}</button>
    </div>
  );
  if (pause.kind === 'stalemate')
    return (
      <div className="card bad">
        <h3>Wait. After {played} they have no move left.</h3>
        <p>Their king is not in check, so that is stalemate, and the game is a draw. You are ahead: leave the king a square, or give check.</p>
        {choices('Take the draw')}
      </div>
    );
  const { reply = [], mateIn = null, better = [], leads } = pause;
  const danger = trouble(last.fen, last.uci, reply, mateIn, leads && -leads.now);
  // The move itself does no harm, but it lets something big go.
  const chance = !danger.length && better[0] ? { fen: last.fen, uci: better[0], kind: 'best' as const } : null;
  return (
    <div className="card bad">
      <h3>{chance ? <>Wait. There is something much better than {played}.</> : <>Wait. Look at {played} again.</>}</h3>
      <p>
        {!revealed ? (chance ? 'Look at every check, capture and attack of your own.' : 'What are their checks, captures and attacks now?')
          : chance ? <Say said={[...sentences([chance, '.'], tells(last.fen, better, moveBefore(line, line.plies.length - 1), leads?.better)), ...playedOut(last.fen, better, 'best')]} />
          : danger.length ? <Say said={danger} />
          : 'It leaves you much worse off.'}
      </p>
      {choices('Keep it', !revealed && <button className="button" onClick={() => setRevealed(true)}>{chance ? 'Show me' : 'What did I miss?'}</button>)}
    </div>
  );
}

const REASONS: Record<GameEnd['reason'], string> = {
  checkmate: 'by checkmate',
  resignation: 'by resignation',
  timeout: 'on time',
  agreement: 'by agreement',
  stalemate: 'by stalemate',
  repetition: 'by repetition',
  'fifty-moves': 'by the fifty-move rule',
  insufficient: 'because neither side can mate',
};

/** Why a game is a draw, for somebody who sees it for the first time. */
const DRAWS: Partial<Record<GameEnd['reason'], string>> = {
  stalemate: 'There was no legal move left, and the king was not in check. That is always a draw, however far ahead one side is.',
  repetition: 'The same position came up for the third time.',
  'fifty-moves': 'Fifty moves went by without a capture or a move of a pawn.',
  insufficient: 'What is left on the board is not enough for a checkmate.',
  timeout: 'The time ran out, but the other side has nothing left to give checkmate with.',
};

function ResultCard({
  session,
  game,
  end,
  opening,
  onNew,
}: {
  session: Session;
  game: LiveGame;
  end: GameEnd;
  opening: { eco: string; name: string } | null;
  onNew: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const rematch = async () => {
    if (!(await leaveGame())) return;
    const book = await loadBook().catch(() => null);
    const { target, user } = session.origin ? { target: null, user: session.user } : deal(session.setup, book);
    usePlay.getState().start(session.setup, target, { ...(user ? { user } : {}), line: session.origin });
  };
  const won = end.winner === session.user;
  const title = end.winner === null ? 'Draw' : game.both ? `${COLOR_NAME[end.winner]} wins` : won ? 'You won' : 'You lost';
  const review = async () => {
    setBusy(true);
    try {
      const id = await store(game.id);
      if (id) navigate(`/review/${id}`);
      else toast('There is nothing to review yet.', true);
    } catch (error) {
      toast((error as Error).message, true);
    }
    setBusy(false);
  };
  return (
    <div className={`card result ${end.winner === null ? 'drawn' : won ? 'won' : 'lost'}`}>
      <h2>{title}</h2>
      <p>{REASONS[end.reason]}</p>
      {end.winner === null && DRAWS[end.reason] && <p>{DRAWS[end.reason]}</p>}
      <button className="button primary" onClick={() => void review()} disabled={busy || !worthKeeping(session, game)}>Review game</button>
      {(end.reason === 'checkmate' || end.reason === 'stalemate') && <WhyMate fen={lastFen(game.line)} user={session.user} />}
      <div className="row">
        {!game.parent && (
          <>
            <button className="button" onClick={() => void rematch()}><RotateCcw aria-hidden /> Rematch</button>
            <button className="button" onClick={onNew}>New game</button>
          </>
        )}
      </div>
      <button className="text-link" onClick={() => void copyText(sessionPgn(session, game, opening), 'PGN copied')}><Copy aria-hidden />Copy PGN</button>
    </div>
  );
}

function MoreMenu({
  game,
  opponent,
  onFlip,
  onResign,
  onCopy,
  onSave,
}: {
  game: LiveGame;
  opponent: string;
  onFlip: () => void;
  onResign: () => void;
  onCopy: () => void;
  onSave: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    addEventListener('pointerdown', close);
    addEventListener('keydown', close);
    return () => {
      removeEventListener('pointerdown', close);
      removeEventListener('keydown', close);
    };
  }, [open]);
  const act = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  const draw = async () => {
    if (!(await offerDraw())) toast(`${opponent} wants to play on.`, null);
  };
  const running = !game.end && !game.both;
  return (
    <div className="menu" ref={ref}>
      <button aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}><MoreHorizontal aria-hidden />More</button>
      {open && (
        <div role="menu">
          <button role="menuitem" onClick={act(onFlip)}><ArrowLeftRight aria-hidden />Turn the board</button>
          <button role="menuitem" onClick={act(onCopy)}><Copy aria-hidden />Copy PGN</button>
          <button role="menuitem" onClick={act(onSave)}><Download aria-hidden />Save PGN file</button>
          {running && <button role="menuitem" onClick={act(() => void draw())}><Handshake aria-hidden />Offer a draw</button>}
          {running && <button role="menuitem" onClick={act(onResign)}><Flag aria-hidden />Resign</button>}
        </div>
      )}
    </div>
  );
}
