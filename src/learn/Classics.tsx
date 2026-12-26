import { ArrowRight, Check } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Classic } from '../data/classics.ts';
import { sanOf } from '../chess/core.ts';
import { fenAt } from '../chess/game.ts';
import { navigate, useRoute } from '../state/router.ts';
import { useSettings } from '../state/settings.ts';
import { Link } from '../ui/bits.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { TOUCH } from '../ui/touch.ts';
import { BeautifulLink } from './Beautiful.tsx';
import { classicLine, plyOf } from './classics.ts';
import { DONE, Guess } from './Guess.tsx';
import { showClassic } from './show.ts';
import { useClassics } from './useClassics.ts';
import { Viewer } from './Viewer.tsx';

/** One famous game, to watch or to find the moves of. */
export function ClassicPage({ id }: { id: string }) {
  const classics = useClassics();
  const { search } = useRoute();
  const index = classics?.findIndex((c) => c.id === id) ?? -1;
  const classic = classics?.[index];
  const show = useMemo(() => classic && showClassic(classic), [classic]);
  if (!classics) return <div className="page" aria-busy="true" />;
  if (!show)
    return (
      <div className="page finished">
        <h1>This game is not here</h1>
        <Link to="/learn/games" className="button">All famous games</Link>
      </div>
    );
  const next = classics[index + 1] ?? classics[0]!;
  const path = `/learn/games/${id}`;
  const end = <Link className="button primary" to={`/learn/games/${next.id}`}>Next game <ArrowRight aria-hidden /></Link>;
  const back = { moves: `/learn/moves/${id}`, result: `${path}?find=${DONE}` }[search.get('from') ?? ''] ?? '/learn/games';
  return search.has('find') ? (
    <Guess
      show={show}
      done={search.get('find') === DONE}
      onDone={() => navigate(`${path}?find=${DONE}`, { replace: true })}
      back={path}
      onWatch={(ply) => navigate(ply === undefined ? path : `${path}?ply=${ply}&from=result`)}
      end={end}
    />
  ) : (
    <Viewer key={search.get('ply')} show={show} start={Number(search.get('ply')) || 0} back={back} onFind={() => navigate(`${path}?find`)} end={end} />
  );
}

const GROUPS = [
  { name: 'Start with these', about: 'Short games, where a mistake is punished at once.', to: 8 },
  { name: 'Then these', about: 'Longer attacks, by the best players of their time.', to: 20 },
  { name: 'The deep ones', about: 'Moves that made the whole chess world stop and look.', to: 30 },
];

export function ClassicsPage() {
  const classics = useClassics();
  return (
    <div className="page wide">
      <header className="page-head">
        <h1>Famous games</h1>
        <Link to="/learn" className="button">All lessons</Link>
      </header>
      <p className="hint">{TOUCH ? 'Play through a game, or find the famous moves yourself.' : 'Point at a board to see its famous move. Then play through the game, or find the moves yourself.'}</p>
      <BeautifulLink />
      {GROUPS.map(({ name, about, to }, i) => (
        <section key={name}>
          <header>
            <h2>{name}</h2>
            <small>{about}</small>
          </header>
          <div className="tiles">
            {classics?.slice(GROUPS[i - 1]?.to ?? 0, to).map((classic) => <ClassicTile key={classic.id} classic={classic} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

/** The position before the famous move, which is played while the pointer is on it. */
export function ClassicTile({ classic }: { classic: Classic }) {
  const result = useSettings((s) => s.lessons[`game:${classic.id}`]);
  const [played, setPlayed] = useState(false);
  const { fen, uci } = useMemo(() => {
    const line = classicLine(classic);
    const key = plyOf(classic.key);
    return { fen: fenAt(line, key), uci: line.plies[key]!.uci };
  }, [classic]);
  return (
    <Link to={`/learn/games/${classic.id}`} className="tile" onPointing={setPlayed}>
      <MiniBoard fen={fen} orientation={classic.hero} move={uci} played={played} />
      <span>
        <strong>{classic.title}</strong>
        <small>{classic.white} vs {classic.black}, {classic.when}</small>
        <small>{played ? <b>{classic.key}{sanOf(fen, uci)}</b> : result ? <span className="tile-done"><Check aria-hidden /> {result.right} of {result.of} moves found</span> : classic.about}</small>
      </span>
    </Link>
  );
}
