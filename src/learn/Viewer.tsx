import { ArrowLeft, ArrowLeftRight, Lightbulb, MessageCircleQuestion, Pause, Play, Swords, Target } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { opposite, turnOf, type Color } from '../chess/core.ts';
import { clockAt, fenAt, lastMoveAt, moveLabel, sideAt } from '../chess/game.ts';
import { canAsk } from '../coach/canAsk.ts';
import { Answer, CoachPanel } from '../coach/CoachPanel.tsx';
import { contextKey, type CoachContext } from '../coach/facts.ts';
import type { LinkedMove } from '../coach/links.ts';
import { LookCard } from '../look/LookCard.tsx';
import { WhyMate } from '../look/WhyMate.tsx';
import { PHONE, viewsHere } from '../phone/here.ts';
import { finished } from '../review/analyse.ts';
import { Choices } from '../review/Choices.tsx';
import { pointing } from '../review/explain.ts';
import { useLiveScore } from '../review/useLiveScore.ts';
import { VariationCard } from '../review/VariationCard.tsx';
import { PlayOn } from '../rivals/PlayOn.tsx';
import { Board } from '../ui/Board.tsx';
import { Link, Segmented, useKeys } from '../ui/bits.tsx';
import { Glyph } from '../ui/labels.tsx';
import { MoveName, Say, Term, stopPointing, usePointed } from '../ui/MoveName.tsx';
import { EvalBar, MoveList, PlayerStrip, StepButtons } from '../ui/table.tsx';
import { showFromTop } from '../ui/touch.ts';
import { TRIED, talkAbout, useWalk } from '../ui/useWalk.ts';
import type { Show } from './show.ts';

type Tab = 'moves' | 'choices' | 'look' | 'ask';

/** Time to look at the board, and to read what is said about it. */
const pauseFor = (text: string) => 1300 + text.length * 48;

