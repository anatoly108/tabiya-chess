// Every opening there is: the ones from the user's own games first, then those with a lesson, then the whole book.
// The one being looked at plays itself on the board and stays there as it ends.
import { ArrowLeft, GraduationCap } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { COLOR_NAME, opposite, type Color } from '../chess/core.ts';
import { newLine, type GameLine } from '../chess/game.ts';
import { lessonById } from '../data/repertoire.ts';
import { bookKey, findOpenings, lessonsFor, openingLabel } from '../play/openings.ts';
import { useBook } from '../play/SetupView.tsx';
import { sideOf } from '../practice/heart.ts';
import { useGames } from '../state/library.ts';
import { cameFrom, navigate, useRoute } from '../state/router.ts';
import { Link, Segmented, toast, useKeys } from '../ui/bits.tsx';
import { LineBoard, usePlayer } from '../ui/LinePreview.tsx';
import { TOUCH } from '../ui/touch.ts';
import { count } from '../words.ts';
import { familiesOf, gamesWith, keyFor, keyIn, lineFor, metAs, namesOf, pageOf, tally } from './names.ts';
import { OpeningDetails } from './OpeningDetails.tsx';
import { OpeningList, OpeningRow, OpeningSearch } from './OpeningList.tsx';

const START = newLine();
/**
 * What a row goes by: the id of a lesson, or a name. One opening can be in the list three times, among the user's
 * own games, as a lesson and in the book, and only the row that was looked at is marked.
 */
const OWN = 'own ';
const nameIn = (row: string) => row.replace(/^(own |book:)/, '');

/** How many moves two lines have in common. */
function shared(a: GameLine, b: GameLine): number {
  const n = a.plies.findIndex(({ uci }, i) => b.plies[i]?.uci !== uci);
  return n < 0 ? a.plies.length : n;
}

