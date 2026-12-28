import { ArrowRight, CalendarCheck, Check, Crosshair, Flame, Grid2x2, Hand, HandCoins, History, RotateCcw, Route, ShieldAlert, ShieldQuestion, Target, Trophy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Mistake } from '../../shared/types.ts';
import { PHONE } from '../phone/here.ts';
import { SyncLine } from '../phone/SyncLine.tsx';
import { useGames, useLibrary } from '../state/library.ts';
import { useSettings } from '../state/settings.ts';
import { Link, Segmented, Switch, useClock } from '../ui/bits.tsx';
import { LABELS } from '../ui/labels.tsx';
import { byFinger } from '../ui/touch.ts';
import { CardSession } from './CardSession.tsx';
import { DonePage } from './DonePage.tsx';
import { HeartPage, HeartSection } from './HeartPage.tsx';
import { KINDS, countDone, dealCards, due, inReach, keyOf } from './cards.ts';
import { PATTERNS, patternById } from './patterns.ts';
import { START, firstTries, keepDeck, keepToday, leftDeck, leftToday, moreToday, newToday, useToday, type Dealt, type Progress } from './today.ts';
import { MATES } from '../data/mates.ts';
import { DRILLS, type DrillId } from './vision.ts';
import { VisionPage } from './VisionPage.tsx';
import { dealHabit, deckName, habitDeck, toFix } from '../you/decks.ts';
import { readYou, useReport } from '../you/store.ts';
import { ADVICE } from '../you/advice.ts';

export function PracticePage({ deck, item }: { deck: string | null; item: string | null }) {
  return deck === 'done' ? <DonePage /> : deck === 'see' ? <VisionPage id={item} /> : deck === 'openings' ? <HeartPage id={item} /> : deck ? <Session deck={deck} /> : <Decks />;
}

const DRILL_ICONS: Record<DrillId, typeof Route> = {
  free: HandCoins,
  bait: Hand,
  danger: ShieldAlert,
  safe: ShieldQuestion,
  checks: Crosshair,
  knight: Route,
  square: Grid2x2,
};

