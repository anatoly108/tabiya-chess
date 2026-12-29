import { ArrowRight, Check, Dumbbell, Radio, Search, Trophy } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { RoundState, Tournament, TournamentLists, TournamentRound } from '../../shared/types.ts';
import { numberedLine, sanOf, turnOf } from '../chess/core.ts';
import { fenAt, moveLabel } from '../chess/game.ts';
import { BIG_EVENTS, type BigEvent } from '../data/events.ts';
import { CardSession } from '../practice/CardSession.tsx';
import { START, keepDeck, leftDeck, type Dealt } from '../practice/today.ts';
import { api } from '../state/api.ts';
import { navigate, useRoute } from '../state/router.ts';
import { useSettings } from '../state/settings.ts';
import { Link, Segmented } from '../ui/bits.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { TOUCH } from '../ui/touch.ts';
import { DONE, Guess } from './Guess.tsx';
import { inShort } from './show.ts';
import { daysOf, momentCard, pickMoments, readRound, showGame, splitName, thinking, whenIs, winnerOf, type TournamentGame } from './tournaments.ts';
import { Viewer } from './Viewer.tsx';
import { count } from '../words.ts';

const HOME = '/learn/tournaments';

// ---- Asking the local server -----------------------------------------------------------------------------

const answers = new Map<string, unknown>();

/** What was said last time shows at once. `again` tells after how long to ask anew, if at all. */
function useAsked<T>(key: string | null, ask: () => Promise<T>, again?: (value: T) => number | null) {
  const [state, setState] = useState<{ key: string | null; value: T | null; error: string | null }>({ key: null, value: null, error: null });
  const [tries, setTries] = useState(0);
  const latest = useRef({ ask, again });
  useEffect(() => {
    latest.current = { ask, again };
  });
  useEffect(() => {
    if (!key) return;
    let live = true;
    let timer: number | undefined;
    const run = async () => {
      if (document.visibilityState === 'hidden') return void (timer = window.setTimeout(run, 5000));
      let wait: number | null | undefined;
      try {
        const value = await latest.current.ask();
        answers.set(key, value);
        wait = latest.current.again?.(value);
        if (live) setState({ key, value, error: null });
      } catch (error) {
        const value = (answers.get(key) as T | undefined) ?? null;
        wait = value && latest.current.again?.(value);
        if (live) setState({ key, value, error: (error as Error).message });
      }
      if (live && wait) timer = window.setTimeout(run, wait);
    };
    void run();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, tries]);
  const mine = state.key === key;
  return {
    value: mine ? state.value : key ? ((answers.get(key) as T | undefined) ?? null) : null,
    error: mine ? state.error : null,
    retry: () => setTries(tries + 1),
  };
}

const MINUTE = 60_000;
const useLists = () => useAsked('lists', api.tournaments, () => 5 * MINUTE);

/** When to look again whether something has started: at the time it should, and now and then if it is late. */
function untilStart(starts: (number | null)[]): number | null {
  const waits = starts.flatMap((at) => (at === null ? [] : [at - Date.now()])).filter((wait) => wait > -180 * MINUTE && wait < 24 * 60 * MINUTE);
  return waits.length ? Math.max(MINUTE, Math.min(...waits) + 5_000) : null;
}

/** The games of a round. While it is going on, new moves are fetched now and then. */
function useRound(id: string | null, state: RoundState | undefined) {
  const { value, error, retry } = useAsked(id && `round ${id}`, () => api.round(id!), () => (state === 'live' ? 20_000 : null));
  const pgn = value?.pgn;
  const round = useMemo(() => (pgn === undefined ? null : readRound(pgn, state === 'over')), [pgn, state]);
  return { round, error, retry };
}

const Trouble = ({ error, retry }: { error: string; retry: () => void }) => (
  <div className="notice" role="alert">
    <p>{error}</p>
    <button className="button" onClick={retry}>Try again</button>
  </div>
);

/** Lichess can take its time, and an empty page looks broken. */
const Waiting = ({ children }: { children: ReactNode }) => (
  <div className="page wide" aria-busy="true">
    <header className="page-head">
      <h1>Tournaments</h1>
      <Link to={HOME} className="button">All tournaments</Link>
    </header>
    <p className="hint">{children}</p>
  </div>
);

const Credit = ({ url }: { url?: string }) => (
  <p className="hint">Games and scores come from <a href={url ?? 'https://lichess.org/broadcast'} target="_blank" rel="noreferrer">Lichess</a>, shared under CC BY-SA 4.0.</p>
);

