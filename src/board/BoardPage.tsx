import { ArrowLeftRight, Copy, MessageCircleQuestion, RotateCcw, SquarePen, Swords, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { INITIAL_FEN, opposite, turnOf, type Color } from '../chess/core.ts';
import { epds, fenAt, lastMoveAt, moveLabel, sideAt, type Ply } from '../chess/game.ts';
import { exportPgn } from '../chess/pgn.ts';
import { describe } from '../chess/tactics.ts';
import { CoachPanel } from '../coach/CoachPanel.tsx';
import { contextKey, type CoachContext } from '../coach/facts.ts';
import { noteFor } from '../data/repertoire.ts';
import { LookCard } from '../look/LookCard.tsx';
import { WhyMate } from '../look/WhyMate.tsx';
import { useBook } from '../play/SetupView.tsx';
import { Choices } from '../review/Choices.tsx';
import { finished } from '../review/analyse.ts';
import { isGood, verdictOn } from '../review/choices.ts';
import { movesOf, sentences, trouble } from '../review/explain.ts';
import { describeScore, mateFor, type Score } from '../review/score.ts';
import { useLiveScore, type LiveScore } from '../review/useLiveScore.ts';
import { PlayOn } from '../rivals/PlayOn.tsx';
import { navigate, useRoute } from '../state/router.ts';
import { Board } from '../ui/Board.tsx';
import { Segmented, copyText, useKeys } from '../ui/bits.tsx';
import { Glyph, LABELS } from '../ui/labels.tsx';
import { MoveButton, MoveName, Say, stopPointing, usePointed, type Said } from '../ui/MoveName.tsx';
import { play, soundFor } from '../ui/sound.ts';
import { EvalBar, MoveList, PlayerStrip, StepButtons } from '../ui/table.tsx';
import { talkAbout } from '../ui/useWalk.ts';
import { branchesAt, freeBoard, fromLink, played, restored, switched, type FreeBoard } from './lines.ts';
import { SetUp } from './SetUp.tsx';
import { bringBack, open, put, useFree } from './store.ts';

type Tab = 'moves' | 'choices' | 'look' | 'ask';

/** A board to try things on: both sides move, any position can be set up, and every line is kept. */
export function BoardPage() {
  const { search } = useRoute();
  /** A position that is being put on the board by hand. */
  const [setting, setSetting] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const address = search.toString();
  // Links bring a position with them. From then on the board keeps what happens on it by itself.
  useEffect(() => {
    const wanted = fromLink(new URLSearchParams(address));
    if (!wanted) return;
    const next = restored(wanted);
    if (next) {
      open(next);
      setFlipped(turnOf(fenAt(next.line, 0)) === 'black');
    } else setSetting(wanted.fen);
    navigate('/board', { replace: true });
  }, [address]);
  const orientation: Color = flipped ? 'black' : 'white';

  if (setting !== null)
    return (
      <SetUp
        fen={setting}
        orientation={orientation}
        onCancel={() => setSetting(null)}
        onDone={(fen) => {
          if (fen !== useFree.getState().board.line.startFen) open(freeBoard(fen));
          setSetting(null);
        }}
      />
    );
  return <Free orientation={orientation} onTurn={() => setFlipped(!flipped)} onSetUp={setSetting} />;
}

/** What Stockfish thought of the positions seen so far, to compare a move with what was possible. */
const seen = new Map<string, Score>();
/** Before it has looked this far, its opinion changes too often to tell somebody about a mistake. */
const SURE = 13;
const sure = (live: LiveScore | null): live is LiveScore => live !== null && (live.done || live.depth >= SURE);

function Free({ orientation, onTurn, onSetUp }: { orientation: Color; onTurn: () => void; onSetUp: (fen: string) => void }) {
  const { board, before } = useFree();
  const { line, ply, others } = board;
  const fen = fenAt(line, ply);
  const last = line.plies.length;
  const book = useBook();
  const [tab, setTab] = useState<Tab>('moves');
  const [autoAsk, setAutoAsk] = useState(false);
  const [playingOn, setPlayingOn] = useState(false);
  const preview = usePointed((s) => s.move);
  const live = useLiveScore(fen, tab === 'choices');
  useEffect(() => {
    if (sure(live)) seen.set(fen, live.score);
  }, [fen, live]);

  const show = (next: FreeBoard) => {
    stopPointing();
    setAutoAsk(false);
    put(next);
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
    const keys: Record<string, () => void> = {
      ArrowLeft: () => go(ply - 1),
      ArrowRight: () => go(ply + 1),
      Home: () => go(0),
      End: () => go(last),
      f: onTurn,
    };
    const action = keys[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  });

  const opening = useMemo(() => (line.startFen === INITIAL_FEN && ply ? (book?.nameOf(epds(line).slice(0, ply + 1))?.name ?? null) : null), [book, line, ply]);
  const context = useMemo((): CoachContext => {
    const note = 'The student is trying out moves for both sides on an analysis board. This is not a game anybody played.';
    if (!ply) return { ...talkAbout(line, 0, { note, opening }), question: 'What should I be thinking about in this position?' };
    const { san } = line.plies[ply - 1]!;
    return talkAbout(line, ply, { note, opening, question: `What does ${san} do, and is it any good?` });
  }, [line, ply, opening]);
  const next = line.plies[ply];
  const boardFen = preview?.after ?? fen;
  const strip = (color: Color) => <PlayerStrip color={color} name={color === 'white' ? 'White' : 'Black'} fen={boardFen} active={turnOf(boardFen) === color} />;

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
        <header className="review-head free-head">
          <div>
            <h1>Free board</h1>
            <small>{opening ?? (line.startFen === INITIAL_FEN ? 'Move for both sides, as you like' : 'From a position of your own')}</small>
          </div>
          <button className="icon-button" title="Copy as PGN" aria-label="Copy as PGN" onClick={() => void copyText(exportPgn({ Event: 'Free board', White: 'White', Black: 'Black', Result: '*' }, line, others.map((plies) => ({ plies }))), 'PGN copied')}><Copy /></button>
        </header>

        <div className="told">
          {ply === 0 ? (
            <div className="card">
              <p>
                {last ? 'This is where it starts. Play something else from here, and the line you have is kept.'
                  : 'Try any idea here. Go back and play something else, and every line you tried is kept.'}
              </p>
              {!last && <p className="hint">You can also paste a position (FEN) or a few moves, such as 1. e4 e5 2. Nf3, with Cmd+V.</p>}
              <div className="row">
                <button className="button" onClick={() => onSetUp(line.startFen)}><SquarePen aria-hidden /> Set up a position</button>
                {before && <button className="button" onClick={bringBack}><RotateCcw aria-hidden /> What was here before</button>}
              </div>
            </div>
          ) : (
            <LastMove board={board} live={live} onAsk={tab === 'ask' ? undefined : () => { setAutoAsk(true); setTab('ask'); }} looking={tab === 'look'} />
          )}
        </div>

        <Segmented<Tab>
          label="View"
          value={tab}
          onChange={(value) => { setTab(value); setAutoAsk(false); stopPointing(); }}
          options={[{ value: 'moves', label: 'Moves' }, { value: 'choices', label: 'Choices' }, { value: 'look', label: 'Look' }, { value: 'ask', label: 'Coach' }]}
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
          <div className="tool-row">
            <button onClick={() => onSetUp(fen)}><SquarePen aria-hidden />Set up</button>
            <button onClick={() => setPlayingOn(true)} disabled={finished(fen) !== null}><Swords aria-hidden />Play on</button>
            <button onClick={onTurn}><ArrowLeftRight aria-hidden />Turn</button>
            <button onClick={() => open(freeBoard())} disabled={!last && line.startFen === INITIAL_FEN}><RotateCcw aria-hidden />Start over</button>
          </div>
        </div>
      </aside>
      {playingOn && <PlayOn from={{ startFen: line.startFen, plies: line.plies.slice(0, ply) }} color={turnOf(fen)} opponent={null} onClose={() => setPlayingOn(false)} />}
    </div>
  );
}

