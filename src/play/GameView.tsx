import {
  ArrowLeft, ArrowLeftRight, Copy, Download, Eye, Flag, GitFork, Handshake, Lightbulb, MessageCircleQuestion,
  MoreHorizontal, Plus, RotateCcw, Trash2, Undo2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CoachPanel } from '../coach/CoachPanel.tsx';
import { contextKey, type CoachContext } from '../coach/facts.ts';
import type { LinkedMove } from '../coach/links.ts';
import { FULL_STRENGTH, levelFor } from '../bot/bot.ts';
import { INITIAL_FEN, opposite, parseSanLine, positionFromFen, sanOf, turnOf, type Color } from '../chess/core.ts';
import { epds, fenAt, lastFen, moveLabel, type GameEnd } from '../chess/game.ts';
import { describeMove, loosePieces, passMove, scan, type MoveFacts } from '../chess/tactics.ts';
import { liveEngine } from '../engine/browser.ts';
import { navigate } from '../state/router.ts';
import { Board, type Shape } from '../ui/Board.tsx';
import { Dialog, Switch, copyText, pgnFileName, saveFile, toast, useKeys } from '../ui/bits.tsx';
import { MoveList, PlayerStrip, StepButtons } from '../ui/table.tsx';
import { useClocks } from './clock.ts';
import { endGame, keepMove, offerDraw, store, switchGame, takeBack, userMove, worthKeeping } from './controller.ts';
import { nextInLine, noteAt } from './openings.ts';
import { useBook } from './SetupView.tsx';
import { activeGame, botName, sessionPgn, usePlay, type LiveGame, type Session } from './store.ts';

type Tool = 'none' | 'look' | 'ask';
type Hint = { fen: string; uci: string; step: 1 | 2 };