// ---- The list ------------------------------------------------------------------------------------------------

const TRY = ['Carlsen', 'Nakamura', 'Gukesh', 'Ju Wenjun', 'Candidates 2026'];

export function TournamentsPage() {
  const { search } = useRoute();
  const words = search.get('q') ?? '';
  return (
    <div className="page wide">
      <header className="page-head">
        <h1>Tournaments</h1>
        <Link to="/learn" className="button">All lessons</Link>
      </header>
      <p className="hint">Watch the best players in the world, live or later, move by move. Then find the moves that won their games.</p>
      <Finder key={words} words={words} />
      {words ? <Found words={words} /> : <><BigOnes /><Lists /></>}
      <Credit />
    </div>
  );
}

function BigOnes() {
  const [all, setAll] = useState(false);
  return (
    <section>
      <header className="section-head">
        <div>
          <h2>The big ones</h2>
          {!TOUCH && <small>Point at a board to see one move from each of them.</small>}
        </div>
        <button className="button" onClick={() => setAll(!all)}>{all ? 'Only one row' : `All ${BIG_EVENTS.length}`}</button>
      </header>
      <div className={`tiles${all ? '' : ' first-row'}`}>{BIG_EVENTS.map((event) => <BigEventTile key={event.id} event={event} />)}</div>
    </section>
  );
}

/** A big event, and one move from it, which is played while the pointer is on it. */
function BigEventTile({ event }: { event: BigEvent }) {
  const [played, setPlayed] = useState(false);
  const { id, round, name, place, about, players, fen, move, idea } = event;
  return (
    <Link to={`${HOME}/${id}?round=${round}`} className="tile" onPointing={setPlayed}>
      <MiniBoard fen={fen} orientation={turnOf(fen)} move={move} played={played} />
      <span>
        <strong>{name}</strong>
        <small>{place}</small>
        <span className="either">
          <small aria-hidden={played}>{about}</small>
          <small aria-hidden={!played}>{players}: <b>{numberedLine(fen, [sanOf(fen, move)])}</b> {idea}</small>
        </span>
      </span>
    </Link>
  );
}

function Finder({ words }: { words: string }) {
  const [text, setText] = useState(words);
  const go = (to: string) => navigate(to ? `${HOME}?q=${encodeURIComponent(to)}` : HOME);
  return (
    <div className="finder">
      <form className="search" role="search" onSubmit={(event) => { event.preventDefault(); go(text.trim()); }}>
        <Search aria-hidden />
        <input type="search" value={text} onChange={(event) => { setText(event.target.value); if (!event.target.value && words) go(''); }} placeholder="A player or a tournament" aria-label="Find a player or a tournament" />
      </form>
      <div className="chips">
        {TRY.map((name) => <button key={name} className="chip" aria-pressed={name === words} onClick={() => go(name === words ? '' : name)}>{name}</button>)}
      </div>
    </div>
  );
}

function Found({ words }: { words: string }) {
  const { value, error, retry } = useAsked(`find ${words}`, () => api.findTournaments(words));
  if (!value) return error ? <Trouble error={error} retry={retry} /> : <p className="hint" aria-busy="true">Looking on Lichess.</p>;
  if (!value.length) return <p className="hint">Nothing found for “{words}”. Try a family name, or fewer words.</p>;
  return <div className="events">{value.map((t) => <TournamentTile key={t.id} tournament={t} />)}</div>;
}

const LISTS: { of: keyof TournamentLists; name: string; about: string }[] = [
  { of: 'now', name: 'Going on now', about: 'Some rounds are played, more are to come.' },
  { of: 'soon', name: 'Next', about: 'Come back when they start: moves appear here as they are played.' },
  { of: 'over', name: 'Just finished', about: 'Every game is here from the first move to the last.' },
];
const FEW = 6;

function Lists() {
  const { value, error, retry } = useLists();
  const [open, setOpen] = useState<Partial<Record<keyof TournamentLists, boolean>>>({});
  if (!value) return error ? <Trouble error={error} retry={retry} /> : <p className="hint" aria-busy="true">Asking Lichess what is being played.</p>;
  return LISTS.map(({ of, name, about }) => {
    const all = value[of];
    return all.length > 0 && (
      <section key={of}>
        <header className="section-head">
          <div>
            <h2>{name}</h2>
            <small>{about}</small>
          </div>
          {all.length > FEW && <button className="button" onClick={() => setOpen({ ...open, [of]: !open[of] })}>{open[of] ? 'Only the strongest' : `All ${all.length}`}</button>}
        </header>
        <div className="events">{(open[of] ? all : all.slice(0, FEW)).map((t) => <TournamentTile key={t.id} tournament={t} />)}</div>
      </section>
    );
  });
}

