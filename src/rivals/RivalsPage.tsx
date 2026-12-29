import { ArrowLeft, RefreshCw, Search, Shuffle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Color, GameSummary } from '../../shared/types.ts';
import { COLOR_NAME, opposite } from '../chess/core.ts';
import { epds, extend, newLine } from '../chess/game.ts';
import { DEMO } from '../demo/here.ts';
import { ChessCom } from '../games/ChessCom.tsx';
import { OUTCOME, outcome } from '../games/outcome.ts';
import { OpeningRow } from '../openings/OpeningList.tsx';
import { TimeChoice, useBook } from '../play/SetupView.tsx';
import { leaveGame } from '../play/controller.ts';
import { usePlay } from '../play/store.ts';
import { useGames, useLibrary } from '../state/library.ts';
import { navigate } from '../state/router.ts';
import { useSettings } from '../state/settings.ts';
import { PieceIcon } from '../ui/Board.tsx';
import { Link, Segmented, dayOf, dayWithin } from '../ui/bits.tsx';
import { LinePreview } from '../ui/LinePreview.tsx';
import { MoveName } from '../ui/MoveName.tsx';
import { play } from '../ui/sound.ts';
import { showBoard } from '../ui/touch.ts';
import { MaiaProgress, useMaiaFor } from './MaiaProgress.tsx';
import { GENERAL_TIPS, findings } from './report.ts';
import { opponentsIn, ratingIn, type Opponent } from './met.ts';
import { useRivals } from './store.ts';
import type { OpeningLine, Study } from './study.ts';

export const RivalsPage = ({ name }: { name: string | null }) => (name ? <RivalPage key={name} name={name} /> : <RivalList />);

/** People many learners watch. Their openings are worth meeting, at a level that can be survived. */
const WATCHED = ['GothamChess', 'BotezLive', 'Hikaru', 'MagnusCarlsen'];

