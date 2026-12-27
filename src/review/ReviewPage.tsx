import {
  ArrowLeft, ArrowLeftRight, ArrowRight, Check, Copy, Download, LayoutGrid, MessageCircleQuestion, Swords, Target, X,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import type { Color, Mistake, StoredGame } from '../../shared/types.ts';
import { COLOR_NAME, inWords, opposite, turnOf } from '../chess/core.ts';
import { clockAt, epds, fenAt, lastMoveAt, moveLabel, type GameLine } from '../chess/game.ts';
import { importPgn } from '../chess/pgn.ts';
import { CoachPanel } from '../coach/CoachPanel.tsx';
import { contextKey, type CoachContext } from '../coach/facts.ts';
import type { LinkedMove } from '../coach/links.ts';
import { ChessCom } from '../games/ChessCom.tsx';
import { FirstGame } from '../games/FirstGame.tsx';
import { ImportBox } from '../games/ImportBox.tsx';
import { outcome, resultOf } from '../games/outcome.ts';
import { LookCard } from '../look/LookCard.tsx';
import { WhyMate } from '../look/WhyMate.tsx';
import { PHONE, viewsHere } from '../phone/here.ts';
import { useBook } from '../play/SetupView.tsx';
import { ExerciseCard } from '../practice/ExerciseCard.tsx';
import { drawExercise } from '../practice/drawExercise.ts';
import { mistakeExercise } from '../practice/exercise.ts';
import { useExercise } from '../practice/useExercise.ts';
import { PlayOn } from '../rivals/PlayOn.tsx';
import { opponentsIn } from '../rivals/met.ts';
import { api } from '../state/api.ts';
import { useGames, useLibrary } from '../state/library.ts';
import { cameFrom, navigate, useReturn, useRoute } from '../state/router.ts';
import { useSettings } from '../state/settings.ts';
import { Board, type Badge, type Shape } from '../ui/Board.tsx';
import { Link, Segmented, copyText, dayOf, dayWithin, pgnFileName, saveFile, toast, useKeys } from '../ui/bits.tsx';
import { Glyph, LABELS, isError } from '../ui/labels.tsx';
import { MoveButton, MoveName, Say, Term, stopPointing, usePointed } from '../ui/MoveName.tsx';
import { EvalBar, EvalGraph, MoveList, PlayerStrip, StepButtons } from '../ui/table.tsx';
import { TOUCH, showTask } from '../ui/touch.ts';
import { TRIED, talkAbout, useWalk } from '../ui/useWalk.ts';
import { count } from '../words.ts';
import { finished, type Label, type Review } from './analyse.ts';
import { Choices } from './Choices.tsx';
import { Closing } from './Closing.tsx';
import { explain } from './explain.ts';
import { askAbout, openingIn } from './opening.ts';
import { OpeningCard, OpeningName } from './OpeningCard.tsx';
import type { Score } from './score.ts';
import { habitsFor, kindOf, labelCounts } from './summary.ts';
import { useLiveScore } from './useLiveScore.ts';
import { VariationCard } from './VariationCard.tsx';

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

  // The same line for as long as it is the same game: an exercise in it would start over with a new one.
  const pgn = game?.pgn;
  const line = useMemo(() => (pgn ? importPgn(pgn).games[0]?.line : undefined), [pgn]);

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
  return line ? <ReviewBoard key={game.id} game={game} line={line} /> : null;
}

