import { useMemo, type ReactNode } from 'react';
import type { Color } from '../../shared/types.ts';
import { lastFen, type GameLine } from '../chess/game.ts';
import { COLOR_NAME } from '../chess/core.ts';
import { useBook } from '../play/SetupView.tsx';
import { worthLearning } from '../practice/heart.ts';
import { useLibrary } from '../state/library.ts';
import { Link } from '../ui/bits.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { count } from '../words.ts';
import { keyFor, lineFor, metAs, pageOf } from './names.ts';

/** The position an opening leads to, as a picture to click on. */
export const OpeningTile = ({ to, name, line, side, children }: { to: string; name: string; line: GameLine; side: Color; children: ReactNode }) => (
  <Link to={to} className="tile">
    <MiniBoard fen={lastFen(line)} orientation={side} />
    <span>
      <strong>{name}</strong>
      {children}
    </span>
  </Link>
);

const SIDES = ['white', 'black'] as const;

/** What comes up most in the user's own games, or else what everybody meets. */
export function MetOpenings() {
  const loaded = useLibrary((s) => s.loaded);
  const games = useLibrary((s) => s.games);
  const all = useBook()?.all();
  const shown = useMemo(() => {
    const met = SIDES.flatMap((side) => metAs(side, games).map(({ name, games: own }) => ({ side, name, times: own.length }))).sort((a, b) => b.times - a.times);
    const usual = SIDES.flatMap((side) => worthLearning([], {}, side).slice(0, 3).map(({ lesson }) => ({ side, name: lesson.name, times: 0 })));
    return (met.length ? met : usual).slice(0, 6);
  }, [games]);
  return (
    <div className="tiles first-row">
      {loaded && all && shown.map(({ side, name, times }) => {
        const key = keyFor(name, side, all);
        const line = lineFor(key, all);
        return line && (
          <OpeningTile key={`${side} ${name}`} to={pageOf(key, side)} name={name} line={line} side={side}>
            <small>You play {COLOR_NAME[side]}</small>
            {times > 0 && <small className="line-met">In {count(times, 'game')} of yours</small>}
          </OpeningTile>
        );
      })}
    </div>
  );
}