export function GameView({ session }: { session: Session }) {
  const { viewing, pause, thinking, engineError, lessonDone, look, setPause } = usePlay();
  const book = useBook();
  const game = activeGame(session);
  const { line } = game;
  const count = line.plies.length;
  const ply = viewing ?? count;
  const fen = fenAt(line, ply);
  const live = viewing === null;
  const turn = turnOf(lastFen(line));
  const clocks = useClocks((s) => (s.game === game.id ? s.left : null)) ?? game.clocks;

  const [flipped, setFlipped] = useState(false);
  const [tool, setTool] = useState<Tool>('none');
  const [hint, setHint] = useState<Hint | null>(null);
  const [shown, setShown] = useState<MoveFacts[] | null>(null);
  const [preview, setPreview] = useState<LinkedMove | null>(null);
  const [asking, setAsking] = useState<'resign' | 'new' | null>(null);
  const orientation = flipped ? opposite(session.user) : session.user;

  // Anything drawn for one position makes no sense in the next.
  useEffect(() => {
    setHint(null);
    setShown(null);
    setPreview(null);
  }, [fen, game.id]);

  const opening = useMemo(() => book?.nameOf(epds(line).slice(0, ply + 1)) ?? null, [book, line, ply]);
  const next = session.onLine && live && !pause ? nextInLine(line, session.target) : null;
  const usersTurn = !game.end && (game.both || turn === session.user);
  const lessonMove = next && usersTurn ? (parseSanLine(fen, [next.san])?.[0] ?? null) : null;

  const shapes: Shape[] = [];
  if (preview) shapes.push({ from: preview.uci.slice(0, 2), to: preview.uci.slice(2, 4), kind: 'idea' });
  else if (shown) for (const m of shown.slice(0, 8)) shapes.push({ from: m.from, to: m.to, kind: turnOf(fen) === session.user ? 'hint' : 'threat' });
  else if (pause?.kind === 'left-line') shapes.push({ from: line.plies.at(-1)!.uci.slice(2, 4), kind: 'played' });
  else if (pause?.kind === 'blunder') shapes.push({ from: line.plies.at(-1)!.uci.slice(2, 4), kind: 'threat' });
  else if (hint && hint.fen === fen)
    shapes.push({ from: hint.uci.slice(0, 2), ...(hint.step === 2 ? { to: hint.uci.slice(2, 4) } : {}), kind: 'hint' });
  else if (lessonMove && session.setup.guide === 'show')
    shapes.push({ from: lessonMove.uci.slice(0, 2), to: lessonMove.uci.slice(2, 4), kind: 'best' });

  const askHint = async () => {
    if (hint && hint.fen === fen) return setHint({ ...hint, step: 2 });
    if (lessonMove) {
      usePlay.getState().patch({ clean: false });
      return setHint({ fen, uci: lessonMove.uci, step: 1 });
    }
    try {
      const { best } = await liveEngine.search({ fen, limit: { nodes: 400_000 } });
      if (best && fenAt(activeGame(usePlay.getState().session!).line, ply) === fen) setHint({ fen, uci: best, step: 1 });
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

  const context: CoachContext = {
    fen,
    history: line.plies.slice(0, ply).map((p) => p.san),
    user: session.user,
    opening: opening?.name ?? null,
    played: null,
    best: null,
  };
  const strip = (color: Color) => {
    const you = color === session.user;
    return (
      <PlayerStrip
        color={color}
        name={you ? 'You' : 'Stockfish'}
        detail={you ? null : session.setup.elo >= FULL_STRENGTH ? 'Full strength' : `${levelFor(session.setup.elo).name}, ${session.setup.elo}`}
        fen={fen}
        clock={clocks?.[color] ?? null}
        active={!game.end && turn === color}
        thinking={!you && thinking}
      />
    );
  };

  return (
    <div className="stage">
      <section className="table">
        <div className={`table-in${game.parent ? ' parallel' : ''}`}>
        {strip(opposite(orientation))}
        <Board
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
        <GameTabs session={session} />
        {game.parent && <ParallelBar session={session} game={game} />}
        <div className="opening-name">
          <span>{opening?.name ?? (line.startFen !== INITIAL_FEN ? 'From a set position' : count ? 'Out of the book' : 'Starting position')}</span>
          {session.target && <TargetNote session={session} />}
        </div>

        {tool === 'ask' ? (
          <div className="tool-view">
            <button className="back" onClick={() => { setTool('none'); setPreview(null); }}><ArrowLeft aria-hidden /> Back to the moves</button>
            <CoachPanel
              threadKey={`play|${contextKey(context)}`}
              context={context}
              suggestions={['What is my opponent threatening?', 'What is a good plan from here?']}
              onPreview={setPreview}
            />
          </div>
        ) : (
          <>
            <div className="cards" aria-live="polite">
              {engineError && (
                <div className="card bad">
                  <p>The chess engine stopped.</p>
                  <button className="button" onClick={() => usePlay.setState({ engineError: false })}>Start it again</button>
                </div>
              )}
              {pause && <PauseCard />}
              {!pause && game.end && <ResultCard session={session} game={game} end={game.end} opening={opening} onNew={() => usePlay.getState().quit()} />}
              {!pause && !game.end && session.onLine && live && (
                <LessonCard session={session} next={next} usersTurn={usersTurn} hint={hint} />
              )}
              {!pause && !game.end && lessonDone && (
                <div className="card good">
                  <h3>That is the whole line.</h3>
                  <p>{session.target?.lesson ? `From here: ${session.target.lesson.yourPlan}` : 'From here you play on your own.'}</p>
                </div>
              )}
              {hint && hint.fen === fen && !session.onLine && (
                <div className="card">
                  <p>
                    {hint.step === 1
                      ? `Look at your ${positionFromFen(fen).board.getRole(squareIndex(hint.uci))} on ${hint.uci.slice(0, 2)}.`
                      : `${sanOf(fen, hint.uci)}. ${describeMove(fen, hint.uci) ?? 'It improves your position more than anything else.'}`}
                  </p>
                  <div className="row">
                    {hint.step === 1 && <button className="button" onClick={() => void askHint()}>Show the move</button>}
                    <button className="button" onClick={() => setTool('ask')}>Why?</button>
                  </div>
                </div>
              )}
              {tool === 'look' && !pause && !game.end && <LookCard fen={fen} user={session.user} onShow={setShown} />}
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
            <button onClick={takeBack} disabled={count <= (game.parent ? game.fork : 0)}><Undo2 aria-hidden />Take back</button>
            <button onClick={() => void askHint()} disabled={!usersTurn || !live || !!pause}><Lightbulb aria-hidden />Hint</button>
            <button aria-pressed={tool === 'look'} onClick={() => { setTool(tool === 'look' ? 'none' : 'look'); setShown(null); }} disabled={!!game.end}><Eye aria-hidden />Look</button>
            <button aria-pressed={tool === 'ask'} onClick={() => setTool(tool === 'ask' ? 'none' : 'ask')}><MessageCircleQuestion aria-hidden />Ask</button>
            <button onClick={() => switchGame(usePlay.getState().split)} title="Copy this position and play it separately"><GitFork aria-hidden />Parallel</button>
            <MoreMenu
              game={game}
              onFlip={() => setFlipped(!flipped)}
              onResign={() => setAsking('resign')}
              onNew={() => (game.end && !game.parent ? usePlay.getState().quit() : setAsking('new'))}
              onCopy={() => void copyText(sessionPgn(session, game, opening), 'PGN copied')}
              onSave={() => saveFile(pgnFileName(session.user === 'white' ? 'You' : botName(session.setup), session.user === 'black' ? 'You' : botName(session.setup), session.startedOn), sessionPgn(session, game, opening))}
            />
          </div>
        </div>
      </aside>

      {asking === 'resign' && (
        <Dialog title="Resign this game?" onClose={() => setAsking(null)}>
          <p>Lost positions are often saved at this level, and defending is good practice.</p>
          <div className="row end">
            <button className="button" autoFocus onClick={() => setAsking(null)}>Play on</button>
            <button className="button danger" onClick={() => { setAsking(null); setPause(null); endGame({ winner: opposite(session.user), reason: 'resignation' }); }}>Resign</button>
          </div>
        </Dialog>
      )}
      {asking === 'new' && (
        <Dialog title="Leave this game?" onClose={() => setAsking(null)}>
          <p>The unfinished game{session.order.length > 1 ? ' and its parallel games' : ''} will not be kept. Copy the PGN first if you want it.</p>
          <div className="row end">
            <button className="button" autoFocus onClick={() => setAsking(null)}>Stay</button>
            <button className="button danger" onClick={() => { setAsking(null); usePlay.getState().quit(); }}>Leave game</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

const squareIndex = (uci: string) => 'abcdefgh'.indexOf(uci[0]!) + 8 * (Number(uci[1]) - 1);

function forksOf(session: Session, game: LiveGame): Record<number, number> {
  const forks: Record<number, number> = {};
  for (const id of session.order) {
    const other = session.games[id]!;
    if (other.parent === game.id) forks[other.fork] = (forks[other.fork] ?? 0) + 1;
  }
  return forks;
}

function GameTabs({ session }: { session: Session }) {
  if (session.order.length < 2) return null;
  return (
    <div className="game-tabs" role="tablist" aria-label="Games">
      {session.order.map((id) => {
        const game = session.games[id]!;
        return (
          <button key={id} role="tab" aria-selected={id === session.active} onClick={() => switchGame(() => usePlay.getState().switchTo(id))}>
            {game.parent && <GitFork aria-hidden />}
            {game.name}
          </button>
        );
      })}
      <button className="add" aria-label="New parallel game from this position" onClick={() => switchGame(usePlay.getState().split)}><Plus aria-hidden /></button>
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
      <Switch checked={game.both} onChange={usePlay.getState().setBoth}>Move both sides myself</Switch>
      <div className="row">
        <button className="button" onClick={() => switchGame(() => usePlay.getState().switchTo(game.parent!))}><ArrowLeft aria-hidden /> Back to {parent.parent ? parent.name : 'your game'}</button>
        <button className="icon-button" aria-label={`Delete ${game.name}`} title="Delete this parallel game" onClick={() => switchGame(() => usePlay.getState().drop(game.id))}><Trash2 /></button>
      </div>
    </div>
  );
}

function TargetNote({ session }: { session: Session }) {
  const { target, onLine, setup } = session;
  if (!target) return null;
  // With several openings in play, finding out which one it is belongs to the exercise.
  if (setup.openings.length > 1 && !onLine) return null;
  if (setup.openings.length > 1 && setup.guide === 'test') return <small>One of your {setup.openings.length} openings</small>;
  if (!onLine) return null;
  const game = activeGame(session);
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
  next: { san: string; note: string | null } | null;
  usersTurn: boolean;
  hint: Hint | null;
}) {
  const game = activeGame(session);
  const ply = game.line.plies.length;
  const last = game.line.plies[ply - 1];
  const lastNote = last ? noteAt(game.line, ply - 1) : null;
  const { target, setup } = session;
  const show = setup.guide === 'show';
  if (!next) return null;
  return (
    <div className="card lesson">
      {ply < 2 && target?.lesson && show && <p className="lesson-about">{target.lesson.theirPlan} <strong>{target.lesson.yourPlan}</strong></p>}
      {last && usersTurn && (
        <p className="their-move">
          <b>{last.san}</b> {lastNote}
        </p>
      )}
      {usersTurn &&
        (show ? (
          <p className="your-move">
            <b>{next.san}</b> {next.note ?? 'The next move of this line.'}
          </p>
        ) : (
          <p className="your-move">{hint ? `Look at the piece on ${hint.uci.slice(0, 2)}.` : 'Your move. What comes next?'}</p>
        ))}
      {!usersTurn && <p className="their-move">{lastNote ? <><b>{last?.san}</b> {lastNote}</> : 'Your opponent is moving.'}</p>}
      {target?.lesson?.watchOut && ply >= 3 && ply <= 8 && usersTurn && show && <p className="watch-out">{target.lesson.watchOut}</p>}
    </div>
  );
}

function PauseCard() {
  const { pause } = usePlay();
  const session = usePlay((s) => s.session)!;
  const [revealed, setRevealed] = useState(false);
  useEffect(() => setRevealed(false), [pause]);
  if (!pause) return null;
  const { line } = activeGame(session);
  if (pause.kind === 'left-line') {
    const note = noteAt({ ...line, plies: [...line.plies.slice(0, -1), { ...line.plies.at(-1)!, san: pause.expected }] }, line.plies.length - 1);
    return (
      <div className="card bad">
        <h3>{pause.played} leaves the line.</h3>
        <p>{revealed ? <>The line goes <b>{pause.expected}</b>. {note}</> : 'It may still be playable, but it is not the move you are learning.'}</p>
        <div className="row">
          <button className="button primary" onClick={takeBack}>Try again</button>
          {!revealed && <button className="button" onClick={() => setRevealed(true)}>Tell me</button>}
          <button className="button" onClick={keepMove}>Play on</button>
        </div>
      </div>
    );
  }
  const why = pause.answer ? describeMove(lastFen(line), pause.answer) : null;
  return (
    <div className="card bad">
      <h3>Wait. Look at {pause.san} again.</h3>
      <p>
        {revealed && pause.answer
          ? <>Your opponent can answer <b>{sanOf(lastFen(line), pause.answer)}</b>. {why ?? 'It leaves you much worse off.'}</>
          : why
            ? 'What are their checks, captures and attacks now?'
            : 'The danger is not a capture this time. What would they love to play next?'}
      </p>
      <div className="row">
        <button className="button primary" onClick={takeBack}>Take it back</button>
        {!revealed && pause.answer && <button className="button" onClick={() => setRevealed(true)}>What did I miss?</button>}
        <button className="button" onClick={keepMove}>Keep it</button>
      </div>
    </div>
  );
}

/** Checks, captures, attacks: the scan worth doing before every move. */
function LookCard({ fen, user, onShow }: { fen: string; user: Color; onShow: (moves: MoveFacts[] | null) => void }) {
  const pos = useMemo(() => positionFromFen(fen), [fen]);
  const mine = useMemo(() => {
    const view = pos.turn === user ? pos : passMove(pos);
    return view ? scan(view) : null;
  }, [pos, user]);
  const theirs = useMemo(() => {
    const view = pos.turn === user ? passMove(pos) : pos;
    return view ? scan(view) : null;
  }, [pos, user]);
  const loose = useMemo(() => loosePieces(pos, user), [pos, user]);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => setOpen(null), [fen]);

  const row = (key: string, label: string, moves: MoveFacts[]) => (
    <button
      className={open === key ? 'on' : ''}
      aria-pressed={open === key}
      disabled={!moves.length}
      onClick={() => {
        setOpen(open === key ? null : key);
        onShow(open === key ? null : moves);
      }}
    >
      <b>{moves.length}</b> {moves.length === 1 ? label.slice(0, -1) : label}
    </button>
  );
  const winning = (moves: MoveFacts[]) => moves.filter((m) => m.gain > 0);
  return (
    <div className="card look">
      <h3>Before you move</h3>
      {mine ? (
        <div className="look-row" aria-label="Your options">
          <span>You</span>
          {row('checks', 'checks', mine.checks)}
          {row('captures', 'captures', mine.captures)}
          {row('attacks', 'attacks', mine.attacks)}
        </div>
      ) : (
        <p>You are in check. Move the king, block, or take the attacker.</p>
      )}
      {theirs && (
        <div className="look-row" aria-label="Their options">
          <span>Them</span>
          {row('their-checks', 'checks', theirs.checks)}
          {row('their-captures', 'captures', theirs.captures)}
        </div>
      )}
      <p className="hint">
        {loose.length
          ? `In danger: your ${loose.map((p) => `${p.role} on ${p.square}`).join(', ')}.`
          : theirs && winning(theirs.captures).length === 0
            ? 'None of your pieces can be won right now.'
            : ''}
      </p>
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
  const start = usePlay((s) => s.start);
  const [busy, setBusy] = useState(false);
  const won = end.winner === session.user;
  const title = end.winner === null ? 'Draw' : game.both ? `${end.winner === 'white' ? 'White' : 'Black'} wins` : won ? 'You won' : 'You lost';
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
      <button className="button primary" onClick={() => void review()} disabled={busy || !worthKeeping(game)}>Review game</button>
      <div className="row">
        {!game.parent && (
          <>
            <button className="button" onClick={() => start(session.setup, session.target)}><RotateCcw aria-hidden /> Rematch</button>
            <button className="button" onClick={onNew}>New game</button>
          </>
        )}
        <button className="icon-button" title="Copy PGN" aria-label="Copy PGN" onClick={() => void copyText(sessionPgn(session, game, opening), 'PGN copied')}><Copy /></button>
      </div>
    </div>
  );
}

function MoreMenu({
  game,
  onFlip,
  onResign,
  onNew,
  onCopy,
  onSave,
}: {
  game: LiveGame;
  onFlip: () => void;
  onResign: () => void;
  onNew: () => void;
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
    if (!(await offerDraw())) toast('Stockfish wants to play on.');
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
          <button role="menuitem" onClick={act(onNew)}><Plus aria-hidden />New game</button>
        </div>
      )}
    </div>
  );
}
