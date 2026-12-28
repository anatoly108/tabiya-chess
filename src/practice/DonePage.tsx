// Every exercise that was finished once, to look at and play again.
import { Check, Eye, Lightbulb, Play } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { DoneExercise, Outcome } from '../../shared/types.ts';
import { turnOf } from '../chess/core.ts';
import { useGames } from '../state/library.ts';
import { navigate, useRoute } from '../state/router.ts';
import { useSettings } from '../state/settings.ts';
import { Link, Segmented, dayName } from '../ui/bits.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { CardView } from './CardView.tsx';
import { KINDS, keyOf, positionOf, titleOf, type Card } from './cards.ts';
import { loadPuzzles } from './patterns.ts';

type Item = { key: string; card: Card; times: number; at: number | null; outcome: Outcome };
type Filter = 'all' | 'missed-mate' | 'blunder' | 'missed-chance' | 'answers' | 'patterns' | 'tournaments';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'missed-mate', label: 'Checkmates' },
  { value: 'blunder', label: 'Blunders' },
  { value: 'missed-chance', label: 'Missed chances' },
  { value: 'answers', label: 'Their answers' },
  { value: 'patterns', label: 'Patterns' },
  { value: 'tournaments', label: 'Tournaments' },
];
const OUTCOMES: Record<Outcome, { label: string; Icon: typeof Check }> = {
  clean: { label: 'First try', Icon: Check },
  helped: { label: 'Not at the first try', Icon: Lightbulb },
  shown: { label: 'You looked it up', Icon: Eye },
};

const groupOf = ({ card }: Item): Filter =>
  card.from === 'game' ? card.mistake.kind : card.from === 'pattern' ? 'patterns' : card.moment.own ? 'answers' : 'tournaments';

/** Patterns solved before finished exercises were remembered are known by their number only. */
function useItems(): Item[] | null {
  const { done, loaded } = useGames();
  const patterns = useSettings((s) => s.patterns);
  const [older, setOlder] = useState<Item[] | null>(null);
  useEffect(() => {
    let live = true;
    void loadPuzzles().then((puzzles) => {
      const items = Object.entries(patterns).flatMap(([pattern, { solved }]) =>
        (puzzles[pattern] ?? [])
          .filter(([id]) => solved.includes(id))
          .map((puzzle): Item => {
            const card: Card = { from: 'pattern', pattern, puzzle };
            return { key: keyOf(card), card, times: 1, at: null, outcome: 'clean' };
          }),
      );
      if (live) setOlder(items);
    });
    return () => {
      live = false;
    };
  }, [patterns]);
  return useMemo(() => {
    if (!loaded || !older) return null;
    const known = new Set(done.map((d) => d.key));
    return [...done.map((d: DoneExercise): Item => ({ ...d, card: d.card as Card })), ...older.filter((item) => !known.has(item.key))];
  }, [done, loaded, older]);
}

export function DonePage() {
  const items = useItems();
  const { search } = useRoute();
  const filter = (search.get('show') ?? 'all') as Filter;
  const playing = search.get('play');
  if (!items) return <div className="page" aria-busy="true" />;
  const visible = items.filter((item) => filter === 'all' || groupOf(item) === filter);
  const url = (play?: string) => {
    const query = new URLSearchParams({ ...(filter === 'all' ? {} : { show: filter }), ...(play ? { play } : {}) }).toString();
    return `/practice/done${query && `?${query}`}`;
  };
  if (playing) return <Replay items={visible} first={playing} url={url} />;

  const kinds = FILTERS.filter(({ value }) => value === 'all' || items.some((item) => groupOf(item) === value));
  const days = Map.groupBy(visible, (item) => (item.at === null ? 'Earlier' : dayName(item.at)));
  return (
    <div className="page">
      <header className="page-head">
        <h1>Done before</h1>
        <div className="page-actions">
          <Link to="/practice" className="button">All practice</Link>
          {visible.length > 0 && <Link to={url(visible[0]!.key)} className="button primary"><Play aria-hidden /> Go through all {visible.length}</Link>}
        </div>
      </header>
      {!items.length && <p className="hint">Exercises you finish are kept here, so you can play them again whenever you like.</p>}
      {kinds.length > 2 && (
        <div className="filters">
          <Segmented<Filter>
            label="Which exercises"
            value={filter}
            onChange={(value) => navigate(value === 'all' ? '/practice/done' : `/practice/done?show=${value}`, { replace: true })}
            options={kinds}
          />
        </div>
      )}
      {[...days].map(([day, list]) => (
        <section key={day}>
          <h2>{day}</h2>
          <ul className="done-list">
            {list.map((item) => <li key={item.key}><Tile item={item} to={url(item.key)} /></li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Tile({ item, to }: { item: Item; to: string }) {
  const { card, times, outcome } = item;
  const { label, Icon } = OUTCOMES[outcome];
  const position = positionOf(card);
  const about =
    card.from === 'game'
      ? `${KINDS.find((k) => k.kind === card.mistake.kind)!.name.replace(/s$/, '')}, ${card.mistake.white} vs ${card.mistake.black}`
      : card.from === 'pattern' ? 'Pattern' : card.moment.own ? `${card.moment.white} vs ${card.moment.black}` : card.moment.event;
  return (
    <Link to={to} className="done-tile">
      <MiniBoard fen={position} orientation={turnOf(position)} />
      <span>
        <strong>{titleOf(card)}</strong>
        <small>{about}</small>
        <small className={`done-how ${outcome}`}><Icon aria-hidden /> {label}{times > 1 && `, done ${times} times`}</small>
      </span>
    </Link>
  );
}

/** Plays the exercises of the list one after the other, starting with the one that was picked. `url` is the address of one of them, or of the list. */
function Replay({ items, first, url }: { items: Item[]; first: string; url: (key?: string) => string }) {
  // Finishing one moves it to the top of the list, which must not shuffle the ones still to come.
  const [list] = useState(items);
  const [index, setIndex] = useState(() => Math.max(0, list.findIndex((item) => item.key === first)));
  const item = list[index];
  // The address says which one it is, so that the user finds it again after a look at the game.
  const go = (to: number) => {
    setIndex(to);
    navigate(url(list[to]?.key), { replace: true });
  };
  if (!item) return null;
  return (
    <CardView
      key={item.key}
      card={item.card}
      title={titleOf(item.card)}
      back={url()}
      place={<p className="place">{index + 1} of {list.length}</p>}
      last={index + 1 === list.length}
      before="earlier"
      onNext={() => go(index + 1)}
      onPrevious={index ? () => go(index - 1) : undefined}
    />
  );
}
