import { ArrowRight, CalendarCheck, History, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Mistake } from '../../shared/types.ts';
import { opposite } from '../chess/core.ts';
import { lessonById, type Lesson } from '../data/repertoire.ts';
import { leaveGame } from '../play/controller.ts';
import { targetFor } from '../play/openings.ts';
import { usePlay } from '../play/store.ts';
import { useLibrary } from '../state/library.ts';
import { navigate } from '../state/router.ts';
import { useSettings } from '../state/settings.ts';
import { Link, Segmented } from '../ui/bits.tsx';
import { LABELS } from '../ui/labels.tsx';
import { CardView } from './CardView.tsx';
import { DonePage } from './DonePage.tsx';
import { KINDS, dealCards, due, inReach, keyOf, type Card } from './cards.ts';
import { PATTERNS, patternById } from './patterns.ts';
import { MATES } from '../data/mates.ts';

export function PracticePage({ deck }: { deck: string | null }) {
  return deck === 'done' ? <DonePage /> : deck ? <Session deck={deck} /> : <Decks />;
}

function Decks() {
  const { mistakes: found, games, loaded, queue, done } = useLibrary();
  const { patterns, openings, change } = useSettings();
  const start = usePlay((s) => s.start);
  const { setup, mateLimit } = useSettings((s) => s.settings);
  const mistakes = found.filter((m) => inReach(m, mateLimit));
  const longer = found.length - mistakes.length;
  const test = async (lesson: Lesson) => {
    if (!(await leaveGame())) return;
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

      {done.length > 0 && (
        <Link to="/practice/done" className="solved-link">
          <History aria-hidden />
          <span>
            <strong>Done before</strong>
            <small>{done.length === 1 ? 'One exercise' : `${done.length} exercises`} to go through again</small>
          </span>
          <ArrowRight aria-hidden />
        </Link>
      )}

      <section>
        <header className="section-head">
          <h2>From your games</h2>
          <div className="mate-limit">
            <span>Checkmates in up to</span>
            <Segmented
              label="Longest checkmate to practise, in moves"
              value={String(mateLimit)}
              onChange={(value) => change({ mateLimit: Number(value) })}
              options={['1', '2', '3', '4', '5'].map((value) => ({ value, label: value }))}
            />
            <span>{mateLimit === 1 ? 'move' : 'moves'}</span>
          </div>
        </header>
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
        {longer > 0 && (
          <p className="hint">
            {longer === 1 ? 'One longer checkmate from your games is' : `${longer} longer checkmates from your games are`} left out.
          </p>
        )}
        {loaded && !found.length && (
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

function Session({ deck }: { deck: string }) {
  const { loaded } = useLibrary();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [index, setIndex] = useState(0);
  /** Whether each one was solved at the first try, once it is done. */
  const [results, setResults] = useState<(boolean | undefined)[]>([]);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!loaded) return;
    let live = true;
    void dealCards(deck, useLibrary.getState().mistakes).then((list) => {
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
    deck === 'today' ? 'Today’s ten' : (KINDS.find((k) => k.kind === deck)?.name ?? patternById(deck)?.name ?? 'Practice');
  /** The checkmate patterns are taught on a page of their own. */
  const taught = MATES.some((m) => m.id === deck);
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
          {taught && <Link to="/learn/mates" className="button">All checkmates</Link>}
          <Link to="/practice" className="button">All practice</Link>
        </div>
      </div>
    );
  return (
    <CardView
      key={keyOf(card)}
      card={card}
      title={title}
      back={taught ? `/learn/mates/${deck}` : '/practice'}
      place={
        <div className="session-dots" aria-label={`Exercise ${index + 1} of ${cards.length}`}>
          {cards.map((_, i) => (
            <i key={i} className={i === index ? 'now' : results[i] === undefined ? '' : results[i] ? 'right' : 'wrong'} />
          ))}
        </div>
      }
      last={index + 1 === cards.length}
      replay={results[index] !== undefined}
      onResult={(clean) => setResults((r) => Object.assign([...r], { [index]: r[index] ?? clean }))}
      onNext={() => setIndex(index + 1)}
      onPrevious={index ? () => setIndex(index - 1) : undefined}
    />
  );
}