/** What the last move does, whether it was any good, and what comes next. */
function LastMove({ board: { line, ply }, live, onAsk, looking }: { board: FreeBoard; live: LiveScore | null; onAsk: (() => void) | undefined; looking: boolean }) {
  const [before, after] = [fenAt(line, ply - 1), fenAt(line, ply)];
  const { uci, san } = line.plies[ply - 1]!;
  const side = sideAt(line, ply - 1);
  const was = seen.get(before);
  const label = was && sure(live) ? verdictOn(was, live.score, side) : null;
  const wrong = label !== null && !isGood(label);
  const said = useMemo((): Said => {
    const why = wrong && live ? trouble(before, uci, live.line, mateFor(live.score, opposite(side))) : [];
    if (why.length) return why;
    const note = line.startFen === INITIAL_FEN ? noteFor(line.plies.slice(0, ply).map((p) => p.san)) : null;
    return sentences(note ?? describe(before, [uci], lastMoveAt(line, ply - 1)));
    // A longer look at the same move changes its score all the time, and the text only with the verdict.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line, ply, wrong, live?.line[0]]);
  return (
    <div className={`card verdict-card${wrong ? ' error' : ''}`} style={label ? ({ '--tone': LABELS[label].tone } as React.CSSProperties) : undefined}>
      <h3>
        {label && wrong && <Glyph label={label} />}
        <MoveName move={{ fen: before, uci, kind: wrong ? 'played' : 'best' }}>{moveLabel(line, ply - 1)}{san}</MoveName>
        {label && wrong && <span>{LABELS[label].name}</span>}
      </h3>
      {said.length > 0 && <p><Say said={said} /></p>}
      {live && (
        <p className="hint">
          {describeScore(live.score)}.{' '}
          {live.line.length > 0 && <>Stockfish would go on with <Say said={movesOf(after, live.line, 3, 'best')} />.</>}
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
                    <MoveButton key={at} move={{ fen: fenAt(own, at), uci: p.uci }} onClick={() => onShow(plies, at + 1)}>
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