function Decks() {
  const { mistakes: found, games, loaded, queue, done } = useGames();
  const { patterns, lessons, change } = useSettings();
  const { report } = useReport();
  const { mateLimit, hardcore } = useSettings((s) => s.settings);
  const mistakes = found.filter((m) => inReach(m, mateLimit));
  const longer = found.length - mistakes.length;
  const waiting = due(mistakes).length;
  const before = countDone(done, patterns);
  // It may be left open over night, and in the morning there are new ones to do.
  useClock();
  const today = useToday();
  const left = today ? today.cards.filter((_, i) => i >= today.index && typeof today.results[i] !== 'boolean').length : 0;

  return (
    <div className="page">
      <header className="page-head">
        <h1>Practice</h1>
        <div className="hardcore">
          <Switch checked={hardcore} onChange={(hardcore) => change({ hardcore })}>
            <strong><Flame aria-hidden /> Hardcore</strong>
            <small>Only the first try counts, without a hint</small>
          </Switch>
        </div>
        {PHONE && <SyncLine />}
      </header>

      <Link to="/practice/today" className={`today${today && !left ? ' done' : ''}`}>
        {today && !left ? <Check aria-hidden /> : <CalendarCheck aria-hidden />}
        <span>
          <strong>{!today ? 'Today’s ten' : left ? 'Go on with today’s ten' : 'Done for today'}</strong>
          <small>
            {today && !left ? `${firstTries(today)} of ${today.cards.length} at the first try. There are more if you feel like it.`
              : today ? `${left === 1 ? 'One is' : `${left} are`} left`
              : waiting ? `${Math.min(waiting, 6)} from your own games, the rest are patterns`
              : 'Patterns that come up in every game'}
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
        {before > 0 && (
          <Link to="/practice/done" className="solved-link">
            <History aria-hidden />
            <span>
              <strong>Done before</strong>
              <small>{before === 1 ? 'One exercise' : `${before} exercises`} to go through again</small>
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
            const now = due(mistakes, kind);
            const fresh = now.filter(({ box }) => !box).length;
            const waits = [fresh > 0 && `${fresh} to practise`, now.length > fresh && `${now.length - fresh} to repeat`].filter(Boolean).join(', ');
            const body = (
              <>
                <i className="deck-tone" style={{ background: LABELS[kind].tone }}>{LABELS[kind].glyph}</i>
                <strong>{name}</strong>
                <small>{all.length ? waits || 'All done for now' : about}</small>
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
            {PHONE ? (
              'Mistakes from your own games turn into exercises on your Mac, and come here the next time the two sync.'
            ) : games.some((game) => !game.reviewed && queue.includes(game.id)) ? (
              'Your games are being analysed. Positions to practise appear here as they are found.'
            ) : games.some((game) => game.side && game.reviewed) ? (
              'There was no big mistake of yours to practise so far.'
            ) : games.length ? (
              <>Nothing yet. Tabiya needs to know which player was you. <Link to="/games">Open one of your games</Link> and tell it.</>
            ) : (
              <><Link to="/">Play a game</Link> or <Link to="/games">bring in your games from chess.com</Link>, and your own mistakes turn into exercises.</>
            )}
          </p>
        )}
      </section>

      <HeartSection />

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
                <Meter part={solved} of={90} word="solved" />
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/** How much of a deck is done, as a bar and in numbers. */
function Meter({ part, of, word, tone }: { part: number; of: number; word: string; tone?: string }) {
  return (
    <span className="deck-meter">
      <span className="meter" aria-hidden><i style={{ width: `${(part / of) * 100}%`, background: tone }} /></span>
      <small>{part} of {of} {word}</small>
    </span>
  );
}

/** How well the deck is known: a position counts once it was solved three times, days apart. */
const Boxes = ({ mistakes, tone }: { mistakes: Mistake[]; tone: string }) =>
  mistakes.length ? <Meter part={mistakes.filter((m) => m.box >= 3).length} of={mistakes.length} word="known by heart" tone={tone} /> : null;

function Session({ deck }: { deck: string }) {
  const loaded = useLibrary((s) => s.loaded);
  const [dealt, setDealt] = useState<Dealt | null>(null);
  const [round, setRound] = useState(0);
  const daily = deck === 'today';
  /** Mistakes of one kind, chosen on the page about the user's own chess. */
  const habit = habitDeck(deck);
  const today = useToday();
  /** Whether something has been tried in the exercise on the board. */
  const begun = useRef(false);

  useEffect(() => {
    if (!loaded) return;
    let live = true;
    const left = leftDeck(deck) ?? (deck === 'today' ? leftToday() : null);
    if (left) return setDealt(left);
    const chosen = habitDeck(deck);
    const deal = async () => {
      const report = chosen || deck === 'today' ? await readYou().catch(() => null) : null;
      const { mistakes, done } = useLibrary.getState();
      const { settings } = useSettings.getState();
      if (chosen) return dealHabit(chosen, report, mistakes, done, settings);
      return dealCards(deck, mistakes, new Set(report?.focus ? toFix(report, report.focus, mistakes, settings.mateLimit).map(({ id }) => id) : []));
    };
    void deal().then((cards) => live && setDealt(deck === 'today' ? newToday(cards) : { cards, progress: START, again: 0 }));
    return () => {
      live = false;
    };
  }, [deck, loaded, round]);

  // While they are open here, the ten of the day may go on on the phone. This page goes along, but nobody
  // is taken away from an exercise that they have begun.
  useEffect(() => {
    if (!daily || !dealt || dealt.again || begun.current || !dealt.cards[dealt.progress.index]) return;
    const more = moreToday(dealt);
    if (more) setDealt(more);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today]);

  /** The checkmate patterns are taught on a page of their own. */
  const taught = MATES.some((m) => m.id === deck);
  if (!dealt) return <div className="page" aria-busy="true" />;
  const { cards, progress, again, tried = [] } = dealt;
  const go = (to: Progress) => {
    const now = { ...dealt, progress: to };
    if (!daily || again) keepDeck(deck, now);
    const stands = daily && !again ? keepToday(now) : now;
    setDealt(to.index === progress.index ? now : stands);
  };
  return (
    <CardSession
      key={`${round} ${again}`}
      cards={cards}
      progress={progress}
      onProgress={go}
      begun={begun}
      tried={tried}
      title={habit ? deckName(habit) : daily ? 'Today’s ten' : (KINDS.find((k) => k.kind === deck)?.name ?? patternById(deck)?.name ?? 'Practice')}
      back={habit ? '/you' : taught ? `/learn/mates/${deck}` : '/practice'}
      finish={({ short, more }, missed) => (
        <div className="page finished">
          <Trophy aria-hidden />
          <h1>{cards.length ? short : 'Nothing to practise here'}</h1>
          <p>
            {more}{' '}
            {!cards.length ? 'Pick a pattern instead.'
              : missed.length ? 'The ones you missed stay in the deck until you solve them.'
              : cards.some((c) => c.from === 'game') && 'Your own positions come back later, to make sure they stick.'}
          </p>
          <div className="row">
            {missed.length > 0 && (
              <button className="button primary" autoFocus={!byFinger()} onClick={() => setDealt({ cards: missed, progress: START, again: again + 1, tried: [...tried, ...cards.filter((_, i) => progress.results[i] === false).map(keyOf)] })}>
                <RotateCcw aria-hidden /> {missed.length === 1 ? 'The one I missed' : `The ${missed.length} I missed`}
              </button>
            )}
            {cards.length > 0 && <button className={`button${missed.length ? '' : ' primary'}`} onClick={() => { setDealt(null); setRound(round + 1); }}>{daily ? 'Ten more' : 'Keep going'}</button>}
            {taught && <Link to="/learn/mates" className="button">All checkmates</Link>}
            {habit && <Link to="/you" className="button">Your chess</Link>}
            <Link to="/practice" className="button">All practice</Link>
          </div>
        </div>
      )}
    />
  );
}