function RivalList() {
  const games = useLibrary((s) => s.games);
  const opponents = useMemo(() => opponentsIn(games), [games]);
  const [name, setName] = useState('');
  const [all, setAll] = useState(false);
  const words = name.trim().toLowerCase();
  const found = opponents.filter((o) => o.name.toLowerCase().includes(words));
  const shown = all || words ? found : found.slice(0, 12);
  return (
    <div className="page">
      <header className="page-head">
        <h1>Rematch</h1>
        <p>Pick someone{DEMO ? '' : ' from chess.com'}. Tabiya reads their games, then plays their openings at their level, with their habits.</p>
      </header>
      {!DEMO && <form
        className="rival-search"
        onSubmit={(event) => {
          event.preventDefault();
          if (words) navigate(`/rivals/${encodeURIComponent(name.trim())}`);
        }}
      >
        <label className="search">
          <Search aria-hidden />
          <input type="search" value={name} onChange={(event) => setName(event.target.value)} placeholder="Any chess.com player" aria-label="Player on chess.com" autoCapitalize="none" spellCheck={false} />
        </label>
        <button className="button primary" disabled={!words}>Look at their games</button>
      </form>}
      {!opponents.length && <ChessCom />}
      {shown.length > 0 && (
        <section>
          <header className="section-head">
            <h2>People you have played</h2>
            {!words && opponents.length > 12 && <button className="text-link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `All ${opponents.length}`}</button>}
          </header>
          <ul className="games rivals">
            {shown.map((opponent) => <OpponentRow key={opponent.name} opponent={opponent} />)}
          </ul>
        </section>
      )}
      {DEMO ? <p className="hint">In the app this works with anybody on chess.com: whoever beat you yesterday, or somebody you watch, at a level that can be survived.</p> : <section>
        <h2>Someone you watch</h2>
        <div className="row">
          {WATCHED.map((player) => <Link key={player} to={`/rivals/${player}`} className="button">{player}</Link>)}
        </div>
        <p className="hint">You choose how strong they are here, so a grandmaster’s openings can come at your own level.</p>
      </section>}
    </div>
  );
}

function OpponentRow({ opponent: { name, rating, games } }: { opponent: Opponent }) {
  const last = games[0]!;
  const result = outcome(last);
  return (
    <li className="game-row">
      <Link to={`/rivals/${encodeURIComponent(name)}`}>
        <span className={`outcome ${result}`}>{OUTCOME[result]}</span>
        <span className="game-names">
          <strong><span className="me">{name}</span> {rating && <small>{rating}</small>}</strong>
          <small>{[dayOf(last.playedOn), last.opening, games.length > 1 ? `${games.length} games` : ''].filter(Boolean).join(', ')}</small>
        </span>
      </Link>
    </li>
  );
}

const DAY = 86_400_000;
const said = (n: number) => n.toLocaleString('en-GB').replace(',', ' ');

function RivalPage({ name }: { name: string }) {
  const { players, loaded, reading, load, study: look } = useRivals();
  const known = players[name.toLowerCase()];
  const progress = reading[name.toLowerCase()];
  const [error, setError] = useState<string | null>(null);
  const { games, loaded: gamesLoaded } = useGames();
  const met = useMemo(() => opponentsIn(games).find((o) => o.name.toLowerCase() === name.toLowerCase()), [games, name]);

  const read = () => {
    setError(null);
    look(name).catch((e: Error) => setError(e.message));
  };
  useEffect(() => {
    load().catch((e: Error) => setError(e.message));
  }, [load]);
  useEffect(() => {
    if (loaded && !useRivals.getState().players[name.toLowerCase()]) read();
    // Once per player, when it is clear that they have not been studied yet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, name]);

  // The user's own games say which colour comes next, and how strong the two are.
  if (known && !gamesLoaded) return <div className="page finished" aria-busy="true" />;
  if (known) return <Report study={known.study} studiedAt={known.studiedAt} met={met ?? null} onRefresh={read} refreshing={progress !== undefined} error={error} />;
  return (
    <div className="page finished">
      <h1>{name}</h1>
      {error ? (
        <>
          <p>{error}</p>
          <div className="row">
            {!DEMO && <button className="button primary" onClick={read}>Try again</button>}
            <Link to="/rivals" className={`button${DEMO ? ' primary' : ''}`}>Someone else</Link>
          </div>
        </>
      ) : (
        <div className="rival-reading" role="status">
          <p>{progress?.done == null ? `Getting their latest games${DEMO ? '' : ' from chess.com'}` : `Looking at how they play, game ${progress.done} of ${progress.total}`}</p>
          <span className="meter"><i style={{ width: `${progress?.done ? 10 + (progress.done / progress.total) * 90 : 6}%` }} /></span>
        </div>
      )}
    </div>
  );
}

const SPEEDS = { bullet: 'bullet', blitz: 'blitz', rapid: 'rapid', daily: 'daily' };

function Report({
  study,
  studiedAt,
  met,
  onRefresh,
  refreshing,
  error,
}: {
  study: Study;
  studiedAt: number;
  met: Opponent | null;
  onRefresh: () => void;
  refreshing: boolean;
  error: string | null;
}) {
  const book = useBook();
  const mine = ratingIn(useLibrary((s) => s.games));
  const last = met?.games[0];
  // Colours swap in a rematch, unless they are known from the other side only.
  const [color, setColor] = useState<Color | 'random'>(() => {
    const swapped = last?.side ? opposite(last.side) : 'white';
    return study.lines[opposite(swapped)].length || !study.lines[swapped].length ? swapped : opposite(swapped);
  });
  const theirs = study.rating ?? mine ?? 600;
  const apart = mine !== null && Math.abs(theirs - mine) > 120;
  const [even, setEven] = useState(apart && theirs - mine > 700);
  /** The opening of theirs that was looked at last. With every `turn` it is played again. */
  const [{ shown, turn }, setLook] = useState<{ shown: OpeningLine | null; turn: number }>({ shown: null, turn: 0 });
  const maia = useMaiaFor(true);
  const user: Color = color === 'random' ? 'white' : color;
  const openings = study.lines[opposite(user)];
  const featured = shown ?? openings[0] ?? null;
  const line = useMemo(() => extend(newLine(), featured?.moves ?? []), [featured]);
  const traits = useMemo(() => findings(study), [study]);
  const tips = traits.flatMap(({ tip }) => tip ?? []);
  const { won, drawn, lost } = study.record;

  const start = async () => {
    if (!(await leaveGame())) return;
    const { setup } = useSettings.getState().settings;
    const rating = even && mine !== null ? mine : theirs;
    play('start');
    usePlay.getState().start(
      { ...setup, color, openings: [], guide: 'off', bot: 'person', rating, rival: { name: study.name, rating } },
      null,
    );
    navigate('/');
  };

  return (
    <div className="stage">
      <section className="table">
        <LinePreview line={line} turn={turn} orientation={user} label="How they play"><span className="done">No opening to show for this colour yet.</span></LinePreview>
      </section>
      <aside className="panel">
        <header className="panel-head">
          <Link to="/rivals" className="icon-button"><ArrowLeft aria-label="Everybody you have played" /></Link>
          <h1>{study.name}</h1>
          <button className="icon-button" onClick={onRefresh} disabled={refreshing} title="Look at their latest games again" aria-label="Look at their latest games again"><RefreshCw className={refreshing ? 'turning' : ''} /></button>
        </header>
        <div className="panel-scroll rival">
          <div className="rival-facts">
            <p><strong>{study.rating ? said(study.rating) : '?'}</strong><span>in {SPEEDS[study.speed]}</span></p>
            <p><strong>{won}<small> won</small></strong><strong>{lost}<small> lost</small></strong>{drawn > 0 && <strong>{drawn}<small> drawn</small></strong>}</p>
          </div>
          <p className="hint">
            From {study.games === 1 ? 'one game' : `their last ${study.games} games`}{study.from && study.to ? `, ${study.from === study.to ? dayWithin(study.to) : `${dayOf(study.from)} to ${dayWithin(study.to)}`}` : ''}.
            {Date.now() - studiedAt > 7 * DAY && ` Looked at ${dayWithin(new Date(studiedAt).toISOString().slice(0, 10))}.`}
          </p>
          {error && <p className="field-error" role="alert">{error}</p>}
          {last && <Met games={met!.games} />}

          <section>
            <h2>How they play</h2>
            {traits.length ? (
              <ul className="traits">
                {traits.slice(0, 5).map(({ id, title, text, examples, shows }) => (
                  <li key={id}>
                    <strong>{title}</strong>
                    <p>
                      {text}
                      {examples.length > 0 && <> See {examples.slice(0, 3).map((move, i) => <span key={i}>{i ? ', ' : ''}<MoveName move={{ ...move, kind: shows }} /></span>)}.</>}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">Nothing out of the ordinary. They play like most people around {study.rating ?? 'your level'}.</p>
            )}
          </section>

          <section>
            <h2>What to do about it</h2>
            <ul className="tips">
              {[...tips, ...GENERAL_TIPS].slice(0, Math.max(2, Math.min(3, tips.length))).map((tip) => <li key={tip}>{tip}</li>)}
            </ul>
          </section>

          <section>
            <h2>What they open with as {opposite(user)}</h2>
            {openings.length ? (
              <ul className="rival-openings">
                {openings.map((opening) => {
                  const own = extend(newLine(), opening.moves);
                  const look = () => setLook({ shown: opening, turn: turn + 1 });
                  return (
                    <OpeningRow
                      key={opening.moves.join(' ')}
                      name={book?.nameOf(epds(own))?.name ?? 'Their own way'}
                      about={own.plies.map((p, i) => (i % 2 ? p.san : `${i / 2 + 1}.${p.san}`)).join(' ')}
                      end={<><b>{opening.games}×</b><small>scored {Math.round((opening.score / opening.games) * 100)}%</small></>}
                      on={featured === opening}
                      onLook={look}
                      onChoose={() => { look(); showBoard(); }}
                    />
                  );
                })}
              </ul>
            ) : (
              <p className="hint">They have not had {opposite(user)} in these games. They will play what is usual at their level.</p>
            )}
          </section>
          <TimeChoice />
        </div>
        <div className="panel-foot rival-start">
          <div className="sides small" role="radiogroup" aria-label="You play">
            {(['white', 'random', 'black'] as const).map((side) => (
              <label key={side} className={color === side ? 'on' : ''}>
                <input type="radio" name="side" checked={color === side} onChange={() => { setColor(side); setLook({ shown: null, turn }); }} />
                {side === 'random' ? <Shuffle aria-hidden /> : <PieceIcon role="king" color={side} />}
                <span>{side === 'random' ? 'Either' : COLOR_NAME[side]}</span>
              </label>
            ))}
          </div>
          {apart && (
            <Segmented
              label="How strong they are here"
              value={even ? 'mine' : 'theirs'}
              onChange={(value) => setEven(value === 'mine')}
              options={[{ value: 'theirs', label: `Their level, ${said(theirs)}` }, { value: 'mine', label: `Your level, ${said(mine)}` }]}
            />
          )}
          {!maia.ready && <p className="hint">Maia plays in their place. It learned from millions of games between people, and plays like one of them.</p>}
          <MaiaProgress maia={maia} />
          <button className="button primary big" onClick={() => void start()} disabled={!maia.ready}>Start the rematch</button>
        </div>
      </aside>
    </div>
  );
}

function Met({ games }: { games: GameSummary[] }) {
  return (
    <ul className="met">
      {games.slice(0, 3).map((game) => {
        const result = outcome(game);
        return (
          <li key={game.id}>
            <Link to={`/review/${game.id}`} className="text-link">
              {{ won: 'You won', lost: 'You lost', drawn: 'You drew', open: 'Not finished,' }[result]} with {COLOR_NAME[game.side!]}
            </Link>{' '}
            <small>{dayOf(game.playedOn)}</small>
          </li>
        );
      })}
    </ul>
  );
}