/** Some do not begin in time, or nobody sends the moves. */
const ahead = (time: number | null | undefined): time is number => !!time && time > Date.now();

function stateOf({ round, next, dates }: Tournament): ReactNode {
  if (round?.state === 'live') return <b className="live"><Radio aria-hidden /> Live, {round.name}</b>;
  if (round?.state === 'soon') return ahead(round.startsAt) ? `Starts ${whenIs(round.startsAt)}` : 'Not started yet';
  // "Semifinals are over", "Round 5 is over".
  if (next && round) return `${round.name} ${/s$/.test(round.name) ? 'are' : 'is'} over. ${next.name}${ahead(next.startsAt) ? ` ${whenIs(next.startsAt)}` : ' comes next'}`;
  return dates ? daysOf(dates) : 'Finished';
}

function TournamentTile({ tournament }: { tournament: Tournament }) {
  const { title, section } = splitName(tournament.name);
  const { id, place, tempo, players } = tournament;
  return (
    <Link to={`${HOME}/${id}`} className="event">
      <strong>{title}</strong>
      {section && <span>{section}</span>}
      <small>{[place, tempo].filter(Boolean).join(', ')}</small>
      {players && <small>With {players}</small>}
      <small className="event-state">{stateOf(tournament)}</small>
    </Link>
  );
}

// ---- One tournament ----------------------------------------------------------------------------------------------

const roundToOpen = (rounds: TournamentRound[]) => rounds.find((r) => r.state === 'live') ?? rounds.findLast((r) => r.state === 'over') ?? rounds[0];

/** "Round 5" is just "5" when all of them are rounds. */
function shortNames(rounds: TournamentRound[]): string[] {
  const prefix = /^(Round|Game) (?=\d+$)/;
  return rounds.map(({ name }) => (rounds.every((r) => prefix.test(r.name)) ? name.replace(prefix, '') : name));
}

export function TournamentPage({ id }: { id: string }) {
  const { search } = useRoute();
  const { value: event, error, retry } = useAsked(`event ${id}`, () => api.tournament(id), ({ rounds }) =>
    rounds.some((r) => r.state === 'live') ? MINUTE : untilStart(rounds.filter((r) => r.state === 'soon').map((r) => r.startsAt)),
  );
  const wanted = event && (event.rounds.find((r) => r.id === search.get('round')) ?? roundToOpen(event.rounds));
  const { round, error: roundError, retry: retryRound } = useRound(wanted && wanted.state !== 'soon' ? wanted.id : null, wanted?.state);

  if (!event)
    return error ? (
      <div className="page finished">
        <h1>This tournament did not open</h1>
        <p>{error}</p>
        <div className="row"><button className="button primary" onClick={retry}>Try again</button><Link to={HOME} className="button">All tournaments</Link></div>
      </div>
    ) : <Waiting>Asking Lichess about this tournament.</Waiting>;

  const { title, section } = splitName(event.name);
  const here = `${HOME}/${id}?round=${wanted?.id}`;
  const about = wanted ? `${title}, ${wanted.name.replace(/^(Round|Game)/, (word) => word.toLowerCase())}` : title;
  const game = search.get('game');
  if (game && wanted) {
    const at = round?.games.findIndex((g) => g.id === game) ?? -1;
    if (at >= 0) return <GamePage key={game} game={round!.games[at]!} next={round!.games[at + 1] ?? null} about={about} here={here} />;
    if (!round && !roundError) return <Waiting>Asking Lichess for the game.</Waiting>;
  }
  if (search.has('solve') && round) return <Solve games={round.games} about={about} here={here} />;

  const names = shortNames(event.rounds);
  return (
    <div className="page wide">
      <header className="page-head">
        <h1>{title}</h1>
        <Link to={HOME} className="button">All tournaments</Link>
      </header>
      <p className="hint">{[section, event.place, event.dates && daysOf(event.dates), event.format, event.tempo].filter(Boolean).join('. ')}.</p>
      {event.parts.length > 1 && (
        <nav className="chips" aria-label="Parts of the event">
          {event.parts.map((part) => <Link key={part.id} to={`${HOME}/${part.id}`} className="chip" current={part.id === id}>{part.name}</Link>)}
        </nav>
      )}
      {event.rounds.length > 1 && (
        <nav className="rounds" aria-label="Rounds">
          <span>{names[0] === event.rounds[0]!.name ? '' : event.rounds[0]!.name.split(' ')[0]}</span>
          {event.rounds.map((r, i) => (
            <Link key={r.id} to={`${HOME}/${id}?round=${r.id}`} className={`chip${r.state === 'soon' ? ' soon' : ''}`} current={r === wanted} title={r.state === 'soon' && ahead(r.startsAt) ? `Starts ${whenIs(r.startsAt)}` : r.name}>
              {r.state === 'live' && <Radio aria-label="Live" />}
              {names[i]}
            </Link>
          ))}
        </nav>
      )}
      {!wanted ? <p className="hint">The rounds are not known yet.</p>
        : wanted.state === 'soon' ? <p className="hint">{wanted.name} {ahead(wanted.startsAt) ? `starts ${whenIs(wanted.startsAt)}` : 'has not started yet'}. The boards appear here when it does.</p>
        : round ? <Boards key={wanted.id} games={round.games} others={round.others} here={here} />
        : roundError ? <Trouble error={roundError} retry={retryRound} />
        : <p className="hint" aria-busy="true">Setting up the boards.</p>}
      <Credit url={event.url} />
    </div>
  );
}

