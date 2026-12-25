import { ArrowRight, CalendarCheck, Crosshair, Grid2x2, HandCoins, History, Route, ShieldAlert, ShieldQuestion, Target, Trophy } from 'lucide-react';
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
import { CardSession } from './CardSession.tsx';
import { DonePage } from './DonePage.tsx';
import { KINDS, dealCards, due, inReach, type Card } from './cards.ts';
import { PATTERNS, patternById } from './patterns.ts';
import { MATES } from '../data/mates.ts';
import { DRILLS, type DrillId } from './vision.ts';
import { VisionPage } from './VisionPage.tsx';
import { dealHabit, deckName, habitDeck, toFix } from '../you/decks.ts';
import { readYou, useReport } from '../you/store.ts';
import { ADVICE } from '../you/advice.ts';

export function PracticePage({ deck, item }: { deck: string | null; item: string | null }) {
  return deck === 'done' ? <DonePage /> : deck === 'see' ? <VisionPage id={item} /> : deck ? <Session deck={deck} /> : <Decks />;
}

const DRILL_ICONS: Record<DrillId, typeof Route> = {
  free: HandCoins,
  danger: ShieldAlert,
  safe: ShieldQuestion,
  checks: Crosshair,
  knight: Route,
  square: Grid2x2,
};

function Decks() {
  const { mistakes: found, games, loaded, queue, done } = useLibrary();
  const { patterns, openings, lessons, change } = useSettings();
  const { report } = useReport();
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

      <div className="more-links">
        <Link to="/you" className="solved-link">
          <Target aria-hidden />
          <span>
            <strong>Your chess</strong>
            <small>{report?.focus ? `Work on this first: ${ADVICE[report.focus].name.toLowerCase()}` : 'What costs you the most in your games'}</small>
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
      </div>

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
        <header>
          <h2>See the board</h2>
          <small>Quick rounds that train the eye, {games.some((g) => g.side) ? 'on positions from your own games' : 'on positions from real games'}.</small>
        </header>
        <div className="decks">
          {DRILLS.map(({ id, name, about }) => {
            const Icon = DRILL_ICONS[id];
            const best = lessons[`see:${id}`];
            return (
              <Link key={id} to={`/practice/see/${id}`} className="deck drill">
                <Icon aria-hidden />
                <strong>{name}</strong>
                <small>{about}</small>
                {best && <small className="drill-best">Best: {id === 'square' ? `${best.right} squares` : `${best.right} of ${best.of}`}</small>}
              </Link>
            );
          })}
        </div>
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
  const [round, setRound] = useState(0);
  /** Mistakes of one kind, chosen on the page about the user's own chess. */
  const habit = habitDeck(deck);

  useEffect(() => {
    if (!loaded) return;
    let live = true;
    const chosen = habitDeck(deck);
    const deal = async () => {
      const report = chosen || deck === 'today' ? await readYou().catch(() => null) : null;
      const { mistakes, done } = useLibrary.getState();
      const longest = useSettings.getState().settings.mateLimit;
      if (chosen) return dealHabit(chosen, report, mistakes, done, longest);
      return dealCards(deck, mistakes, new Set(report?.focus ? toFix(report, report.focus, mistakes, longest).map(({ id }) => id) : []));
    };
    void deal().then((list) => live && setCards(list));
    return () => {
      live = false;
    };
  }, [deck, loaded, round]);

  /** The checkmate patterns are taught on a page of their own. */
  const taught = MATES.some((m) => m.id === deck);
  if (!cards) return <div className="page" aria-busy="true" />;
  return (
    <CardSession
      key={round}
      cards={cards}
      title={habit ? deckName(habit) : deck === 'today' ? 'Today’s ten' : (KINDS.find((k) => k.kind === deck)?.name ?? patternById(deck)?.name ?? 'Practice')}
      back={habit ? '/you' : taught ? `/learn/mates/${deck}` : '/practice'}
      finish={(right) => (
        <div className="page finished">
          <Trophy aria-hidden />
          <h1>{cards.length ? `${right} of ${cards.length} at the first try` : 'Nothing to practise here'}</h1>
          <p>{!cards.length ? 'Import some games, or pick a pattern instead.' : !cards.some((c) => c.from === 'game') ? 'The ones you missed stay in the deck until you solve them.' : right === cards.length ? 'Your own positions come back later, to make sure they stick.' : 'The ones you missed will come back sooner.'}</p>
          <div className="row">
            {cards.length > 0 && <button className="button primary" onClick={() => { setCards(null); setRound(round + 1); }}>Keep going</button>}
            {taught && <Link to="/learn/mates" className="button">All checkmates</Link>}
            {habit && <Link to="/you" className="button">Your chess</Link>}
            <Link to="/practice" className="button">All practice</Link>
          </div>
        </div>
      )}
    />
  );
}