/** Goes through a game that others played: by itself, move by move, or down any side road. */
export function Viewer({ show, start, back, onFind, end }: { show: Show; start: number; back: string; onFind: () => void; /** What to do after the last move. */ end?: ReactNode }) {
  const { line, hero, name, notes } = show;
  const walk = useWalk(line, start);
  const { ply, variation, shown, fen, onMain } = walk;
  const [tab, setTab] = useState<Tab>('moves');
  const [playing, setPlaying] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [playingOn, setPlayingOn] = useState(false);
  const [autoAsk, setAutoAsk] = useState(false);
  /** The question being talked about while its moves are played through on the board. */
  const [pinned, setPinned] = useState<CoachContext | null>(null);
  const preview = usePointed((s) => s.move);
  const pointing = usePointed((s) => s.move !== null || s.spot !== null);
  const live = useLiveScore(fen, tab === 'choices');
  const orientation = flipped ? opposite(hero) : hero;
  const last = line.plies.length;

  const { go: step } = walk;
  useEffect(() => {
    if (!playing || pointing) return;
    if (ply >= last) return setPlaying(false);
    const timer = setTimeout(() => step(ply + 1), ply ? pauseFor(notes[ply - 1] ?? show.effect(ply - 1) ?? '') : 500);
    return () => clearTimeout(timer);
    // `step` is new on every render and always does the same from the same move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, pointing, ply, last, show]);

  // In a game that is still on, whoever is at its last move goes along with the new ones.
  const length = useRef(last);
  useEffect(() => {
    const before = length.current;
    length.current = last;
    if (last > before && ply === before && onMain) step(last);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last]);

  const settle = () => {
    setPlaying(false);
    setPinned(null);
    setAutoAsk(false);
  };
  const go = (to: number) => {
    settle();
    walk.go(to);
  };
  const goMain = (to: number) => {
    settle();
    walk.goMain(to);
  };
  const explore = (uci: string) => {
    settle();
    walk.explore(uci);
  };
  const togglePlaying = () => {
    if (!playing && (variation || ply >= last)) walk.goMain(variation ? variation.base : 0);
    setPinned(null);
    setPlaying(!playing);
    if (!playing) showFromTop('.told');
  };
  useKeys((event) => {
    const keys: Record<string, () => void> = {
      ArrowLeft: () => go(ply - 1),
      ArrowRight: () => go(ply + 1),
      Home: () => goMain(0),
      End: () => goMain(last),
      f: () => setFlipped(!flipped),
      Escape: () => variation && goMain(variation.base),
      ' ': togglePlaying,
    };
    const action = keys[event.key];
    if (!action || (event.key === ' ' && (event.target as HTMLElement).closest('button, a'))) return;
    event.preventDefault();
    action();
  });

  const context = useMemo((): CoachContext => {
    if (!onMain) return talkAbout(shown, ply, { note: TRIED });
    if (!ply) return talkAbout(line, 0, { note: show.note });
    const { san } = line.plies[ply - 1]!;
    return talkAbout(line, ply, { note: show.note, question: sideAt(line, ply - 1) === hero ? `Why did ${name} play ${san}?` : `What is the idea behind ${san}, and is it any good?` });
  }, [show, line, shown, ply, onMain, hero, name]);
  const talk = pinned ?? context;

  /** Plays a line out of a text on the board. The game stays as it was. */
  const follow = (about: CoachContext) => (move: LinkedMove) => {
    if (walk.follow(about, move)) {
      setPlaying(false);
      setPinned(about);
      setAutoAsk(false);
    }
  };

  /** The players stopped before it was over, which is the hardest part to understand. */
  const atTheEnd: CoachContext | null = show.ask ? { ...talkAbout(line, 0), fen: fenAt(line, last), history: line.plies.map((p) => p.san), previous: lastMoveAt(line, last), note: show.note, question: show.ask } : null;
  const whyStop = () => {
    setPlaying(false);
    setPinned(atTheEnd);
    setAutoAsk(true);
    setTab('ask');
  };

  const nextPly = (onMain ? line : shown).plies[ply];
  const next = nextPly ? { uci: nextPly.uci, tag: !onMain ? 'tried' : turnOf(fen) === hero ? name : 'played' } : null;
  const choose = (uci: string) => {
    settle();
    walk.follow({ fen, played: null, best: null }, { from: fen, line: [uci] });
  };

  const boardFen = preview?.after ?? fen;
  const strip = (color: Color) => (
    <PlayerStrip color={color} name={show[color]} detail={titled(show.detail?.[color])} fen={boardFen} clock={clockAt(shown, ply, color)} active={turnOf(boardFen) === color} />
  );
  const { base } = variation ?? { base: 0 };

  return (
    <div className="stage review">
      <section className="table">
        <div className="table-in with-bar">
          {strip(opposite(orientation))}
          <EvalBar score={live?.score ?? null} orientation={orientation} />
          <Board
            fen={boardFen}
            orientation={orientation}
            lastMove={preview ? preview.uci : (shown.plies[ply - 1]?.uci ?? null)}
            movable={preview ? null : 'both'}
            onMove={explore}
            shapes={preview ? [{ from: preview.uci.slice(0, 2), to: preview.uci.slice(2, 4), kind: preview.kind }] : []}
          />
          {strip(orientation)}
        </div>
      </section>

      <aside className="panel">
        <header className="review-head">
          <Link to={back} className="icon-button"><ArrowLeft aria-label="Back" /></Link>
          <div>
            <h1>{show.title}</h1>
            <small>{show.white} vs {show.black}, {show.about}</small>
          </div>
        </header>

        <div className="told">
          {variation ? (
            <VariationCard walk={walk} live={live} onBack={() => goMain(base)} onPlayOn={PHONE ? undefined : () => setPlayingOn(true)} />
          ) : ply === 0 ? (
            <div className="card">
              <Answer text={show.story} starts={[fenAt(line, show.turn ?? 0)]} onPlay={() => goMain(show.turn! + 1)} />
              <div className="row">
                {show.guess.length > 0 && <button className="button primary" onClick={onFind}><Target aria-hidden /> Find {name}’s {show.guess.length > 1 ? 'moves' : 'move'}</button>}
                <button className={`button${show.guess.length ? '' : ' primary'}`} onClick={togglePlaying}><Play aria-hidden /> Watch</button>
              </div>
            </div>
          ) : (
            <MoveCard show={show} ply={ply} onPlay={follow(context)}>
              {ply === last && <p className="remember"><Lightbulb aria-hidden /><span><Say said={show.lesson} /></span></p>}
              <div className="row">
                {ply === last && atTheEnd && !PHONE && (
                  <>
                    {canAsk(atTheEnd) && <button className="button" onClick={whyStop}><MessageCircleQuestion aria-hidden /> Why give up here?</button>}
                    <button className="button" onClick={() => setPlayingOn(true)}><Swords aria-hidden /> Win it yourself</button>
                  </>
                )}
                {ply === last ? end : tab !== 'ask' && canAsk(context) && <button className="button" onClick={() => { setPlaying(false); setAutoAsk(true); setTab('ask'); }}><MessageCircleQuestion aria-hidden /> Why?</button>}
                {tab !== 'look' && <WhyMate key={fen} fen={fen} user={null} />}
              </div>
            </MoveCard>
          )}
        </div>

        <Segmented<Tab>
          label="View"
          value={tab}
          onChange={(value) => { setTab(value); setAutoAsk(false); stopPointing(); }}
          options={viewsHere([{ value: 'moves', label: 'Moves' }, { value: 'choices', label: 'Choices' }, { value: 'look', label: 'Look' }, { value: 'ask', label: 'Coach' }])}
        />
        {tab === 'moves' ? (
          <MoveList line={line} labels={show.labels} current={onMain ? ply : -1} onSelect={goMain} pointable />
        ) : (
          <div className="panel-scroll">
            {tab === 'look' ? (
              <LookCard fen={fen} user={null} last={lastMoveAt(shown, ply)} />
            ) : tab === 'choices' ? (
              <Choices fen={fen} previous={lastMoveAt(shown, ply)} played={next} best={live?.done ? live.line[0] : undefined} onTry={choose}>
                {ply > 0 && <button className="text-link" onClick={() => go(ply - 1)}>Instead of {shown.plies[ply - 1]!.san}?</button>}
              </Choices>
            ) : (
              <CoachPanel
                key={contextKey(talk)}
                threadKey={`learn|${contextKey(talk)}`}
                context={talk}
                suggestions={['What should I look at in this position?', 'How can I use this idea in my own games?']}
                onPlay={follow(talk)}
                autoAsk={autoAsk}
              />
            )}
          </div>
        )}
        <div className="panel-foot tools">
          <StepButtons ply={ply} last={shown.plies.length} onStep={go} />
          <div className="tool-row">
            <button aria-pressed={playing} onClick={togglePlaying}>{playing ? <Pause aria-hidden /> : <Play aria-hidden />}{playing ? 'Pause' : 'Watch'}</button>
            {show.guess.length > 0 && <button onClick={onFind}><Target aria-hidden />Find the moves</button>}
            {!PHONE && <button onClick={() => setPlayingOn(true)} disabled={finished(fen) !== null}><Swords aria-hidden />Play on</button>}
            <button onClick={() => setFlipped(!flipped)}><ArrowLeftRight aria-hidden />Turn</button>
          </div>
        </div>
      </aside>
      {playingOn && (
        <PlayOn from={{ startFen: shown.startFen, plies: shown.plies.slice(0, ply) }} color={hero} opponent={null} onClose={() => setPlayingOn(false)} />
      )}
    </div>
  );
}

/** What a move is about: the note on it, or else what can be seen on the board. */
function MoveCard({ show, ply, onPlay, children }: { show: Show; ply: number; onPlay: (move: LinkedMove) => void; children: ReactNode }) {
  const { line, notes, effect, key, labels } = show;
  const [before, after] = [fenAt(line, ply - 1), fenAt(line, ply)];
  const { uci, san } = line.plies[ply - 1]!;
  const note = notes[ply - 1];
  const said = useMemo(() => (note ? [] : pointing(before, uci, effect(ply - 1))), [note, effect, before, uci, ply]);
  return (
    <div className="card verdict-card">
      <h3>
        {labels[ply - 1] && <Glyph label={labels[ply - 1]!} />}
        <MoveName move={{ fen: before, uci }}>{moveLabel(line, ply - 1)}{san}</MoveName>
        {key === ply - 1 && <span>{show.keyName}</span>}
      </h3>
      {note ? <Answer text={note} starts={[after, before]} onPlay={onPlay} /> : said.length > 0 && <p><Say said={said} /></p>}
      {children}
    </div>
  );
}

/** "GM 2650", with an explanation of the letters. */
function titled(detail = ''): ReactNode {
  const title = /^W?[A-Z]M\b/.exec(detail)?.[0];
  return title ? <><Term id="titles">{title}</Term>{detail.slice(title.length)}</> : detail;
}
