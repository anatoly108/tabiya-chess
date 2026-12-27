import { BookOpen, ChevronDown, GraduationCap, MessageCircleQuestion, Swords } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { GameLine } from '../chess/game.ts';
import { PHONE } from '../phone/here.ts';
import { Plans } from '../practice/Plans.tsx';
import { Link } from '../ui/bits.tsx';
import { Say } from '../ui/MoveName.tsx';
import { showBoard, showInPanel } from '../ui/touch.ts';
import type { Review } from './analyse.ts';
import { answerTo, type Opening } from './opening.ts';

const howTo = ({ against }: Opening) => (against === null ? 'What it is about' : against ? 'How to play against it' : 'How to play it');

/** The name of the opening, always in full, and the way to what there is to know about it. */
export function OpeningName({ opening, open, onToggle }: { opening: Opening; open: boolean; onToggle: () => void }) {
  return (
    <button className="opening-name" aria-expanded={open} onClick={onToggle}>
      <BookOpen aria-hidden />
      <span>
        <strong>{opening.name}</strong>
        <small>{howTo(opening)}</small>
      </span>
      <ChevronDown aria-hidden />
    </button>
  );
}

/** What to do in it: the ideas of a lesson, the best answer in this game, and where to go on. */
export function OpeningCard({ opening, line, review, onAsk, onPlay }: { opening: Opening; line: GameLine; review: Review | null; onAsk: () => void; onPlay: () => void }) {
  const { lesson, turn } = opening;
  const answer = review ? answerTo(line, review, turn) : [];
  const card = useRef<HTMLDivElement>(null);
  // On a phone it comes up next to the board, wherever the name was tapped.
  useEffect(() => {
    showBoard();
    showInPanel(card.current);
  }, []);
  return (
    <div className="card opening-card" ref={card}>
      <h3>{howTo(opening)}</h3>
      {lesson && <Plans lesson={lesson} watchOut />}
      {answer.length > 0 && (
        <dl className="lesson-about">
          <dt>In this game</dt>
          <dd className="explained"><Say said={answer} /></dd>
        </dl>
      )}
      <div className="row">
        {!PHONE && <button className={`button${lesson ? '' : ' primary'}`} onClick={onAsk}><MessageCircleQuestion aria-hidden /> Ask the coach</button>}
        {lesson && <Link to={`/practice/openings/${lesson.id}`} className="button"><GraduationCap aria-hidden /> Learn it by heart</Link>}
        {!PHONE && <button className="button" onClick={onPlay}><Swords aria-hidden /> Play it from here</button>}
        <Link to={opening.page} className="button"><BookOpen aria-hidden /> More about it</Link>
      </div>
    </div>
  );
}
