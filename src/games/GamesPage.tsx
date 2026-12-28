import { Plus, Search, Swords, Target, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { GameSummary } from '../../shared/types.ts';
import { DEMO } from '../demo/here.ts';
import { PHONE } from '../phone/here.ts';
import { SavedGames } from '../play/SavedGames.tsx';
import { useSaved } from '../play/saved.ts';
import { opponentsIn } from '../rivals/met.ts';
import { useGames, useLibrary } from '../state/library.ts';
import { here, navigate, useRoute } from '../state/router.ts';
import { Dialog, Link, Segmented, dayOf, toast } from '../ui/bits.tsx';
import { LABELS } from '../ui/labels.tsx';
import { count } from '../words.ts';
import { FEWEST } from '../you/report.ts';
import { gamesToRead } from '../you/store.ts';
import { ChessCom } from './ChessCom.tsx';
import { FirstGame } from './FirstGame.tsx';
import { ImportBox } from './ImportBox.tsx';
import { outcome, resultOf } from './outcome.ts';

type Filter = 'all' | 'imported' | 'played';

export function GamesPage() {
  const { games, loaded, remove } = useGames();
  const { search } = useRoute();
  const [filter, setFilter] = useState(() => (search.get('show') ?? 'all') as Filter);
  const [query, setQuery] = useState(() => search.get('q') ?? '');
  // What was looked for is still there after a look at one of the games.
  useEffect(() => {
    const wanted = new URLSearchParams({ ...(query.trim() && { q: query.trim() }), ...(filter !== 'all' && { show: filter }) });
    const address = `/games${wanted.size ? `?${wanted}` : ''}`;
    if (address !== here()) navigate(address, { replace: true });
  }, [query, filter]);
  const [adding, setAdding] = useState(false);
  const unfinished = useSaved((s) => s.games).filter(({ about }) => !about.end).length;
  const [allSaved, setAllSaved] = useState(false);
  const [deleting, setDeleting] = useState<GameSummary | null>(null);
  const visible = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return games.filter(
      (g) =>
        (filter === 'all' || g.source === filter) &&
        words.every((w) => `${g.white} ${g.black} ${g.opening ?? ''} ${g.playedOn ?? ''}`.toLowerCase().includes(w)),
    );
  }, [games, filter, query]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Games</h1>
          {games.length > 0 && <p>{count(games.length, 'game')}{PHONE ? '' : `, kept ${DEMO ? 'in this browser' : 'on this computer'}`}</p>}
        </div>
        <div className="row">
          {!PHONE && games.length > 0 && <button className="button" aria-expanded={adding} onClick={() => setAdding(!adding)}><Plus aria-hidden /> Add a game</button>}
          {gamesToRead(games).length >= FEWEST && <Link to="/you" className="button"><Target aria-hidden /> What they say about you</Link>}
        </div>
      </header>
      {PHONE ? !games.length && <p className="hint">Your games are on your Mac. They come here the next time the two sync.</p> : (
        <>
          <ChessCom />
          {loaded && !games.length && !unfinished && <FirstGame />}
          {(adding || (loaded && !games.length)) && <ImportBox autoFocus={adding} onAdded={() => setAdding(false)} />}
        </>
      )}
      {unfinished > 0 && (
        <section>
          <header className="section-head">
            <h2>Continue a game</h2>
            {unfinished > 3 && <button className="text-link" onClick={() => setAllSaved(!allSaved)}>{allSaved ? 'Show fewer' : `All ${unfinished}`}</button>}
          </header>
          <SavedGames unfinished limit={allSaved ? undefined : 3} />
        </section>
      )}
      {games.length > 0 && (
        <div className="filters">
          {unfinished > 0 && <h2>Finished games</h2>}
          {(!PHONE || games.some(({ source }) => source === 'played')) && (
            <Segmented<Filter>
              label="Which games"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'All' },
                { value: 'imported', label: 'Imported' },
                { value: 'played', label: PHONE ? 'Played in Tabiya' : 'Played here' },
              ]}
            />
          )}
          <label className="search">
            <Search aria-hidden />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Player or opening" aria-label="Search games" />
          </label>
        </div>
      )}
      <ul className="games">
        {visible.map((game) => <Row key={game.id} game={game} onDelete={() => setDeleting(game)} />)}
      </ul>
      {loaded && games.length > 0 && !visible.length && <p className="hint">No games match.</p>}
      {deleting && (
        <Dialog title="Delete this game?" onClose={() => setDeleting(null)}>
          <p>{deleting.white} vs {deleting.black}. Its practice positions go with it.</p>
          <div className="row end">
            <button className="button" autoFocus onClick={() => setDeleting(null)}>Keep it</button>
            <button
              className="button danger"
              onClick={() => {
                remove(deleting.id).then(() => toast('Game deleted'), (e: Error) => toast(e.message, true));
                setDeleting(null);
              }}
            >
              Delete
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function Row({ game, onDelete }: { game: GameSummary; onDelete: () => void }) {
  const { current, queue, failed } = useLibrary();
  const progress = current?.id === game.id ? Math.round(current.share * 100) : null;
  const { counts } = game;
  const rival = PHONE ? undefined : opponentsIn([game])[0]?.name;
  return (
    <li className="game-row">
      <Link to={`/review/${game.id}`}>
        <span className={`outcome ${outcome(game)}`}>{resultOf(game)}</span>
        <span className="game-names">
          <strong>
            <span className={game.side === 'white' ? 'me' : ''}>{game.white}</span> vs <span className={game.side === 'black' ? 'me' : ''}>{game.black}</span>
          </strong>
          <small>{[dayOf(game.playedOn), game.plies <= 2 ? '1 move' : `${Math.ceil(game.plies / 2)} moves`, game.opening].filter(Boolean).join(', ')}</small>
        </span>
        <span className="game-counts">
          {game.reviewed && counts ? (
            <>
              {counts.missedMates > 0 && <Count tone={LABELS['missed-mate'].tone} n={counts.missedMates} what="missed checkmates" glyph="#" />}
              {counts.blunders > 0 && <Count tone={LABELS.blunder.tone} n={counts.blunders} what="blunders" glyph="??" />}
              {counts.misses > 0 && <Count tone={LABELS['missed-chance'].tone} n={counts.misses} what="missed chances" glyph="✕" />}
              {game.side && game.accuracy && <b className="accuracy" title="Accuracy">{Math.round(game.accuracy[game.side])}%</b>}
            </>
          ) : failed[game.id] ? (
            <small>Analysis failed</small>
          ) : progress !== null ? (
            <small>Analysing {progress}%</small>
          ) : queue.includes(game.id) ? (
            <small>Waiting</small>
          ) : PHONE ? (
            <small>Waits for your Mac</small>
          ) : null}
        </span>
      </Link>
      {rival && <Link to={`/rivals/${encodeURIComponent(rival)}`} className="icon-button" title={`Rematch ${rival}`}><Swords aria-label={`Rematch ${rival}`} /></Link>}
      {!PHONE && <button className="icon-button" aria-label={`Delete ${game.white} vs ${game.black}`} onClick={onDelete}><Trash2 /></button>}
    </li>
  );
}

const Count = ({ tone, n, what, glyph }: { tone: string; n: number; what: string; glyph: string }) => (
  <span className="count" title={`${n} ${what}`} style={{ '--tone': tone } as React.CSSProperties}>
    <i>{glyph}</i>{n}
  </span>
);