type Filter = 'all' | 'find' | 'live';

function Boards({ games, others, here }: { games: TournamentGame[]; others: number; here: string }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [name, setName] = useState('');
  const live = games.filter((g) => g.live).length;
  const find = games.filter((g) => g.moments.length).length;
  const moments = pickMoments(games).length;
  if (!games.length)
    return <p className="hint">{others ? 'These games start from mixed-up positions (Chess960). Tabiya shows ordinary chess only.' : 'No moves yet. They appear here as soon as the games start.'}</p>;
  const words = name.trim().toLowerCase();
  const visible = games.filter(
    (g) => (filter === 'all' || (filter === 'live' ? g.live : g.moments.length > 0)) && (!words || `${g.white.name} ${g.black.name}`.toLowerCase().includes(words)),
  );
  return (
    <>
      {moments > 0 && (
        <Link to={`${here}&solve`} className="today">
          <Dumbbell aria-hidden />
          <span>
            <strong>{moments === 1 ? 'Find the winning move' : `Find ${moments} winning moves`}</strong>
            <small>From this round, one after the other: a strong player slips, and you make it pay.</small>
          </span>
          <ArrowRight aria-hidden />
        </Link>
      )}
      {games.length > 4 && (
        <div className="filters">
          <Segmented<Filter>
            label="Which games"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: `All ${games.length}` },
              ...(live && live < games.length ? [{ value: 'live' as const, label: `Live ${live}` }] : []),
              ...(find ? [{ value: 'find' as const, label: `With a move to find ${find}` }] : []),
            ]}
          />
          {games.length > 8 && (
            <label className="search"><Search aria-hidden /><input type="search" value={name} onChange={(event) => setName(event.target.value)} placeholder="Player" aria-label="Find a player" /></label>
          )}
        </div>
      )}
      {!visible.length && <p className="hint">Nobody by that name in this round.</p>}
      <div className="tiles">{visible.map((game) => <GameTile key={game.id} game={game} to={`${here}&game=${game.id}`} />)}</div>
    </>
  );
}

const howItStands = (game: TournamentGame) => {
  const moves = Math.ceil(game.line.plies.length / 2);
  const winner = winnerOf(game);
  if (game.live) return `Live, move ${moves}. ${thinking(game).short} to move`;
  return `${winner ? `${game[winner].short} won` : game.result === '*' ? 'No result' : 'Draw'}, ${count(moves, 'move')}`;
};

/** The position where there is something to find, or else how the game stands. */
function GameTile({ game, to }: { game: TournamentGame; to: string }) {
  const [pointed, setPointed] = useState(false);
  const found = useSettings((s) => s.lessons[`event:${game.id}`]);
  const { line, white, black } = game;
  const { key, guess, hero, does } = useMemo(() => {
    const show = showGame(game, '');
    return { ...show, does: show.key === null ? null : inShort(show, show.key) };
  }, [game]);
  const at = key ?? line.plies.length - 1;
  return (
    <Link to={to} className="tile" onPointing={setPointed}>
      <MiniBoard fen={fenAt(line, at)} orientation={hero} move={line.plies[at]!.uci} played={pointed || key === null} />
      <span>
        <strong>{white.short} vs {black.short}</strong>
        <small>{[white, black].map(({ title, rating }) => [title, rating].filter(Boolean).join(' ')).filter(Boolean).join(' vs ')}</small>
        <span className="either">
          <small className="tile-about" aria-hidden={pointed && key !== null}>
            {howItStands(game)}
            {found ? <span className="tile-done"><Check aria-hidden /> {found.right} of {found.of} found</span> : guess.length > 0 && <em>{count(guess.length, 'move')} to find</em>}
          </small>
          {key !== null && <small aria-hidden={!pointed}><b>{moveLabel(line, key)}{line.plies[key]!.san}</b> {does}</small>}
        </span>
      </span>
    </Link>
  );
}

