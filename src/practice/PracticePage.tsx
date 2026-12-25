import { ArrowLeft, ArrowRight, CalendarCheck, Sparkles, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Mistake, MistakeKind } from '../../shared/types.ts';
import { inWords, opposite, type Color } from '../chess/core.ts';
import { fenAt } from '../chess/game.ts';
import { importPgn } from '../chess/pgn.ts';
import { CoachPanel } from '../coach/CoachPanel.tsx';
import { contextKey, type CoachContext } from '../coach/facts.ts';
import { lessonById, type Lesson } from '../data/repertoire.ts';
import { mayLeave } from '../play/controller.ts';
import { targetFor } from '../play/openings.ts';
import { usePlay } from '../play/store.ts';
import { api } from '../state/api.ts';
import { useLibrary } from '../state/library.ts';
import { navigate } from '../state/router.ts';
import { useSettings } from '../state/settings.ts';
import { Board, type Shape } from '../ui/Board.tsx';
import { Link, useKeys } from '../ui/bits.tsx';
import { LABELS } from '../ui/labels.tsx';
import { MoveName, usePointed } from '../ui/MoveName.tsx';
import { ExerciseCard } from './ExerciseCard.tsx';
import { mistakeExercise, useExercise, type Exercise } from './exercise.ts';
import { PATTERNS, loadPuzzles, puzzleExercise, type Puzzle } from './patterns.ts';

const KINDS: { kind: MistakeKind; name: string; about: string }[] = [
  { kind: 'missed-mate', name: 'Missed checkmates', about: 'You could have ended the game here' },
  { kind: 'blunder', name: 'Blunders', about: 'The moves that cost you the most' },
  { kind: 'missed-chance', name: 'Missed chances', about: 'Your opponent slipped and got away with it' },
];
const SESSION = 10;

type Card =
  | { from: 'game'; mistake: Mistake }
  | { from: 'pattern'; pattern: string; puzzle: Puzzle };

const due = (mistakes: Mistake[], kind?: MistakeKind) =>
  mistakes
    .filter((m) => (!kind || m.kind === kind) && m.dueAt <= Date.now())
    .sort((a, b) => a.box - b.box || a.dueAt - b.dueAt);

function patternCards(pattern: string, puzzles: Puzzle[], solved: string[], count: number): Card[] {
  const known = new Set(solved);
  const fresh = puzzles.filter(([id]) => !known.has(id));
  return (fresh.length ? fresh : puzzles).slice(0, count).map((puzzle) => ({ from: 'pattern', pattern, puzzle }));
}

export function PracticePage({ deck }: { deck: string | null }) {
  return deck ? <Session deck={deck} /> : <Decks />;
}