function ReviewStart() {
  const { games, loaded } = useGames();
  return (
    <div className="page narrow">
      <header className="page-head">
        <h1>Review a game</h1>
      </header>
      <ChessCom />
      {loaded && !games.length && <FirstGame />}
      {games.length > 0 && (
        <section>
          <h2>Recent</h2>
          <ul className="recent">
            {games.slice(0, 6).map((game) => (
              <li key={game.id}>
                <Link to={`/review/${game.id}`}>
                  <strong>{game.white} vs {game.black}</strong>
                  <small>{[dayOf(game.playedOn), game.opening].filter(Boolean).join(', ')}</small>
                  <span className={`outcome ${outcome(game)}`}>{resultOf(game)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ImportBox compact={games.length > 0} />
    </div>
  );
}

type Tab = 'moments' | 'moves' | 'choices' | 'look' | 'ask' | /** Not among the others, but behind the name of the opening. */ 'opening';

/** What of a review is in its address: how many moves have been made, and whether the pictures at the end are open. */
const placeIn = (search: URLSearchParams) => ({ ply: Number(search.get('ply')) || 0, end: search.has('pictures') });
const addressOf = (id: string, ply: number, end: boolean) => {
  const search = [...(ply ? [`ply=${ply}`] : []), ...(end ? ['pictures'] : [])].join('&');
  return `/review/${id}${search && `?${search}`}`;
};

function ReviewBoard({ game, line }: { game: StoredGame; line: GameLine }) {
  const review = game.review as Review | null;
  const side = useLibrary((s) => s.games.find((g) => g.id === game.id)?.side) ?? game.side;
  const { search } = useRoute();
  const address = placeIn(search);
  const book = useBook();
  const walk = useWalk(line, address.ply);
  const { ply, variation, shown: shownLine, onMain } = walk;
  const [trying, setTrying] = useState<number | null>(null);
  /** The moments are all there once more as pictures. */
  const [closing, setClosing] = useState(address.end);
  /** The exercise was opened from one of those pictures, and leads back to them. */
  const [pictured, setPictured] = useState(false);
  // A reload, or the way back here, finds the same thing again.
  const place = variation ? Math.min(ply, variation.base) : ply;
  useEffect(() => {
    if (place === address.ply && closing === address.end) return;
    const timer = setTimeout(() => navigate(addressOf(game.id, place, closing), { replace: true }), 250);
    return () => clearTimeout(timer);
  }, [place, closing, address.ply, address.end, game.id]);
  const [tab, setTab] = useState<Tab>('moments');
  const [autoAsk, setAutoAsk] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [showBest, setShowBest] = useState(false);
  const [playingOn, setPlayingOn] = useState(() => search.has('play'));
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
  const fen = attempt ? attempt.fen : walk.fen;
  const move = review && !attempt && onMain && ply > 0 ? review.moves[ply - 1]! : null;
  // The analysis of the whole game and the comparison of choices need the computer more.
  const live = useLiveScore(attempt || (review && onMain) ? null : fen, !review || tab === 'choices');
  // The better move is drawn on the position it belongs to, so the board steps back for it.
  const bestMove = move && showBest ? review!.positions[ply - 1]!.line[0] : null;
  /** How many moves were made up to the position on the board. */
  const seenPly = bestMove ? ply - 1 : ply;
  const score: Score | null = attempt ? null : review && onMain ? review.positions[seenPly]!.score : (live?.score ?? null);

  /** Back to looking at the position, whatever was open. */
  const settle = () => {
    setTrying(null);
    setClosing(false);
    setPictured(false);
    setShowBest(false);
    setAutoAsk(false);
  };
  const go = (to: number) => {
    if (!variation) setPinned(null);
    settle();
    walk.go(to);
  };
  const goMain = (to: number) => {
    setPinned(null);
    settle();
    walk.goMain(to);
  };

  /** Any move can be tried on the board; the game itself is never changed. */
  const explore = (uci: string) => {
    if (attempt) return attempt.move(uci);
    const at = fenAt(shownLine, seenPly);
    if (bestMove ? !walk.follow({ fen: at, played: null, best: null }, { from: at, line: [uci] }) : !walk.explore(uci)) return;
    setShowBest(false);
    setPinned(null);
  };

  const errors = moments.filter((m) => isError(m.label)).map((m) => m.ply);
  const jump = (direction: 1 | -1) => {
    const here = trying ?? ply - 1;
    const target = direction === 1 ? errors.find((p) => p > here) : errors.findLast((p) => p < here);
    if (target !== undefined) goMain(target + 1);
  };
  /** The position before a mistake, to do better. */
  const tryAt = (at: number) => {
    goMain(at + 1);
    setTrying(at);
    // What is said about the opening may be the answer.
    if (tab === 'opening') setTab('moments');
    showTask();
  };
  /** The end of the review, where every moment is a picture. */
  const showPictures = (at: number) => {
    goMain(at);
    setClosing(true);
    navigate(addressOf(game.id, at, true), { replace: true });
  };
  /** One of them, to try it again. The way back leads to the pictures. */
  const openPicture = (at: number) => {
    navigate(addressOf(game.id, at + 1, false));
    tryAt(at);
    setPictured(true);
  };
  useReturn((there) => {
    goMain(placeIn(there).ply);
    setClosing(placeIn(there).end);
  });
  const over = attempt?.status === 'solved' || attempt?.status === 'revealed';
  /** With a finger, reading about one piece after the other would play a move. */
  const reading = TOUCH && tab === 'look' && !!attempt && !over;
  const ended = closing && !attempt && !variation;
  const nextError = trying === null ? undefined : errors.find((p) => p > trying);
  const next = () => {
    if (pictured) return history.back();
    setTab('moments');
    if (nextError !== undefined) return tryAt(nextError);
    showPictures(trying! + 1);
  };
  /** One step back: from a picture to all of them, from an exercise or a side step to the game. */
  const back = () => {
    if (pictured) return history.back();
    if (closing && variation) return walk.goMain(variation.base);
    goMain(trying ?? variation?.base ?? ply);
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
      Escape: () => (variation || trying !== null || closing) && back(),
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
  /** Once an exercise is over, the choices are about its position, so the board goes back to it. */
  const asked = over && tab === 'choices' ? moment : null;
  if (preview) shapes.push({ from: preview.uci.slice(0, 2), to: preview.uci.slice(2, 4), kind: preview.kind });
  else if (attempt && !asked) {
    const drawn = drawExercise(attempt);
    shapes.push(...drawn.shapes);
    badge = drawn.badge;
  } else if (move && lastPly) {
    badge = { square: lastPly.uci.slice(2, 4), glyph: LABELS[move.label].glyph, tone: LABELS[move.label].tone };
    if (move.label === 'good' || move.label === 'excellent') badge = null;
  }
  if (bestMove && lastPly) {
    badge = null;
    if (tab !== 'choices') {
      shapes.push({ from: lastPly.uci.slice(0, 2), to: lastPly.uci.slice(2, 4), kind: 'played' });
      shapes.push({ from: bestMove.slice(0, 2), to: bestMove.slice(2, 4), kind: 'best' });
    }
  }
  const boardFen = preview ? preview.after : asked ? asked.fen : bestMove ? fenAt(shownLine, ply - 1) : fen;
  const boardLast = preview
    ? preview.uci
    : asked
      ? (exercise?.lead?.uci ?? null)
      : attempt
        ? attempt.lastMove
        : (shownLine.plies[bestMove ? ply - 2 : ply - 1]?.uci ?? null);

  /** What the look card is about: the position on the board, and the move that led to it. */
  const seen = useMemo(() => {
    if (!attempt) return { fen: fenAt(shownLine, seenPly), last: lastMoveAt(shownLine, seenPly) };
    const { line: tried, exercise: at } = attempt;
    return { fen: attempt.fen, last: tried.plies.length ? lastMoveAt(tried, tried.plies.length) : attempt.fen === at.fen ? (at.lead ?? null) : null };
    // The attempt is a new object on every render, but only its line and position matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownLine, seenPly, attempt?.line, attempt?.fen]);

  /** The decision the choices are about: the next move from the position on the board. */
  const decision = useMemo(() => {
    const whose = (at: string) => (turnOf(at) === side ? 'you' : 'played');
    if (moment) return { fen: moment.fen, previous: exercise?.lead, played: { uci: moment.played, tag: whose(moment.fen) }, best: moment.best };
    const here = fenAt(shownLine, seenPly);
    const next = (onMain ? line : shownLine).plies[seenPly];
    return {
      fen: here,
      previous: lastMoveAt(shownLine, seenPly),
      played: next ? { uci: next.uci, tag: onMain ? whose(here) : 'tried' } : null,
      best: onMain && review ? review.positions[seenPly]!.line[0] : undefined,
    };
  }, [moment, exercise, shownLine, line, seenPly, onMain, review, side]);
  const choose = (uci: string) => {
    setPinned(null);
    settle();
    walk.follow({ fen: decision.fen, played: null, best: null }, { from: decision.fen, line: [uci] });
  };

  const opening = useMemo(() => book?.nameOf(epds(shownLine).slice(0, ply + 1)) ?? null, [book, shownLine, ply]);
  /** The one of the whole game, or of what is being tried instead. */
  const named = useMemo(() => book && openingIn(shownLine, book, side), [book, shownLine, side]);
  const about = { user: side, opening: opening?.name ?? null };
  const at = trying ?? (move ? ply - 1 : null);
  const context: CoachContext =
    at !== null
      ? talkAbout(line, at + 1, { ...about, best: review && { line: review.positions[at]!.line, score: review.positions[at]!.score } })
      : variation && ply > 0
        ? talkAbout(shownLine, ply, { ...about, note: TRIED })
        : { ...about, fen, history: shownLine.plies.slice(0, ply).map((p) => p.san), played: null, best: null };
  const talk = pinned ?? context;

  /** Plays a line from the coach's answer on the board, and keeps the answer in view. */
  const follow = (move: LinkedMove) => {
    if (attempt || !walk.follow(talk, move)) return;
    setPinned(talk);
    setShowBest(false);
    setAutoAsk(false);
  };

  /** The board goes to where the opening got its name. */
  const showOpening = () => {
    go(named!.ply);
    setTab('opening');
  };
  const askOpening = () => {
    const { turn } = named!;
    go(turn);
    setPinned({
      ...talkAbout(shownLine, 0, { ...about, opening: named!.name }),
      fen: fenAt(shownLine, turn),
      history: shownLine.plies.slice(0, turn).map((p) => p.san),
      previous: lastMoveAt(shownLine, turn),
      played: null,
      best: review && !variation ? review.positions[turn]! : null,
      note: 'The student wants to understand this opening: the idea of each side, how to develop from here, and what to watch out for in it.',
      question: askAbout(named!),
    });
    why();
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
      detail={review && <Term id="accuracy">{Math.round(review.accuracy[color])}%<span className="in-full"> accuracy</span></Term>}
      fen={boardFen}
      active={!attempt && turnOf(boardFen) === color}
      clock={clockAt(shownLine, seenPly, color)}
    />
  );
  const rival = PHONE ? null : (opponentsIn([{ ...game, side }])[0]?.name ?? null);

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
          movable={preview || asked || reading ? null : attempt ? (attempt.status === 'your-turn' || attempt.status === 'wrong' ? attempt.side : null) : 'both'}
          onMove={explore}
          shapes={shapes}
          badge={badge}
        />
        {strip(orientation)}
        </div>
      </section>

      <aside className="panel">
        <header className="review-head">
          {PHONE ? (
            // There is no button of a browser there to go back with.
            <button className="icon-button" onClick={() => (pictured ? back() : navigate(cameFrom() ?? '/games'))}><ArrowLeft aria-label="Back" /></button>
          ) : (
            <Link to="/games" className="icon-button"><ArrowLeft aria-label="All games" /></Link>
          )}
          <div>
            <h1>{game.white} vs {game.black}</h1>
            <small>{[resultOf({ ...game, side }), dayWithin(game.playedOn)].filter(Boolean).join(', ')}</small>
          </div>
          {PHONE ? (
            <button className="icon-button" onClick={() => setFlipped(!flipped)}><ArrowLeftRight aria-label="Turn the board" /></button>
          ) : (
            <>
              <button className="icon-button" title="Copy PGN" aria-label="Copy PGN" onClick={() => void copyText(game.pgn, 'PGN copied')}><Copy /></button>
              <button className="icon-button" title="Save PGN file" aria-label="Save PGN file" onClick={() => saveFile(pgnFileName(game.white, game.black, game.playedOn), game.pgn)}><Download /></button>
            </>
          )}
        </header>

        {named && <OpeningName opening={named} open={tab === 'opening' && !ended} onToggle={() => (tab === 'opening' && !ended ? setTab('moments') : showOpening())} />}

        {review ? <EvalGraph review={review} line={line} ply={trying ?? (variation ? Math.min(ply, variation.base) : ply)} onSelect={goMain} side={side} /> : <Progress id={game.id} />}

        {attempt ? (
          <ExerciseCard
            state={attempt}
            task={<TryTask review={review!} line={line} ply={trying!} longest={longest} mine={side === null || turnOf(fenAt(line, trying!)) === side} />}
            onAsk={PHONE ? undefined : why}
            after={
              <button className="button primary" onClick={next}>
                {pictured ? <><LayoutGrid aria-hidden /> Back to the pictures</> : nextError === undefined ? <><Check aria-hidden /> That was the last one</> : <>Next moment <ArrowRight aria-hidden /></>}
              </button>
            }
          />
        ) : ended || (tab === 'opening' && ply === named?.ply) ? null : variation ? (
          <VariationCard walk={walk} live={live} onBack={back} onPlayOn={PHONE ? undefined : () => setPlayingOn(true)} />
        ) : move && lastPly ? (
          <div className={`card verdict-card${isError(move.label) ? ' error' : ''}`} style={{ '--tone': LABELS[move.label].tone } as React.CSSProperties}>
            <h3><Glyph label={move.label} /> <MoveName move={{ fen: fenAt(line, ply - 1), uci: lastPly.uci, kind: isError(move.label) ? 'played' : 'best' }}>{moveLabel(line, ply - 1)}{lastPly.san}</MoveName> <span><Term id={`label-${move.label}`}>{LABELS[move.label].name}</Term></span></h3>
            {said.length > 0 && <p className="explained"><Say said={said} /></p>}
            <div className="row">
              {isError(move.label) && (
                <>
                  <button className="button" onClick={() => tryAt(ply - 1)}><Target aria-hidden /> Try it yourself</button>
                  <button className="button" aria-pressed={showBest} onClick={() => setShowBest(!showBest)}>{showBest ? 'Hide' : 'Show best'}</button>
                </>
              )}
              {!PHONE && <button className="button" onClick={why}><MessageCircleQuestion aria-hidden /> Why?</button>}
              {tab !== 'look' && <WhyMate key={fen} fen={fen} user={side} />}
            </div>
          </div>
        ) : null}

        {!ended && <Segmented<Tab>
          label="View"
          value={tab}
          onChange={(value) => { setTab(value); setAutoAsk(false); stopPointing(); }}
          options={viewsHere([
            { value: 'moments', label: 'Moments' },
            { value: 'moves', label: 'Moves' },
            { value: 'choices', label: 'Choices' },
            { value: 'look', label: 'Look' },
            { value: 'ask', label: 'Coach' },
          ])}
        />}
        {ended ? (
          <div className="panel-scroll">
            <Closing line={line} review={review!} side={side} moments={errors} rival={rival} onOpen={openPicture} onClose={back} />
          </div>
        ) : tab === 'moves' ? (
          <MoveList line={line} labels={review?.moves.map((m) => m.label)} current={trying !== null ? trying + 1 : onMain ? ply : -1} onSelect={goMain} pointable />
        ) : tab === 'choices' ? (
          <div className="panel-scroll">
            {attempt && !over ? (
              <p className="hint">Find it yourself first. Then you see here what other people play.</p>
            ) : (
              <Choices {...decision} best={decision.best ?? (live?.done ? live.line[0] : undefined)} onTry={choose}>
                {!attempt && seenPly > 0 && <button className="text-link" onClick={() => go(seenPly - 1)}>Instead of {shownLine.plies[seenPly - 1]!.san}?</button>}
              </Choices>
            )}
          </div>
        ) : tab === 'look' ? (
          <div className="panel-scroll">
            <LookCard fen={seen.fen} user={side} last={seen.last} quiet={!!attempt && !over} onMove={reading ? () => setTab('moments') : undefined} />
          </div>
        ) : tab === 'opening' && named ? (
          <div className="panel-scroll">
            <OpeningCard
              opening={named}
              line={shownLine}
              review={variation ? null : review}
              onAsk={askOpening}
              onPlay={() => {
                go(named.ply);
                setPlayingOn(true);
              }}
            />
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
            {side === null && !PHONE && <WhoAreYou game={game} />}
            {review && (
              <Moments
                line={line}
                review={review}
                side={side}
                moments={moments}
                current={trying ?? ply - 1}
                onOpen={(p, mine) => (mine ? tryAt(p) : goMain(p + 1))}
                onHabit={(p) => goMain(p + 1)}
                onPictures={errors.length ? () => showPictures(ply) : undefined}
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
            {side && review && !PHONE && <SideNote game={game} side={side} />}
          </div>
        )}
        <div className="panel-foot tools">
          <StepButtons ply={ply} last={shownLine.plies.length} onStep={go} />
          {!PHONE && (
            <div className="tool-row">
              <button onClick={() => setPlayingOn(true)} disabled={!!attempt || finished(fen) !== null}><Swords aria-hidden />Play on</button>
              <button onClick={() => setFlipped(!flipped)}><ArrowLeftRight aria-hidden />Turn</button>
            </div>
          )}
        </div>
      </aside>
      {playingOn && (
        <PlayOn
          from={{ startFen: shownLine.startFen, plies: shownLine.plies.slice(0, seenPly) }}
          color={side ?? turnOf(boardFen)}
          opponent={rival}
          onClose={() => setPlayingOn(false)}
        />
      )}
    </div>
  );
}

function Progress({ id }: { id: string }) {
  const { current, queue, failed, analyseNow } = useLibrary();
  const mine = current?.id === id;
  if (PHONE) return <p className="analysing">Your Mac has not gone through this game yet.</p>;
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
      <span className="meter"><i style={{ width: `${mine ? current.share * 100 : 0}%` }} /></span>
      {!mine && <button className="button" onClick={() => analyseNow(id)}>Analyse now</button>}
    </div>
  );
}

const isName = (name: string) => !/^(white|black|you|\?|unknown)$/i.test(name);

/** The way out when the app, or the user, picked the wrong player: first for this game only. */
function SideNote({ game, side }: { game: StoredGame; side: Color }) {
  const { setSide, claim } = useGames();
  const { addName, removeName, settings } = useSettings();
  const other = opposite(side);
  const known = (name: string) => settings.names.find((own) => own.toLowerCase() === name.toLowerCase());
  const fail = (error: Error) => toast(error.message, true);
  /** Another name is known as the user's own, although they were this player. */
  const wrong = !known(game[side]) && isName(game[side]) ? known(game[other]) : undefined;
  const rename = () => {
    removeName(wrong!);
    addName(game[side]);
    claim(game[side]).then((more) => toast(more ? `Found you in ${count(more, 'more game', 'more games')}` : `You are ${game[side]} from now on`), fail);
  };
  return (
    <p className="hint side-note">
      You had {COLOR_NAME[side]}{isName(game[side]) && `, as ${game[side]}`}. <button className="text-link" onClick={() => void setSide(game.id, other).catch(fail)}>I had {COLOR_NAME[other]}</button>
      {wrong && <> <button className="text-link" onClick={rename}>I am always {game[side]}, never {wrong}</button></>}
    </p>
  );
}

function WhoAreYou({ game }: { game: StoredGame }) {
  const { setSide, claim } = useGames();
  const addName = useSettings((s) => s.addName);
  const choose = async (color: Color) => {
    await setSide(game.id, color);
    if (!isName(game[color])) return;
    addName(game[color]);
    const more = await claim(game[color]);
    if (more) toast(`Found you in ${count(more, 'more game', 'more games')}`);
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
  onPictures,
}: {
  line: GameLine;
  review: Review;
  side: Color | null;
  moments: Moment[];
  current: number;
  onOpen: (ply: number, tryIt: boolean) => void;
  onHabit: (ply: number) => void;
  onPictures: (() => void) | undefined;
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
      {onPictures && <button className="button" onClick={onPictures}><LayoutGrid aria-hidden /> See them as pictures</button>}

      {habits.length > 0 && (
        <section className="habits">
          <h2>Habits</h2>
          <ul>
            {habits.map((habit) => (
              <li key={habit.id} className={habit.good ? 'good' : 'bad'}>
                {habit.good ? <Check aria-label="Good" /> : <X aria-label="To work on" />}
                <span>
                  {habit.text}
                  {habit.moves.map(({ ply, name, move }, i) => <Fragment key={ply}>{i ? ', ' : ': '}<MoveName move={move} onPlay={() => onHabit(ply)}>{name}</MoveName></Fragment>)}
                </span>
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
