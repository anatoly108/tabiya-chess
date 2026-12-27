// Everything about one opening: what it is after, a reason for each move, where it can go from there, and the
// user's own games with it.
import { ArrowLeft, GraduationCap, Grid3x3, Search, Swords } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { Color, GameSummary } from '../../shared/types.ts';
import { boardLink } from '../board/lines.ts';
import type { Book } from '../chess/book.ts';
import { COLOR_NAME } from '../chess/core.ts';
import { describe } from '../chess/describe.ts';
import { fenAt, lastMoveAt, moveLabel, type GameLine } from '../chess/game.ts';
import { lessonById, noteFor } from '../data/repertoire.ts';
import { outcome, resultOf } from '../games/outcome.ts';
import { PHONE } from '../phone/here.ts';
import { bookKey, openingLabel } from '../play/openings.ts';
import { practise } from '../play/practise.ts';
import { GoingOn, Plans } from '../practice/Plans.tsx';
import { cameFrom } from '../state/router.ts';
import { Link, dayOf } from '../ui/bits.tsx';
import { MoveButton } from '../ui/MoveName.tsx';
import { count } from '../words.ts';
import { gamesWith, lessonsOn, namesOf, tally, variationsOf } from './names.ts';

/** So many are shown of a long list before the user asks for the rest. */
const FEW = 6;

export function OpeningDetails({
  id,
  side,
  line,
  ply,
  onGo,
  book,
  games,
  row,
}: {
  id: string;
  side: Color;
  line: GameLine;
  /** How much of the line is on the board. Null while something else is there. */
  ply: number | null;
  onGo: (ply: number) => void;
  book: Book;
  games: readonly GameSummary[];
  row: (key: string, name: string, about: string) => ReactNode;
}) {
  const lesson = lessonById(id);
  const names = namesOf(id);
  const lessons = lesson ? [] : lessonsOn(names, side);
  const own = gamesWith(names, side, games);
  const variations = useMemo(() => variationsOf(names[0]!, book.all()), [names[0], book]);
  const reasons = useMemo(
    () => line.plies.map(({ uci }, i) => noteFor(line.plies.slice(0, i + 1).map(({ san }) => san)) ?? describe(fenAt(line, i), [uci], lastMoveAt(line, i))),
    [line],
  );
  return (
    <>
      <header className="panel-head">
        <Link to={cameFrom() ?? `/learn/openings?side=${side}`} className="icon-button"><ArrowLeft aria-label="Back" /></Link>
        <h1>{openingLabel(id)}</h1>
        <Link to={`/learn/openings?side=${side}`} className="icon-button" title="All openings"><Search aria-label="All openings" /></Link>
      </header>
      <div className="panel-scroll openings">
        {lesson && names[0] !== lesson.name && <p className="hint">In the book: {names[0]}.</p>}
        {lesson && (
          <div>
            <p>{lesson.about}</p>
            <Plans lesson={lesson} />
          </div>
        )}
        <section>
          <h2>Move by move</h2>
          <ol className="reasons">
            {line.plies.map(({ uci, san }, i) => (
              <li key={i}>
                <MoveButton move={{ fen: fenAt(line, i), uci, kind: 'idea' }} aria-current={i + 1 === ply ? 'step' : undefined} onClick={() => onGo(i + 1)}>
                  <b><i>{moveLabel(line, i)}</i>{san}</b>
                  <span>{reasons[i]}</span>
                </MoveButton>
              </li>
            ))}
          </ol>
          {lesson && <GoingOn lesson={lesson} />}
        </section>
        {lessons.length > 0 && (
          <section>
            <h2>Lessons about it</h2>
            <ul>{lessons.map((one) => row(one.id, one.name, one.about))}</ul>
          </section>
        )}
        {own.length > 0 && <OwnGames games={own} side={side} />}
        {variations.length > 0 && (
          <Few title="Variations" about="How it can go on from here. The ones with the most lines come first." all={variations}>
            {(list) => <ul>{list.map(({ name, label, size }) => row(bookKey(name), label, size > 1 ? count(size, 'line') : 'One line'))}</ul>}
          </Few>
        )}
      </div>
      <div className="panel-foot row">
        {lesson && <Link to={`/practice/openings/${id}`} className="button primary"><GraduationCap aria-hidden /> Learn it by heart</Link>}
        {!PHONE && <button className={`button${lesson ? '' : ' primary'}`} onClick={() => void practise([id], side, book)}><Swords aria-hidden /> Play it</button>}
        <Link to={boardLink(line)} className="button"><Grid3x3 aria-hidden /> Try moves</Link>
      </div>
    </>
  );
}

const OwnGames = ({ games, side }: { games: GameSummary[]; side: Color }) => (
  <Few title="In your games" about={`As ${COLOR_NAME[side]}: ${tally(games)}.`} all={games}>
    {(list) => (
      <ul className="games">
        {list.map((game) => (
          <li key={game.id} className="game-row">
            <Link to={`/review/${game.id}`}>
              <span className={`outcome ${outcome(game)}`}>{resultOf(game)}</span>
              <span className="game-names">
                <strong>{side === 'white' ? game.black : game.white}</strong>
                <small>{[dayOf(game.playedOn), game.opening].filter(Boolean).join(', ')}</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    )}
  </Few>
);

/** The first few of a list, and the rest for whoever wants it. */
function Few<T>({ title, about, all, children }: { title: string; about: string; all: readonly T[]; children: (list: readonly T[]) => ReactNode }) {
  const [every, setEvery] = useState(false);
  return (
    <section>
      <header className="section-head">
        <div>
          <h2>{title}</h2>
          <small>{about}</small>
        </div>
        {all.length > FEW && <button className="text-link" onClick={() => setEvery(!every)}>{every ? 'Show fewer' : `All ${all.length}`}</button>}
      </header>
      {children(every ? all : all.slice(0, FEW))}
    </section>
  );
}
