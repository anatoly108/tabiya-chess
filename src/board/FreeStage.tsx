import { ArrowLeftRight, MessageCircleQuestion, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { COLOR_NAME, INITIAL_FEN, opposite, positionFromFen, turnOf, type Color } from '../chess/core.ts';
import { epds, fenAt, lastMoveAt, moveLabel, sideAt, type Ply } from '../chess/game.ts';
import type { Previous } from '../chess/tactics.ts';
import { canAsk } from '../coach/canAsk.ts';
import { CoachPanel } from '../coach/CoachPanel.tsx';
import { contextKey, type CoachContext } from '../coach/facts.ts';
import { noteFor } from '../data/repertoire.ts';
import { LookCard } from '../look/LookCard.tsx';
import { WhyMate } from '../look/WhyMate.tsx';
import { viewsHere } from '../phone/here.ts';
import { useBook } from '../play/SetupView.tsx';
import { Choices } from '../review/Choices.tsx';
import type { Label } from '../review/analyse.ts';
import { aboutMove, isGood, verdictOn } from '../review/choices.ts';
import { movesOf, playIt, tells } from '../review/explain.ts';
import { describeScore, leadOf } from '../review/score.ts';
import { useLiveScore, type LiveScore } from '../review/useLiveScore.ts';
import { Board } from '../ui/Board.tsx';
import { Segmented, useKeys } from '../ui/bits.tsx';
import { Glyph, LABELS } from '../ui/labels.tsx';
import { MoveButton, MoveName, Say, Term, stopPointing, usePointed, type Said } from '../ui/MoveName.tsx';
import { play, soundFor } from '../ui/sound.ts';
import { EvalBar, MoveList, PlayerStrip, StepButtons } from '../ui/table.tsx';
import { showBoard } from '../ui/touch.ts';
import { talkAbout } from '../ui/useWalk.ts';
import { branchesAt, played, switched, type FreeBoard } from './lines.ts';

type Tab = 'moves' | 'choices' | 'look' | 'ask';

/** What Stockfish thought of the positions seen so far, to compare a move with what was possible. */
const seen = new Map<string, LiveScore>();
/** Before it has looked this far, its opinion changes too often to tell somebody about a mistake. */
const SURE = 13;
const sure = (live: LiveScore | null): live is LiveScore => live !== null && (live.done || live.depth >= SURE);

/** What a move is worth next to the best one. Null until Stockfish has looked about as far as it did before the move. */
function verdictFor(was: LiveScore | undefined, { fen, uci }: { fen: string; uci: string }, live: LiveScore | null, previous: Previous): Label | null {
  if (!was || !sure(live)) return null;
  if (was.line[0] === uci) return 'best';
  return live.done || live.depth >= was.depth - 2 ? verdictOn(fen, was, { score: live.score, line: [uci, ...live.line] }, previous) : null;
}

/** How it ended, when the position is the end of a game. */
function endOf(fen: string): string | null {
  const pos = positionFromFen(fen);
  return (
    pos.isCheckmate() ? `Checkmate. ${COLOR_NAME[opposite(pos.turn)]} has won.`
    : pos.isStalemate() ? 'Stalemate. The game is a draw.'
    : pos.isInsufficientMaterial() ? 'A draw: with these pieces nobody can give checkmate.'
    : null
  );
}

/** A board on which both sides can be moved, with everything there is to look at beside it. */
export function FreeStage({
  board,
  onBoard,
  orientation,
  onTurn,
  onLeave,
  title,
  about,
  before,
  after,
  begin,
  note,
  tools,
}: {
  board: FreeBoard;
  onBoard: (board: FreeBoard) => void;
  orientation: Color;
  onTurn: () => void;
  /** What Escape does. */
  onLeave?: () => void;
  title: string;
  /** Under the title, unless the moves are a known opening. */
  about: string;
  /** Buttons before and after the title. */
  before?: ReactNode;
  after?: ReactNode;
  /** Said in the first position, where there is no move to talk about. */
  begin: ReactNode;
  /** Told to the coach. */
  note: string;
  /** More buttons under the board. */
  tools: (now: { fen: string; turn: ReactNode }) => ReactNode;
}) {
  const { line, ply, others } = board;
  const fen = fenAt(line, ply);
  const last = line.plies.length;
  const book = useBook();
  const [tab, setTab] = useState<Tab>('moves');
  const [autoAsk, setAutoAsk] = useState(false);
  const preview = usePointed((s) => s.move);
  const live = useLiveScore(fen, tab === 'choices');
  useEffect(() => {
    if (sure(live)) seen.set(fen, live);
  }, [fen, live]);

  const show = (next: FreeBoard) => {
    stopPointing();
    setAutoAsk(false);
    onBoard(next);
  };
  const go = (to: number) => {
    const next = Math.max(0, Math.min(last, to));
    if (next === ply + 1) play(soundFor(line.plies[ply]!.san));
    show({ ...board, ply: next });
  };
  const move = (uci: string) => {
    const next = played(board, uci);
    if (!next) return;
    play(soundFor(next.line.plies[ply]!.san));
    show(next);
  };
  useKeys((event) => {
    const keys: Record<string, (() => void) | undefined> = {
      ArrowLeft: () => go(ply - 1),
      ArrowRight: () => go(ply + 1),
      Home: () => go(0),
      End: () => go(last),
      Escape: onLeave,
      f: onTurn,
    };
    const action = keys[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  });

  const opening = useMemo(() => (line.startFen === INITIAL_FEN && ply ? (book?.nameOf(epds(line).slice(0, ply + 1))?.name ?? null) : null), [book, line, ply]);
  const context = useMemo((): CoachContext => {
    if (!ply) return { ...talkAbout(line, 0, { note, opening }), question: 'What should I be thinking about in this position?' };
    const { san } = line.plies[ply - 1]!;
    return talkAbout(line, ply, { note, opening, question: `What does ${san} do, and is it any good?` });
  }, [line, ply, note, opening]);
  const next = line.plies[ply];
  const end = useMemo(() => endOf(fen), [fen]);
  const boardFen = preview?.after ?? fen;
  const strip = (color: Color) => <PlayerStrip color={color} name={COLOR_NAME[color]} fen={boardFen} active={turnOf(boardFen) === color} />;

  return (
    <div className="stage review">
      <section className="table">
        <div className="table-in with-bar">
          {strip(opposite(orientation))}
          <EvalBar score={live?.score ?? null} orientation={orientation} />
          <Board
            fen={boardFen}
            orientation={orientation}
            lastMove={preview ? preview.uci : (line.plies[ply - 1]?.uci ?? null)}
            movable={preview ? null : 'both'}
            onMove={move}
            shapes={preview ? [{ from: preview.uci.slice(0, 2), to: preview.uci.slice(2, 4), kind: preview.kind }] : []}
          />
          {strip(orientation)}
        </div>
      </section>

      <aside className="panel">
        <header className={`review-head${before ? '' : ' free-head'}`}>
          {before}
          <div>
            <h1>{title}</h1>
            <small>{opening ?? about}</small>
          </div>
          {after}
        </header>

        <div className="told">
          {ply === 0 ? (
            <div className="card">
              {end && (
                <>
                  <h3>{end}</h3>
                  <WhyMate key={fen} fen={fen} user={null} />
                </>
              )}
              {begin}
            </div>
          ) : (
            <LastMove board={board} live={live} onAsk={tab === 'ask' || !canAsk(context) ? undefined : () => { setAutoAsk(true); setTab('ask'); }} looking={tab === 'look'} />
          )}
        </div>

        <Segmented<Tab>
          label="View"
          value={tab}
          onChange={(value) => { setTab(value); setAutoAsk(false); stopPointing(); }}
          options={viewsHere([{ value: 'moves', label: 'Moves' }, { value: 'choices', label: 'Choices' }, { value: 'look', label: 'Look' }, { value: 'ask', label: 'Coach' }])}
        />
        {tab === 'moves' ? (
          <>
            {last > 0 ? <MoveList line={line} current={ply} onSelect={go} pointable /> : <div className="moves" />}
            {others.length > 0 && <Others board={board} onShow={(plies, to) => show(switched(board, plies, to))} onDrop={(plies) => show({ ...board, others: others.filter((one) => one !== plies) })} />}
          </>
        ) : (
          <div className="panel-scroll">
            {tab === 'look' ? (
              <LookCard fen={fen} user={null} last={lastMoveAt(line, ply)} />
            ) : tab === 'choices' ? (
              <Choices fen={fen} previous={lastMoveAt(line, ply)} played={next ? { uci: next.uci, tag: 'tried' } : null} best={live?.done ? live.line[0] : undefined} onTry={move}>
                {ply > 0 && <button className="text-link" onClick={() => go(ply - 1)}>Instead of {line.plies[ply - 1]!.san}?</button>}
              </Choices>
            ) : (
              <CoachPanel
                key={contextKey(context)}
                threadKey={`board|${contextKey(context)}`}
                context={context}
                suggestions={['What is a good plan here, for each side?', 'What should I look at in this position?']}
                onPlay={(linked) => {
                  // The moves of an answer belong to the position before the last move, or to the one after it.
                  const at = [ply, ply - 1].find((n) => n >= 0 && fenAt(line, n) === linked.from);
                  if (at === undefined) return;
                  const there = linked.line.reduce<FreeBoard | null>((now, uci) => now && played(now, uci), { ...board, ply: at });
                  if (there) show(there);
                }}
                autoAsk={autoAsk}
              />
            )}
          </div>
        )}
        <div className="panel-foot tools">
          <StepButtons ply={ply} last={last} onStep={go} />
          <div className="tool-row">{tools({ fen, turn: <button onClick={onTurn}><ArrowLeftRight aria-hidden />Turn</button> })}</div>
        </div>
      </aside>
    </div>
  );
}

/** What the last move does, whether it was any good, and what comes next. */
function LastMove({ board: { line, ply }, live, onAsk, looking }: { board: FreeBoard; live: LiveScore | null; onAsk: (() => void) | undefined; looking: boolean }) {
  const [before, after] = [fenAt(line, ply - 1), fenAt(line, ply)];
  const { uci, san } = line.plies[ply - 1]!;
  const side = sideAt(line, ply - 1);
  const was = seen.get(before);
  const label = useMemo(() => verdictFor(was, { fen: before, uci }, live, lastMoveAt(line, ply - 1)), [was, before, uci, live, line, ply]);
  const wrong = label !== null && !isGood(label);
  const said = useMemo((): Said => {
    const previous = lastMoveAt(line, ply - 1);
    if (wrong) return aboutMove(before, uci, { score: live!.score, line: [uci, ...live!.line] }, label, was!, previous);
    const note = line.startFen === INITIAL_FEN ? noteFor(line.plies.slice(0, ply).map((p) => p.san)) : null;
    return note ? [note] : tells(before, [uci], previous, live ? leadOf(live.score, side) : undefined);
    // A longer look at the same move changes its score all the time, and the text only with the verdict.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line, ply, label, live?.line[0]]);
  return (
    <div className={`card verdict-card${wrong ? ' error' : ''}`} style={label ? ({ '--tone': LABELS[label].tone } as React.CSSProperties) : undefined}>
      <h3>
        {label && wrong && <Glyph label={label} />}
        <MoveName move={{ fen: before, uci, kind: wrong ? 'played' : 'best' }}>{moveLabel(line, ply - 1)}{san}</MoveName>
        {label && wrong && <span><Term id={`label-${label}`}>{LABELS[label].name}</Term></span>}
      </h3>
      {said.length > 0 && <p><Say said={said} /></p>}
      {live && (
        <p className="hint">
          {describeScore(live.score)}.{' '}
          {live.line.length > 0 && <>Stockfish would go on with <Say said={[...movesOf(after, live.line, 3, 'best'), '.', ...playIt(after, live.line, 'best', 5)]} /></>}
        </p>
      )}
      <div className="row">
        {onAsk && <button className="button" onClick={onAsk}><MessageCircleQuestion aria-hidden /> Why?</button>}
        {!looking && <WhyMate key={after} fen={after} user={null} />}
      </div>
    </div>
  );
}

/** The lines that were tried before, from where they leave the one on the board. */
function Others({ board: { line, others }, onShow, onDrop }: { board: FreeBoard; onShow: (plies: Ply[], ply: number) => void; onDrop: (plies: Ply[]) => void }) {
  return (
    <section className="other-lines">
      <h2>Also tried</h2>
      <ul>
        {others.map((plies) => {
          const base = branchesAt(line, plies);
          const own = { startFen: line.startFen, plies };
          return (
            <li key={plies.map((p) => p.uci).join()}>
              <p>
                {plies.slice(base).map((p, i) => {
                  const at = base + i;
                  return (
                    <MoveButton key={at} move={{ fen: fenAt(own, at), uci: p.uci }} onClick={() => { onShow(plies, at + 1); showBoard(); }}>
                      {i === 0 || sideAt(own, at) === 'white' ? moveLabel(own, at) : ''}{p.san}
                    </MoveButton>
                  );
                })}
              </p>
              <button className="icon-button" aria-label="Forget this line" title="Forget this line" onClick={() => onDrop(plies)}><X /></button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