function Decks() {
  const { mistakes, games, loaded, queue } = useLibrary();
  const { patterns, openings } = useSettings();
  const start = usePlay((s) => s.start);
  const { setup } = useSettings((s) => s.settings);
  const test = async (lesson: Lesson) => {
    if (!(await mayLeave())) return;
    start({ ...setup, color: opposite(lesson.bot), openings: [lesson.id], guide: 'test' }, targetFor(lesson.id, null));
    navigate('/');
  };
  const waiting = due(mistakes).length;
  const learned = Object.entries(openings)
    .flatMap(([key, progress]) => {
      const lesson = lessonById(key);
      return lesson ? [{ lesson, progress }] : [];
    })
    .sort((a, b) => a.progress.clean - b.progress.clean || a.progress.last - b.progress.last);

  return (
    <div className="page">
      <header className="page-head">
        <h1>Practice</h1>
      </header>

      <Link to="/practice/today" className="today">
        <CalendarCheck aria-hidden />
        <span>
          <strong>Today’s ten</strong>
          <small>
            {waiting ? `${Math.min(waiting, 6)} from your own games, the rest are patterns` : 'Patterns that come up in every game'}
          </small>
        </span>
        <ArrowRight aria-hidden />
      </Link>

      <section>
        <h2>From your games</h2>
        <div className="decks">
          {KINDS.map(({ kind, name, about }) => {
            const all = mistakes.filter((m) => m.kind === kind);
            const now = due(mistakes, kind).length;
            const body = (
              <>
                <i className="deck-tone" style={{ background: LABELS[kind].tone }}>{LABELS[kind].glyph}</i>
                <strong>{name}</strong>
                <small>{all.length ? (now ? `${now} to practise` : 'All done for now') : about}</small>
                <Boxes mistakes={all} tone={LABELS[kind].tone} />
              </>
            );
            return all.length ? (
              <Link key={kind} to={`/practice/${kind}`} className="deck">{body}</Link>
            ) : (
              <div key={kind} className="deck empty">{body}</div>
            );
          })}
        </div>
        {loaded && !mistakes.length && (
          <p className="hint">
            {queue.length ? (
              'Your games are being analysed. Positions to practise appear here as they are found.'
            ) : games.length ? (
              <>Nothing yet. Games need to be analysed, and Tabiya needs to know which player was you. <Link to="/games">Check your games</Link></>
            ) : (
              <><Link to="/games">Import your chess.com games</Link> and your own mistakes turn into exercises.</>
            )}
          </p>
        )}
      </section>

      <section>
        <h2>Patterns</h2>
        <div className="decks patterns">
          {PATTERNS.map((pattern) => {
            const solved = patterns[pattern.id]?.solved.length ?? 0;
            return (
              <Link key={pattern.id} to={`/practice/${pattern.id}`} className="deck">
                <strong>{pattern.name}</strong>
                <small>{pattern.idea}</small>
                <span className="meter" aria-label={`${solved} of 90 solved`}><i style={{ width: `${(solved / 90) * 100}%` }} /></span>
              </Link>
            );
          })}
        </div>
      </section>

      {learned.length > 0 && (
        <section>
          <h2>Openings you are learning</h2>
          <ul className="learned">
            {learned.map(({ lesson, progress }) => (
              <li key={lesson.id}>
                <span>
                  <strong>{lesson.name}</strong>
                  <small>
                    {progress.clean >= 3 ? 'You know this one' : `${progress.clean} of 3 clean runs from memory`}
                  </small>
                </span>
                <button
                  className="button"
                  onClick={() => void test(lesson)}
                >
                  Test me
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** How well the deck is known: each position moves from left to right as it is remembered. */
function Boxes({ mistakes, tone }: { mistakes: Mistake[]; tone: string }) {
  if (!mistakes.length) return null;
  const known = mistakes.filter((m) => m.box >= 3).length;
  return (
    <span className="meter" aria-label={`${known} of ${mistakes.length} remembered`}>
      <i style={{ width: `${(known / mistakes.length) * 100}%`, background: tone }} />
    </span>
  );
}

async function buildCards(deck: string, mistakes: Mistake[]): Promise<Card[]> {
  const { patterns } = useSettings.getState();
  const own = (list: Mistake[]): Card[] => list.map((mistake) => ({ from: 'game', mistake }));
  if (KINDS.some((k) => k.kind === deck)) {
    const kind = deck as MistakeKind;
    const ready = due(mistakes, kind);
    // Nothing is due, but the user came to practise: go through them anyway.
    return own((ready.length ? ready : mistakes.filter((m) => m.kind === kind)).slice(0, SESSION));
  }
  const puzzles = await loadPuzzles();
  if (deck !== 'today') {
    const list = puzzles[deck];
    return list ? patternCards(deck, list, patterns[deck]?.solved ?? [], SESSION) : [];
  }
  const mine = own(due(mistakes).slice(0, 6));
  // The first patterns are the easiest; harder ones join as those are solved.
  const open = PATTERNS.filter((_, i) => i < 4 || (patterns[PATTERNS[i - 3]!.id]?.solved.length ?? 0) >= 5);
  const needed = SESSION - mine.length;
  const byPattern = open.map((p) => patternCards(p.id, puzzles[p.id]!, patterns[p.id]?.solved ?? [], needed));
  const mixed: Card[] = [];
  for (let i = 0; mixed.length < needed && i < needed; i++)
    for (const cards of byPattern) if (cards[i] && mixed.length < needed) mixed.push(cards[i]!);
  // One of your own, then a pattern, and so on.
  return Array.from({ length: SESSION }, (_, i) => [mine[i], mixed[i]]).flat().filter((c) => c !== undefined);
}

function Session({ deck }: { deck: string }) {
  const { loaded } = useLibrary();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<boolean[]>([]);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!loaded) return;
    let live = true;
    void buildCards(deck, useLibrary.getState().mistakes).then((list) => {
      if (!live) return;
      setCards(list);
      setIndex(0);
      setResults([]);
    });
    return () => {
      live = false;
    };
  }, [deck, loaded, round]);

  const title =
    deck === 'today' ? 'Today’s ten' : (KINDS.find((k) => k.kind === deck)?.name ?? PATTERNS.find((p) => p.id === deck)?.name ?? 'Practice');
  if (!cards) return <div className="page" aria-busy="true" />;
  const card = cards[index];
  if (!card)
    return (
      <div className="page finished">
        <Trophy aria-hidden />
        <h1>{cards.length ? `${results.filter(Boolean).length} of ${cards.length} at the first try` : 'Nothing to practise here'}</h1>
        <p>{!cards.length ? 'Import some games, or pick a pattern instead.' : !cards.some((c) => c.from === 'game') ? 'The ones you missed stay in the deck until you solve them.' : results.every(Boolean) ? 'Your own positions come back later, to make sure they stick.' : 'The ones you missed will come back sooner.'}</p>
        <div className="row">
          {cards.length > 0 && <button className="button primary" onClick={() => setRound(round + 1)}>Keep going</button>}
          <Link to="/practice" className="button">All practice</Link>
        </div>
      </div>
    );
  return (
    <CardView
      key={card.from === 'game' ? card.mistake.id : card.puzzle[0]}
      card={card}
      title={title}
      index={index}
      results={results}
      count={cards.length}
      onResult={(clean) => setResults((r) => [...r, clean])}
      onNext={() => setIndex(index + 1)}
    />
  );
}

function CardView({
  card,
  title,
  index,
  count,
  results,
  onResult,
  onNext,
}: {
  card: Card;
  title: string;
  index: number;
  count: number;
  results: boolean[];
  onResult: (clean: boolean) => void;
  onNext: () => void;
}) {
  const attempt = useLibrary((s) => s.attempt);
  const recordPattern = useSettings((s) => s.recordPattern);
  const [lead, setLead] = useState<Exercise['lead'] | null>(card.from === 'pattern' ? undefined : null);
  const [history, setHistory] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const preview = usePointed((s) => s.move);

  // The move before a mistake is often the whole point, so fetch it from the game.
  useEffect(() => {
    if (card.from !== 'game') return;
    let live = true;
    const { gameId, ply } = card.mistake;
    api
      .game(gameId)
      .then((game) => {
        const line = importPgn(game.pgn).games[0]?.line;
        if (!live) return;
        setHistory(line?.plies.slice(0, ply).map((p) => p.san) ?? []);
        setLead(line && ply > 0 ? { fen: fenAt(line, ply - 1), uci: line.plies[ply - 1]!.uci } : undefined);
      })
      .catch(() => live && setLead(undefined));
    return () => {
      live = false;
    };
  }, [card]);

  const exercise = useMemo(
    () => (lead === null ? null : card.from === 'game' ? mistakeExercise(card.mistake, lead) : puzzleExercise(card.puzzle)),
    [card, lead],
  );
  const state = useExercise(exercise, (clean) => {
    onResult(clean);
    if (card.from === 'game') void attempt(card.mistake.id, clean).catch(() => undefined);
    else recordPattern(card.pattern, card.puzzle[0], clean);
  });

  const over = state?.status === 'solved' || state?.status === 'revealed';
  useKeys((event) => {
    if (event.key === 'Enter' && over && !(event.target as HTMLElement).closest('button')) onNext();
  });

  const fen = state?.fen ?? (card.from === 'game' ? card.mistake.fen : card.puzzle[1]);
  const side: Color = state?.side ?? (card.from === 'game' ? (card.mistake.fen.split(' ')[1] === 'w' ? 'white' : 'black') : 'white');
  const shapes: Shape[] = [];
  if (preview) shapes.push({ from: preview.uci.slice(0, 2), to: preview.uci.slice(2, 4), kind: preview.kind });
  else if (state?.next && state.hint > 0)
    shapes.push({ from: state.next.slice(0, 2), ...(state.hint === 2 ? { to: state.next.slice(2, 4) } : {}), kind: 'hint' });

  const pattern = card.from === 'pattern' ? PATTERNS.find((p) => p.id === card.pattern)! : null;
  const context: CoachContext | null = exercise && {
    fen: exercise.fen,
    history,
    previous: exercise.lead,
    user: side,
    opening: null,
    played: card.from === 'game' ? card.mistake.played : null,
    best: { line: exercise.solution, score: null },
    note: pattern ? `This is a puzzle about this pattern: ${pattern.name}. ${pattern.idea}` : 'This position is from one of the student’s own games.',
  };

  return (
    <div className="stage">
      <section className="table">
        <div className="table-in alone">
        <Board
          fen={preview ? preview.after : fen}
          orientation={side}
          lastMove={preview ? preview.uci : (state?.lastMove ?? null)}
          movable={!preview && (state?.status === 'your-turn' || state?.status === 'wrong') ? side : null}
          onMove={state?.move ?? (() => undefined)}
          shapes={shapes}
          badge={
            state?.status === 'wrong' && state.wrong && state.lastMove === state.wrong
              ? { square: state.wrong.slice(2, 4), glyph: '✕', tone: LABELS.blunder.tone }
              : state?.status === 'solved' && state.lastMove
                ? { square: state.lastMove.slice(2, 4), glyph: '✓', tone: LABELS.best.tone }
                : null
          }
        />
        </div>
      </section>
      <aside className="panel">
        <header className="panel-head">
          <Link to="/practice" className="icon-button"><ArrowLeft aria-label="All practice" /></Link>
          <h1>{title}</h1>
        </header>
        <div className="session-dots" aria-label={`Exercise ${index + 1} of ${count}`}>
          {Array.from({ length: count }, (_, i) => (
            <i key={i} className={i < results.length ? (results[i] ? 'right' : 'wrong') : i === index ? 'now' : ''} />
          ))}
        </div>
        <div className="panel-scroll">
          {state && (
            <ExerciseCard
              state={state}
              task={card.from === 'game' ? <OwnTask mistake={card.mistake} /> : <p>{pattern!.task}</p>}
              onAsk={asking ? undefined : () => setAsking(true)}
              after={
                <button className="button primary" onClick={onNext} autoFocus>
                  {index + 1 < count ? 'Next' : 'Finish'} <ArrowRight aria-hidden />
                </button>
              }
            />
          )}
          {over && card.from === 'game' && (
            <Link className="text-link" to={`/review/${card.mistake.gameId}?ply=${card.mistake.ply + 1}`}>See it in the game</Link>
          )}
          {pattern && over && <p className="pattern-idea"><Sparkles aria-hidden />{pattern.idea}</p>}
          {asking && over && context && (
            <CoachPanel
              threadKey={`practice|${contextKey(context)}`}
              context={context}
              autoAsk
            />
          )}
        </div>
      </aside>
    </div>
  );
}

function OwnTask({ mistake }: { mistake: Mistake }) {
  const played = <><MoveName move={{ fen: mistake.fen, uci: mistake.played, kind: 'played' }} />, {inWords(mistake.fen, mistake.played)}</>;
  const task =
    mistake.kind === 'missed-mate'
      ? <>You had checkmate in {mistake.mateIn} and played {played}. Find the mate.</>
      : mistake.kind === 'blunder'
        ? <>You played {played}. It went wrong. What is better?</>
        : <>Your opponent just made a mistake. You played {played}. How do you punish it?</>;
  return (
    <>
      <p>{task}</p>
      <small>
        {mistake.white} vs {mistake.black}
        {mistake.playedOn ? `, ${mistake.playedOn}` : ''}, move {mistake.fen.split(' ')[5]}
      </small>
    </>
  );
}