export function OpeningsPage({ item }: { item: string | null }) {
  const { search } = useRoute();
  const { loaded, games } = useGames();
  const book = useBook();
  const ready = loaded && book !== null;
  const [query, setQuery] = useState(search.get('q') ?? '');
  /** A search with a finger. The board makes room for what is found, as the keyboard takes half of the screen. */
  const [searching, setSearching] = useState(false);
  /** The row that was looked at last. With every `turn` it is played again, after `from` of its moves. */
  const [look, setLook] = useState<{ row: string | null; turn: number; from: number }>({ row: null, turn: 0, from: 0 });

  const all = useMemo(() => book?.all() ?? [], [book]);
  const about = item && keyIn(item, all);
  const lesson = lessonById(about ?? '');
  const side: Color = lesson ? sideOf(lesson) : search.get('side') === 'black' ? 'black' : 'white';
  const lessons = useMemo(() => lessonsFor(opposite(side)), [side]);
  const met = useMemo(() => metAs(side, games), [side, games]);
  const found = useMemo(() => findOpenings(query, lessons, book), [query, lessons, book]);
  const families = useMemo(() => familiesOf(all), [all]);
  const first = found ? (found.lessons[0]?.id ?? (found.book[0] && bookKey(found.book[0].name))) : met[0] ? OWN + met[0].name : lessons[0]!.id;
  const keyOf = (row: string) => (lessonById(row) ? row : keyFor(nameIn(row), side, all));
  const row = look.row ?? (about ? null : (search.get('on') ?? first ?? null));
  const shown = row ? keyOf(row) : about;
  const line = (ready && shown && lineFor(shown, all)) || START;
  const title = !ready || !shown ? '' : row && !lessonById(row) ? nameIn(row) : openingLabel(shown);
  const player = usePlayer(line, look);

  useEffect(() => {
    if (!ready || !item || about) return;
    toast('There is no opening with this address.', true);
    navigate('/learn/openings', { replace: true });
  }, [ready, item, about]);

  // Whoever comes back to the list finds the row that they left it from.
  const left = search.get('on') !== null;
  useLayoutEffect(() => {
    if (ready && !about && left) document.querySelector('.opening-row.on')?.scrollIntoView({ block: 'center' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on the way in, not with every row that is looked at
  }, [ready, about]);

  /** Keeps in the address what the list looks like, for whoever comes back to it. */
  const keep = (change: { side?: Color; q?: string; on?: string | null }) => {
    const { q, on, ...rest } = { side, q: query.trim(), on: search.get('on'), ...change };
    navigate(`/learn/openings?${new URLSearchParams({ ...rest, ...(q && { q }), ...(on && { on }) })}`, { replace: true });
  };
  /** A variation goes on from what it has in common with the opening that the page is about. */
  const from = (key: string) => (about ? shared(lineFor(about, all)!, lineFor(key, all)!) : 0);
  const lookAt = (next: string) => setLook({ row: next, turn: look.turn + 1, from: from(keyOf(next)) });
  const open = (next: string) => {
    const key = keyOf(next);
    if (!about) keep({ on: next });
    setLook({ row: null, turn: look.turn + 1, from: from(key) });
    setSearching(false);
    navigate(pageOf(key, side));
  };
  /** With a finger the first tap shows it, and what can be done with it comes up in its row. */
  const tap = (next: string) => {
    if (next === row) player.again();
    else lookAt(next);
    setSearching(false);
    if (!about) keep({ on: next });
    requestAnimationFrame(() => document.querySelector('.opening-row.on')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  const choose = TOUCH ? tap : open;
  const find = (q: string) => {
    setQuery(q);
    setLook({ ...look, row: null });
    keep({ q: q.trim(), on: null });
  };

  useKeys((event) => {
    const { key } = event;
    const steps: Record<string, number> = { ArrowLeft: player.ply - 1, ArrowRight: player.ply + 1, Home: 0, End: line.plies.length };
    if (key in steps) player.go(steps[key]!);
    else if (key === ' ' && !(event.target as Element).closest('button, a, [role=button]')) player.toggle();
    else if (key === 'ArrowDown' || key === 'ArrowUp') {
      const rows = [...document.querySelectorAll<HTMLElement>('.opening')];
      const now = rows.findIndex((one) => one.matches('[aria-current]'));
      rows[now + (key === 'ArrowDown' ? 1 : -1)]?.focus();
    } else return;
    event.preventDefault();
  });

  const rowFor = (id: string, name: string, detail?: ReactNode, end?: ReactNode, parts?: ReactNode) => {
    const on = id === row;
    const key = on ? keyOf(id) : '';
    return (
      <OpeningRow key={id} name={name} about={detail} end={end} on={on} onLook={() => lookAt(id)} onChoose={() => choose(id)} parts={parts}>
        {TOUCH && on && (
          <div className="row">
            {lessonById(key) && <Link to={`/practice/openings/${key}`} className="button primary"><GraduationCap aria-hidden /> Learn it by heart</Link>}
            <button className={`button${lessonById(key) ? '' : ' primary'}`} onClick={() => open(id)}>More about it</button>
          </div>
        )}
      </OpeningRow>
    );
  };
  /** The same with a word on how often it came up in the user's games. */
  const known = (key: string, name: string, detail: string, end?: ReactNode) => {
    const times = gamesWith(namesOf(key), side, games).length;
    return rowFor(key, name, detail, <>{times > 0 && <Times n={times} />}{end}</>);
  };

  return (
    <div className={`stage browse${!about ? ' all' : shown === about ? ' same' : ''}${searching ? ' searching' : ''}`}>
      <section className="table">
        <LineBoard line={line} player={player} orientation={side} label="Opening" steps title={title}>
          {found ? 'Nothing to show.' : ''}
        </LineBoard>
      </section>
      <aside className="panel" key={about}>
        {!ready ? null : about ? (
          <OpeningDetails
            id={about}
            side={side}
            line={lineFor(about, all)!}
            ply={shown === about ? player.ply : null}
            onGo={(ply) => (shown === about ? player.go(ply) : setLook({ row: null, turn: look.turn + 1, from: ply }))}
            book={book}
            games={games}
            row={known}
          />
        ) : (
          <>
            <header className="panel-head">
              <Link to={cameFrom() ?? '/learn'} className="icon-button"><ArrowLeft aria-label="Back" /></Link>
              <h1>Openings</h1>
            </header>
            <div className="browse-search">
              <OpeningSearch
                query={query}
                onQuery={find}
                onFocus={() => setSearching(TOUCH)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || !first) return;
                  event.currentTarget.blur();
                  choose(row ?? first);
                }}
              />
              {searching && <button className="text-link" onClick={() => { find(''); setSearching(false); }}>Cancel</button>}
            </div>
            <Segmented<Color>
              label="Your side"
              value={side}
              onChange={(next) => { setLook({ ...look, row: null }); keep({ side: next, on: null }); }}
              options={(['white', 'black'] as const).map((value) => ({ value, label: <><span className={`disc ${value}`} /> You play {COLOR_NAME[value]}</> }))}
            />
            {/* Another list begins at its top. */}
            <div className="panel-scroll openings" key={side + query}>
              {!found && met.length > 0 && (
                <section>
                  <header>
                    <h2>In your games</h2>
                    <small>{count(games.filter((game) => game.side === side && game.opening).length, 'game')} as {COLOR_NAME[side]}, the most frequent openings first.</small>
                  </header>
                  <ul>
                    {met.map(({ name, games: own, variations }) =>
                      rowFor(OWN + name, name, tally(own), <Times n={own.length} />, variations.length > 0 && (
                        <ul className="parts">
                          {variations.map((part) => rowFor(OWN + part.name, part.name.slice(name.length + 1).trim(), tally(part.games), <Times n={part.games.length} />))}
                        </ul>
                      )),
                    )}
                  </ul>
                </section>
              )}
              <OpeningList lessons={lessons} found={found} row={known}>
                {!found && (
                  <section>
                    <header>
                      <h2>Full opening book</h2>
                      <small>The ones with the most variations first.</small>
                    </header>
                    <ul>{families.map(({ name, size }) => known(bookKey(name), name, size > 1 ? count(size - 1, 'variation') : 'No variations'))}</ul>
                  </section>
                )}
              </OpeningList>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

const Times = ({ n }: { n: number }) => <b title={`In ${count(n, 'game')} of yours`}>{n}×</b>;
