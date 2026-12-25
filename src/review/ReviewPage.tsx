import {
  ArrowLeft, ArrowLeftRight, ArrowRight, Check, Copy, Download, MessageCircleQuestion, RotateCcw, Swords, Target, X,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import type { Color, Mistake, StoredGame } from '../../shared/types.ts';
import { fenAfter, inWords, opposite, turnOf } from '../chess/core.ts';
import { epds, extend, fenAt, lastFen, makePly, moveLabel, newLine, type GameLine, type Ply } from '../chess/game.ts';
import { importPgn } from '../chess/pgn.ts';
import { CoachPanel } from '../coach/CoachPanel.tsx';
import { contextKey, type CoachContext } from '../coach/facts.ts';
import type { LinkedMove } from '../coach/links.ts';
import { liveEngine } from '../engine/browser.ts';
import { ChessCom } from '../games/ChessCom.tsx';
import { ImportBox } from '../games/ImportBox.tsx';
import { LookCard } from '../look/LookCard.tsx';
import { WhyMate } from '../look/WhyMate.tsx';
import { useBook } from '../play/SetupView.tsx';
import { sharedMoves } from '../play/store.ts';
import { ExerciseCard } from '../practice/ExerciseCard.tsx';
import { mistakeExercise } from '../practice/exercise.ts';
import { useExercise } from '../practice/useExercise.ts';
import { PlayOn } from '../rivals/PlayOn.tsx';
import { opponentsIn } from '../rivals/met.ts';
import { api } from '../state/api.ts';
import { useLibrary } from '../state/library.ts';
import { useRoute } from '../state/router.ts';
import { useSettings } from '../state/settings.ts';
import { Board, type Badge, type Shape } from '../ui/Board.tsx';
import { Link, Segmented, copyText, pgnFileName, saveFile, toast, useKeys } from '../ui/bits.tsx';
import { Glyph, LABELS, isError } from '../ui/labels.tsx';
import { MoveButton, MoveName, Say, stopPointing, usePointed } from '../ui/MoveName.tsx';
import { play, soundFor } from '../ui/sound.ts';
import { EvalBar, EvalGraph, MoveList, PlayerStrip, StepButtons } from '../ui/table.tsx';
import { finished, type Label, type Review } from './analyse.ts';
import { explain } from './explain.ts';
import { describeScore, toWhite, type Score } from './score.ts';
import { habitsFor, kindOf, labelCounts } from './summary.ts';

export function ReviewPage({ id }: { id: string | null }) {
  const reviewed = useLibrary((s) => s.games.find((g) => g.id === id)?.reviewed);
  const [game, setGame] = useState<StoredGame | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let live = true;
    api
      .game(id)
      .then((g) => live && setGame(g))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [id, reviewed]);

  if (!id) return <ReviewStart />;
  if (error)
    return (
      <div className="page finished">
        <h1>This game could not be opened</h1>
        <p>{error}</p>
        <Link to="/games" className="button">All games</Link>
      </div>
    );
  if (!game) return <div className="page" aria-busy="true" />;
  const line = importPgn(game.pgn).games[0]?.line;
  return line ? <ReviewBoard game={game} line={line} /> : null;
}