// ---- One game, and the best moments of a round ---------------------------------------------------------------------

function GamePage({ game, next, about, here }: { game: TournamentGame; next: TournamentGame | null; about: string; here: string }) {
  const { search } = useRoute();
  const show = useMemo(() => showGame(game, about), [game, about]);
  const path = `${here}&game=${game.id}`;
  const ply = search.get('ply');
  const end = next && <Link className="button primary" to={`${here}&game=${next.id}`}>Next game <ArrowRight aria-hidden /></Link>;
  return search.has('find') && show.guess.length ? (
    <Guess
      show={show}
      done={search.get('find') === DONE}
      onDone={() => navigate(`${path}&find=${DONE}`, { replace: true })}
      back={path}
      onWatch={(to) => navigate(to === undefined ? path : `${path}&ply=${to}&from=result`)}
      end={end}
    />
  ) : (
    <Viewer
      key={ply}
      show={show}
      start={Number(ply) || (show.live ? show.line.plies.length : 0)}
      back={search.get('from') === 'result' ? `${path}&find=${DONE}` : here}
      onFind={() => navigate(`${path}&find`)}
      end={end}
    />
  );
}

function Solve({ games, about, here }: { games: TournamentGame[]; about: string; here: string }) {
  // A round that is still on must not deal new cards in the middle of the exercises.
  const [{ cards, progress }, setDealt] = useState<Dealt>(
    () => leftDeck(here) ?? { cards: pickMoments(games).map((moment) => momentCard(moment, about, `${here}&game=${moment.game.id}`)), progress: START, again: 0 },
  );
  return (
    <CardSession
      cards={cards}
      progress={progress}
      onProgress={(progress) => {
        const now = { cards, progress, again: 0 };
        keepDeck(here, now);
        setDealt(now);
      }}
      title="Make it pay"
      back={here}
      finish={({ short, more }) => (
        <div className="page finished">
          <Trophy aria-hidden />
          <h1>{cards.length ? short : 'Nothing to find in this round'}</h1>
          {cards.length > 0 && <p>{more} They are kept in Practice, under “Done before”, to play again whenever you like.</p>}
          <div className="row">
            <Link to={here} className="button primary">Back to the round</Link>
            <Link to={HOME} className="button">All tournaments</Link>
          </div>
        </div>
      )}
    />
  );
}

// ---- For the front page of Learn --------------------------------------------------------------------------------------

/** The strongest event with a round of games to look at. Matches with a single board come later. */
const featured = ({ now, over }: TournamentLists) => {
  const worth = ({ tier, format }: Tournament) => tier - (format ? 0 : 1.5);
  return [...now, ...over].filter((t) => t.round && t.round.state !== 'soon').sort((a, b) => worth(b) - worth(a))[0];
};

/** Games of the day, with something to find in them. */
export function FreshGames() {
  const { value: lists } = useLists();
  const event = lists && featured(lists);
  const { round } = useRound(event?.round?.id ?? null, event?.round?.state);
  const games = round?.games ?? [];
  const best = [...games.filter((g) => g.moments.length), ...games.filter((g) => !g.moments.length)].slice(0, 6);
  if (!event || !best.length) return null;
  return <div className="tiles first-row">{best.map((game) => <GameTile key={game.id} game={game} to={`${HOME}/${event.id}?round=${event.round!.id}&game=${game.id}`} />)}</div>;
}

/** What is on, in one sentence. */
export function useWhatIsOn(): string {
  const { value: lists } = useLists();
  const event = lists && featured(lists);
  const next = lists?.soon.find((t) => t.next?.startsAt && t.tier >= 5);
  return [
    event ? `From ${splitName(event.name).title}, ${event.round!.name.toLowerCase()}.` : 'The best players in the world, live or later.',
    next ? `${splitName(next.name).title} starts ${whenIs(next.next!.startsAt!)}.` : '',
  ].filter(Boolean).join(' ');
}