function ReviewStart() {
  const games = useLibrary((s) => s.games);
  return (
    <div className="page narrow">
      <header className="page-head">
        <h1>Review a game</h1>
      </header>
      <ChessCom />
      <ImportBox />
      {games.length > 0 && (
        <section>
          <h2>Recent</h2>
          <ul className="recent">
            {games.slice(0, 6).map((game) => (
              <li key={game.id}>
                <Link to={`/review/${game.id}`}>
                  <strong>{game.white} vs {game.black}</strong>
                  <small>{[game.playedOn, game.opening].filter(Boolean).join(', ')}</small>
                  <span>{game.result}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

type Tab = 'moments' | 'moves' | 'look' | 'ask';
type Variation = { base: number; plies: Ply[] };

function ReviewBoard({ game, line }: { game: StoredGame; line: GameLine }) {
  const review = game.review as Review | null;
  const side = useLibrary((s) => s.games.find((g) => g.id === game.id)?.side) ?? game.side;
  const { search } = useRoute();
  const book = useBook();
  const asked = Number(search.get('ply'));
  const [ply, setPly] = useState(() => Math.min(line.plies.length, Math.max(0, asked || 0)));
  const [variation, setVariation] = useState<Variation | null>(null);
  const [trying, setTrying] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>('moments');
  const [autoAsk, setAutoAsk] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [showBest, setShowBest] = useState(false);
  const [playingOn, setPlayingOn] = useState(false);
  const preview = usePointed((s) => s.move);
  /** The question being talked about while its moves are played through on the board. */
  const [pinned, setPinned] = useState<CoachContext | null>(null);
  const orientation: Color = flipped ? opposite(side ?? 'white') : (side ?? 'white');
  const last = line.plies.length;

  const moments = useMemo(() => momentsOf(line, review, side), [line, review, side]);

  // ---- Try it yourself -----------------------------------------------------------------------
  const longest = useSettings((s) => s.settings.mateLimit);
  const moment = useMemo((): Mistake | null => {
    if (trying === null || !review) return null;
    const move = review.moves[trying]!;
    const { line: best } = review.positions[trying]!;
    return {
      id: `${game.id}:${trying}`,
      gameId: game.id,
      ply: trying,
      kind: kindOf(move) ?? 'blunder',
      fen: fenAt(line, trying),
      played: line.plies[trying]!.uci,
      best: best[0]!,
      line: best,
      mateIn: move.missedMate,
      white: game.white,
      black: game.black,
      playedOn: game.playedOn,
      box: 0,
      dueAt: 0,
    };
  }, [trying, review, line, game]);
  const exercise = useMemo(
    () =>
      moment &&
      mistakeExercise(
        moment,
        longest,
        moment.ply > 0 ? { fen: fenAt(line, moment.ply - 1), uci: line.plies[moment.ply - 1]!.uci } : undefined,
      ),
    [moment, longest, line],
  );
  const attempt = useExercise(exercise, (outcome) => {
    if (moment && turnOf(moment.fen) === side) void useLibrary.getState().finish({ from: 'game', mistake: moment }, outcome).catch(() => undefined);
  });

  // ---- The position on the board ---------------------------------------------------------------
  const shownLine = useMemo<GameLine>(
    () => (variation ? { startFen: line.startFen, plies: [...line.plies.slice(0, variation.base), ...variation.plies] } : line),
    [line, variation],
  );
  const fen = attempt ? attempt.fen : fenAt(shownLine, ply);
  const onMain = !variation || ply <= variation.base;
  const move = review && !attempt && onMain && ply > 0 ? review.moves[ply - 1]! : null;
  const live = useLiveScore(attempt || (review && onMain) ? null : fen);
  const score: Score | null = attempt ? null : review && onMain ? review.positions[ply]!.score : (live?.score ?? null);

  const go = (to: number) => {
    const next = Math.max(0, Math.min(shownLine.plies.length, to));
    if (next === ply + 1) play(soundFor(shownLine.plies[ply]!.san));
    if (!variation) setPinned(null);
    setTrying(null);
    stopPointing();
    setShowBest(false);
    setAutoAsk(false);
    setPly(next);
  };
  const goMain = (to: number) => {
    setVariation(null);
    setPinned(null);
    setTrying(null);
    stopPointing();
    setShowBest(false);
    setAutoAsk(false);
    setPly(Math.max(0, Math.min(last, to)));
  };

  /** Any move can be tried on the board; the game itself is never changed. */
  const explore = (uci: string) => {
    if (attempt) return attempt.move(uci);
    const made = makePly(fen, uci);
    if (!made) return;
    play(soundFor(made.san));
    setShowBest(false);
    stopPointing();
    setPinned(null);
    if (shownLine.plies[ply]?.uci === made.uci) return setPly(ply + 1);
    const base = variation ? Math.min(variation.base, ply) : ply;
    setVariation({ base, plies: [...shownLine.plies.slice(base, ply), made] });
    setPly(ply + 1);
  };

  const errors = moments.filter((m) => isError(m.label)).map((m) => m.ply);
  const jump = (direction: 1 | -1) => {
    const here = trying ?? ply - 1;
    const target = direction === 1 ? errors.find((p) => p > here) : errors.findLast((p) => p < here);
    if (target !== undefined) goMain(target + 1);
  };
  const over = attempt?.status === 'solved' || attempt?.status === 'revealed';
  const nextError = trying === null ? undefined : errors.find((p) => p > trying);
  const next = () => {
    if (nextError === undefined) return goMain(trying! + 1);
    setTab('moments');
    goMain(nextError + 1);
    setTrying(nextError);
  };
  useKeys((event) => {
    const keys: Record<string, () => void> = {
      ArrowLeft: () => go(ply - 1),
      ArrowRight: () => go(ply + 1),
      ArrowUp: () => jump(-1),
      ArrowDown: () => jump(1),
      Home: () => goMain(0),
      End: () => goMain(last),
      f: () => setFlipped(!flipped),
      Escape: () => (variation || trying !== null) && goMain(trying ?? variation!.base),
      Enter: () => over && next(),
    };
    const action = keys[event.key];
    if (!action || (event.key === 'Enter' && (event.target as HTMLElement).closest('button, a'))) return;
    event.preventDefault();
    action();
  });

  // ---- Drawing ----------------------------------------------------------------------------------
  const shapes: Shape[] = [];
  let badge: Badge | null = null;
  const lastPly = shownLine.plies[ply - 1];
  if (preview) shapes.push({ from: preview.uci.slice(0, 2), to: preview.uci.slice(2, 4), kind: preview.kind });
  else if (attempt) {
    if (attempt.next && attempt.hint > 0)
      shapes.push({ from: attempt.next.slice(0, 2), ...(attempt.hint === 2 ? { to: attempt.next.slice(2, 4) } : {}), kind: 'hint' });
    if (attempt.status === 'wrong' && attempt.lastMove === attempt.wrong)
      badge = { square: attempt.wrong!.slice(2, 4), ...(attempt.slow ? { glyph: '…', tone: LABELS.inaccuracy.tone } : { glyph: '✕', tone: LABELS.blunder.tone }) };
    if (attempt.status === 'solved') badge = { square: attempt.lastMove!.slice(2, 4), glyph: '✓', tone: LABELS.best.tone };
  } else if (move && lastPly) {
    badge = { square: lastPly.uci.slice(2, 4), glyph: LABELS[move.label].glyph, tone: LABELS[move.label].tone };
    if (move.label === 'good' || move.label === 'excellent') badge = null;
  }
  // The better move is drawn on the position it belongs to, so the board steps back for it.
  const bestMove = move && showBest ? review!.positions[ply - 1]!.line[0] : null;
  if (bestMove && lastPly) {
    badge = null;
    shapes.push({ from: lastPly.uci.slice(0, 2), to: lastPly.uci.slice(2, 4), kind: 'played' });
    shapes.push({ from: bestMove.slice(0, 2), to: bestMove.slice(2, 4), kind: 'best' });
  }
  const boardFen = preview ? preview.after : bestMove ? fenAt(shownLine, ply - 1) : fen;
  const boardLast = preview
    ? preview.uci
    : attempt
      ? attempt.lastMove
      : (shownLine.plies[bestMove ? ply - 2 : ply - 1]?.uci ?? null);

  /** What the look card is about: the position on the board, and the move that led to it. */
  const seenPly = bestMove ? ply - 1 : ply;
  const seen = useMemo(() => {
    const before = (at: GameLine, n: number) => (n > 0 ? { fen: fenAt(at, n - 1), uci: at.plies[n - 1]!.uci } : null);
    if (!attempt) return { fen: fenAt(shownLine, seenPly), last: before(shownLine, seenPly) };
    const { line: tried, exercise: at } = attempt;
    return { fen: attempt.fen, last: tried.plies.length ? before(tried, tried.plies.length) : attempt.fen === at.fen ? (at.lead ?? null) : null };
    // The attempt is a new object on every render, but only its line and position matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownLine, seenPly, attempt?.line, attempt?.fen]);

  const opening = useMemo(() => book?.nameOf(epds(shownLine).slice(0, ply + 1)) ?? null, [book, shownLine, ply]);
  const context: CoachContext =
    trying !== null || (move && lastPly)
      ? (() => {
          const at = trying ?? ply - 1;
          return {
            fen: fenAt(line, at),
            history: line.plies.slice(0, at).map((p) => p.san),
            previous: at > 0 ? { fen: fenAt(line, at - 1), uci: line.plies[at - 1]!.uci } : null,
            user: side,
            opening: opening?.name ?? null,
            played: line.plies[at]!.uci,
            best: review ? { line: review.positions[at]!.line, score: review.positions[at]!.score } : null,
          };
        })()
      : variation && lastPly
        ? {
            fen: fenAt(shownLine, ply - 1),
            history: shownLine.plies.slice(0, ply - 1).map((p) => p.san),
            previous: ply > 1 ? { fen: fenAt(shownLine, ply - 2), uci: shownLine.plies[ply - 2]!.uci } : null,
            user: side,
            opening: opening?.name ?? null,
            played: lastPly.uci,
            best: null,
            note: 'The student is trying out this move in an analysis; it was not played in the game.',
          }
        : { fen, history: shownLine.plies.slice(0, ply).map((p) => p.san), user: side, opening: opening?.name ?? null, played: null, best: null };
  const talk = pinned ?? context;

  /** Plays a line from the coach's answer on the board, and keeps the answer in view. */
  const follow = (move: LinkedMove) => {
    if (attempt) return;
    const start = shownLine.plies.findIndex((_, i) => fenAt(shownLine, i) === talk.fen);
    const at = start >= 0 ? start : lastFen(shownLine) === talk.fen ? shownLine.plies.length : null;
    const reach = [[], [talk.played], [talk.best?.line[0]]].find(
      (moves) => moves.every(Boolean) && fenAfter(talk.fen, moves as string[]) === move.from,
    );
    if (at === null || !reach) return;
    const full = extend({ startFen: line.startFen, plies: shownLine.plies.slice(0, at) }, [...(reach as string[]), ...move.line]);
    const base = sharedMoves(line, full);
    play(soundFor(full.plies.at(-1)!.san));
    setPinned(talk);
    stopPointing();
    setShowBest(false);
    setAutoAsk(false);
    setVariation(base === full.plies.length ? null : { base, plies: full.plies.slice(base) });
    setPly(full.plies.length);
  };

  const said = useMemo(() => (review && move && ply > 0 ? explain(line, review, ply - 1) : []), [review, move, line, ply]);
  const why = () => {
    setAutoAsk(true);
    setTab('ask');
  };
  const strip = (color: Color) => (
    <PlayerStrip
      color={color}
      name={game[color]}
      detail={review ? `${Math.round(review.accuracy[color])}% accuracy` : null}
      fen={boardFen}
      active={!attempt && turnOf(boardFen) === color}
      clock={clockAt(shownLine, ply, color)}
    />
  );
  const rival = opponentsIn([{ ...game, side }])[0]?.name ?? null;

  return (
    <div className="stage review">
      <section className="table">
        <div className="table-in with-bar">
        {strip(opposite(orientation))}
        <EvalBar score={score} orientation={orientation} />
        <Board
          fen={boardFen}
          orientation={orientation}
          lastMove={boardLast}
          movable={preview || bestMove ? null : attempt ? (attempt.status === 'your-turn' || attempt.status === 'wrong' ? attempt.side : null) : 'both'}
          onMove={explore}
          shapes={shapes}
          badge={badge}
        />
        {strip(orientation)}
        </div>
      </section>

      <aside className="panel">
        <header className="review-head">
          <Link to="/games" className="icon-button"><ArrowLeft aria-label="All games" /></Link>
          <div>
            <h1>{game.white} vs {game.black}</h1>
            <small>{[game.result, game.playedOn, opening?.name].filter(Boolean).join(', ')}</small>
          </div>
          <button className="icon-button" title="Copy PGN" aria-label="Copy PGN" onClick={() => void copyText(game.pgn, 'PGN copied')}><Copy /></button>
          <button className="icon-button" title="Save PGN file" aria-label="Save PGN file" onClick={() => saveFile(pgnFileName(game.white, game.black, game.playedOn), game.pgn)}><Download /></button>
        </header>

        {review ? <EvalGraph review={review} line={line} ply={trying ?? (variation ? Math.min(ply, variation.base) : ply)} onSelect={goMain} side={side} /> : <Progress id={game.id} />}

        {attempt ? (
          <ExerciseCard
            state={attempt}
            task={<TryTask review={review!} line={line} ply={trying!} longest={longest} mine={side === null || turnOf(fenAt(line, trying!)) === side} />}
            onAsk={why}
            after={
              <button className="button primary" onClick={next}>
                {nextError === undefined ? <><Check aria-hidden /> Done</> : <>Next moment <ArrowRight aria-hidden /></>}
              </button>
            }
          />
        ) : variation ? (
          <div className="card variation">
            <p>
              {shownLine.plies.slice(variation.base).map((p, i) => {
                const at = variation.base + i;
                const before = fenAt(shownLine, at);
                return (
                  <Fragment key={at}>
                    <MoveName move={{ fen: before, uci: p.uci }}>{i === 0 || turnOf(before) === 'white' ? moveLabel(shownLine, at) : ''}{p.san}</MoveName>{' '}
                  </Fragment>
                );
              })}
            </p>
            {live && ply > variation.base && <p className="hint">{live.line.length ? <>Stockfish would go on with <Say said={extend(newLine(fen), live.line.slice(0, 3)).plies.flatMap((p, i, all) => [i ? ' ' : '', { fen: all[i - 1]?.fen ?? fen, uci: p.uci }])} />.</> : `${describeScore(live.score)}. The game would end here.`}</p>}
            <div className="row">
              <button className="button" onClick={() => goMain(variation.base)}><RotateCcw aria-hidden /> Back to the game</button>
              <button className="button" onClick={() => setPlayingOn(true)} disabled={finished(fen) !== null}><Swords aria-hidden /> Play it out</button>
            </div>
          </div>
        ) : move && lastPly ? (
          <div className={`card verdict-card${isError(move.label) ? ' error' : ''}`} style={{ '--tone': LABELS[move.label].tone } as React.CSSProperties}>
            <h3><Glyph label={move.label} /> <MoveName move={{ fen: fenAt(line, ply - 1), uci: lastPly.uci, kind: isError(move.label) ? 'played' : 'best' }}>{moveLabel(line, ply - 1)}{lastPly.san}</MoveName> <span>{LABELS[move.label].name}</span></h3>
            {said.length > 0 && <p><Say said={said} /></p>}
            <div className="row">
              {isError(move.label) && (
                <>
                  <button className="button" onClick={() => setTrying(ply - 1)}><Target aria-hidden /> Try it yourself</button>
                  <button className="button" aria-pressed={showBest} onClick={() => setShowBest(!showBest)}>{showBest ? 'Hide' : 'Show best'}</button>
                </>
              )}
              <button className="button" onClick={why}><MessageCircleQuestion aria-hidden /> Why?</button>
              {tab !== 'look' && <WhyMate key={fen} fen={fen} user={side} />}
            </div>
          </div>
        ) : null}

        <Segmented<Tab>
          label="View"
          value={tab}
          onChange={(value) => { setTab(value); setAutoAsk(false); stopPointing(); }}
          options={[
            { value: 'moments', label: 'Key moments' },
            { value: 'moves', label: 'Moves' },
            { value: 'look', label: 'Look' },
            { value: 'ask', label: 'Coach' },
          ]}
        />
        {tab === 'moves' ? (
          <MoveList line={line} moves={review?.moves} current={trying !== null ? trying + 1 : onMain ? ply : -1} onSelect={goMain} pointable />
        ) : tab === 'look' ? (
          <div className="panel-scroll">
            <LookCard fen={seen.fen} user={side} last={seen.last} without={attempt && !over ? ['threat'] : []} />
          </div>
        ) : tab === 'ask' ? (
          <div className="panel-scroll">
            <CoachPanel
              key={contextKey(talk)}
              threadKey={`review|${contextKey(talk)}`}
              context={talk}
              suggestions={talk.played ? ['What was the idea behind the best move?', 'How could I have spotted this?'] : ['What is the plan here?']}
              onPlay={follow}
              autoAsk={autoAsk}
            />
          </div>
        ) : (
          <div className="panel-scroll">
            {side === null && <WhoAreYou game={game} />}
            {review && (
              <Moments
                line={line}
                review={review}
                side={side}
                moments={moments}
                current={trying ?? ply - 1}
                onOpen={(p, mine) => {
                  goMain(p + 1);
                  if (mine) setTrying(p);
                }}
                onHabit={(p) => goMain(p + 1)}
              />
            )}
            {rival && (
              <Link to={`/rivals/${encodeURIComponent(rival)}`} className="choice">
                <Swords aria-hidden />
                <span>
                  <strong>Rematch {rival}</strong>
                  <small>Their openings, their level, their habits</small>
                </span>
                <ArrowRight aria-hidden />
              </Link>
            )}
            {side && review && <SideNote game={game} side={side} />}
          </div>
        )}
        <div className="panel-foot tools">
          <StepButtons ply={ply} last={shownLine.plies.length} onStep={go} />
          <div className="tool-row">
            <button onClick={() => setPlayingOn(true)} disabled={!!attempt || finished(fen) !== null}><Swords aria-hidden />Play on</button>
            <button onClick={() => setFlipped(!flipped)}><ArrowLeftRight aria-hidden />Turn</button>
          </div>
        </div>
      </aside>
      {playingOn && (
        <PlayOn
          from={{ startFen: shownLine.startFen, plies: shownLine.plies.slice(0, ply) }}
          color={side ?? turnOf(fen)}
          opponent={rival}
          onClose={() => setPlayingOn(false)}
        />
      )}
    </div>
  );
}

/** The clock a player had after their last move at this point, for timed games. */
function clockAt(line: GameLine, ply: number, color: Color): number | null {
  for (let i = ply - 1; i >= 0; i--)
    if (turnOf(fenAt(line, i)) === color) {
      const { clock } = line.plies[i]!;
      return clock === undefined ? null : clock * 1000;
    }
  return null;
}

/** Stockfish's opinion of a position that is not part of the reviewed game. */
function useLiveScore(fen: string | null): { score: Score; line: string[] } | null {
  const [result, setResult] = useState<{ fen: string; score: Score; line: string[] } | null>(null);
  const over = useMemo(() => (fen ? finished(fen) : null), [fen]);
  useEffect(() => {
    if (!fen || over) return;
    const abort = new AbortController();
    const turn = turnOf(fen);
    liveEngine
      .search({
        fen,
        limit: { nodes: 1_500_000 },
        signal: abort.signal,
        onUpdate: ([first]) => first && !abort.signal.aborted && setResult({ fen, score: toWhite(first.score, turn), line: first.pv }),
      })
      .then(({ lines: [first] }) => {
        if (!abort.signal.aborted && first) setResult({ fen, score: toWhite(first.score, turn), line: first.pv });
      })
      .catch(() => undefined);
    return () => abort.abort();
  }, [fen, over]);
  if (over) return { score: over, line: [] };
  return result?.fen === fen ? result : null;
}

function Progress({ id }: { id: string }) {
  const { current, queue, failed, analyseNow } = useLibrary();
  const mine = current?.id === id;
  if (failed[id])
    return (
      <div className="card bad">
        <p>The analysis stopped: {failed[id]}</p>
        <button className="button" onClick={() => analyseNow(id)}>Try again</button>
      </div>
    );
  return (
    <div className="analysing" role="status">
      <p>{mine ? `Stockfish is going through the game` : queue.includes(id) ? 'Waiting for its turn' : 'Not analysed yet'}</p>
      <span className="meter"><i style={{ width: `${mine ? (current.done / current.total) * 100 : 0}%` }} /></span>
      {!mine && <button className="button" onClick={() => analyseNow(id)}>Analyse now</button>}
    </div>
  );
}

const isName = (name: string) => !/^(white|black|\?|unknown)$/i.test(name);

/** The way out when the app, or the user, picked the wrong player. */
function SideNote({ game, side }: { game: StoredGame; side: Color }) {
  const setSide = useLibrary((s) => s.setSide);
  const { addName, removeName, settings } = useSettings();
  const other = opposite(side);
  const change = () => {
    const wrong = settings.names.find((name) => name.toLowerCase() === game[side].toLowerCase());
    if (wrong) {
      removeName(wrong);
      if (isName(game[other])) addName(game[other]);
    }
    setSide(game.id, other).catch((error: Error) => toast(error.message, true));
  };
  return (
    <p className="hint side-note">
      You are {game[side]}, playing {side}. <button className="text-link" onClick={change}>I was {other}</button>
    </p>
  );
}

function WhoAreYou({ game }: { game: StoredGame }) {
  const { setSide, claim } = useLibrary();
  const addName = useSettings((s) => s.addName);
  const choose = async (color: Color) => {
    await setSide(game.id, color);
    if (!isName(game[color])) return;
    addName(game[color]);
    const more = await claim(game[color]);
    if (more) toast(`Found you in ${more} more ${more === 1 ? 'game' : 'games'}`);
  };
  return (
    <div className="card">
      <h3>Which player is you?</h3>
      <div className="row">
        {(['white', 'black'] as const).map((color) => (
          <button
            key={color}
            className="button"
            onClick={() => void choose(color).catch((error: Error) => toast(error.message, true))}
          >
            <span className={`disc ${color}`} aria-hidden /> {game[color]}
          </button>
        ))}
      </div>
    </div>
  );
}

type Moment = { ply: number; label: Label; mine: boolean; lost: number };

/** Missed mates and thrown-away games first in importance, but listed in the order they happened. */
function momentsOf(line: GameLine, review: Review | null, side: Color | null): Moment[] {
  if (!review) return [];
  return review.moves.flatMap((move, ply) => {
    const mine = side === null || turnOf(fenAt(line, ply)) === side;
    const big = move.label === 'missed-mate' || move.label === 'blunder' || move.label === 'missed-chance' || move.label === 'mistake';
    const shine = move.label === 'brilliant' || move.label === 'great';
    return mine && (big || shine) ? [{ ply, label: move.label, mine, lost: move.before - move.after }] : [];
  });
}

function TryTask({ review, line, ply, longest, mine }: { review: Review; line: GameLine; ply: number; longest: number; mine: boolean }) {
  const move = review.moves[ply]!;
  const { uci } = line.plies[ply]!;
  const fen = fenAt(line, ply);
  const played = <><MoveName move={{ fen, uci, kind: 'played' }} />, {inWords(fen, uci)}</>;
  const who = mine ? 'You' : 'The player';
  return (
    <p>
      {move.missedMate !== null
        ? <>{who} played {played}. But there was checkmate in {move.missedMate}. {move.missedMate > longest ? 'Find its first move.' : 'Find it.'}</>
        : move.label === 'missed-chance'
          ? <>The opponent just slipped, and {mine ? 'you' : 'the player'} answered {played}. How do you punish it?</>
          : <>{who} played {played}. Find something better.</>}
    </p>
  );
}

const ORDER: Label[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'missed-chance', 'blunder', 'missed-mate'];

function Moments({
  line,
  review,
  side,
  moments,
  current,
  onOpen,
  onHabit,
}: {
  line: GameLine;
  review: Review;
  side: Color | null;
  moments: Moment[];
  current: number;
  onOpen: (ply: number, tryIt: boolean) => void;
  onHabit: (ply: number) => void;
}) {
  const counts = useMemo(() => labelCounts(line, review), [line, review]);
  const habits = useMemo(() => (side ? habitsFor(line, review, side) : []), [line, review, side]);
  return (
    <>
      {moments.length ? (
        <ul className="moments">
          {moments.map((m) => {
            const error = isError(m.label);
            return (
              <li key={m.ply}>
                <MoveButton
                  move={{ fen: fenAt(line, m.ply), uci: line.plies[m.ply]!.uci, kind: error ? 'played' : 'best' }}
                  aria-current={current === m.ply ? 'step' : undefined}
                  onClick={() => onOpen(m.ply, error && m.label !== 'inaccuracy')}
                >
                  <Glyph label={m.label} />
                  <span>
                    <strong>{moveLabel(line, m.ply)}{line.plies[m.ply]!.san}</strong>
                    <small>
                      {LABELS[m.label].name}
                      {review.moves[m.ply]!.missedMate ? ` in ${review.moves[m.ply]!.missedMate}` : review.moves[m.ply]!.allowedMate ? `, allows checkmate in ${review.moves[m.ply]!.allowedMate}` : ''}
                    </small>
                  </span>
                  {error && <em>Try it</em>}
                </MoveButton>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="hint">No serious mistakes{side ? ' on your side' : ''}. Well played.</p>
      )}

      {habits.length > 0 && (
        <section className="habits">
          <h2>Habits</h2>
          <ul>
            {habits.map((habit) => (
              <li key={habit.id} className={habit.good ? 'good' : 'bad'}>
                {habit.good ? <Check aria-label="Good" /> : <X aria-label="To work on" />}
                {habit.ply !== null && !habit.good ? (
                  <button className="text-link" onClick={() => onHabit(habit.ply!)}>{habit.text}</button>
                ) : (
                  <span>{habit.text}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>All moves</h2>
        <table className="counts">
          <thead>
            <tr><th /><th><span className="disc white" /><span className="sr">White</span></th><th><span className="disc black" /><span className="sr">Black</span></th></tr>
          </thead>
          <tbody>
            {ORDER.filter((label) => counts.white[label] || counts.black[label]).map((label) => (
              <tr key={label}>
                <th scope="row"><Glyph label={label} size="s" /> {LABELS[label].name}</th>
                <td>{counts.white[label] ?? 0}</td>
                <td>{counts.black[label] ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
