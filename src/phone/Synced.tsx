// What is on the phone and on the Mac, and what went from one to the other. Both show the same lists, so
// that the user can hold them side by side.
import { ArrowDownToLine, ArrowUpFromLine, Check } from 'lucide-react';
import { useState } from 'react';
import type { Meeting, Moved } from '../../shared/moved.ts';
import { openingLabel } from '../play/openings.ts';
import { titleOf, type Card } from '../practice/cards.ts';
import { useLibrary } from '../state/library.ts';
import { useSettings } from '../state/settings.ts';
import { dayName } from '../ui/bits.tsx';
import { count } from '../words.ts';

/** "today at 18:20", in the middle of a sentence. */
export const whenMet = (time: number) => `${dayName(time).replace(/^[TY]/, (letter) => letter.toLowerCase())} at ${new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;

const WORDS: Record<Moved['what'], (n: number) => string> = {
  done: (n) => count(n, 'finished exercise'),
  tried: (n) => `${count(n, 'exercise')} you began`,
  games: (n) => count(n, 'new game'),
  reviewed: (n) => `${count(n, 'game')} analysed`,
  gone: (n) => `${count(n, 'game')} deleted`,
  exercises: (n) => `${count(n, 'new exercise')} from your games`,
  patterns: (n) => `${count(n, 'puzzle')} solved`,
  openings: (n) => `${count(n, 'opening')} practised`,
  lessons: (n) => `${count(n, 'lesson')} done`,
  today: () => 'your place in today’s ten',
  settings: () => 'the longest checkmates to practise',
};

/** "2 finished exercises and 1 new game". */
export function inWords(moved: Moved[]): string {
  const words = moved.map(({ what, n }) => WORDS[what](n));
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : (words[0] ?? '');
}

/** What it was about, as far as it is still here. */
function useNames() {
  const { games, done } = useLibrary();
  return ({ what, n, which = [] }: Moved): string => {
    const names = which.flatMap((id) => {
      if (what === 'games' || what === 'reviewed') {
        const game = games.find((one) => one.id === id);
        return game ? [`${game.white} vs ${game.black}`] : [];
      }
      if (what === 'openings') return [openingLabel(id)];
      const card = what === 'done' || what === 'tried' ? (done.find(({ key }) => key === id)?.card as Card | undefined) : undefined;
      return card ? [titleOf(card)] : [];
    });
    const different = [...new Set(names)];
    return different.length ? `${different.join(', ')}${n > which.length ? ' and more' : ''}` : '';
  };
}

/** The others only show when asked for. */
const SHOWN = 4;

/** What went across, the latest first. `here` is where the list is being looked at. */
export function Meetings({ meetings, here }: { meetings: Meeting[]; here: 'phone' | 'mac' }) {
  const names = useNames();
  const [all, setAll] = useState(false);
  const way = (moved: Moved[], up: boolean, title: string) =>
    moved.length > 0 && (
      <div className="went">
        {up ? <ArrowUpFromLine aria-hidden /> : <ArrowDownToLine aria-hidden />}
        <div>
          <span>{title}</span>
          <ul>
            {moved.map((one) => {
              const about = names(one);
              return <li key={one.what}>{WORDS[one.what](one.n).replace(/^\w/, (letter) => letter.toUpperCase())}{about && <small>{about}</small>}</li>;
            })}
          </ul>
        </div>
      </div>
    );
  return (
    <>
      <ol className="meetings">
        {(all ? meetings : meetings.slice(0, SHOWN)).map(({ at, sent, came }) => (
          <li key={at}>
            <strong>{whenMet(at).replace(/^\w/, (letter) => letter.toUpperCase())}</strong>
            {way(sent, here === 'phone', here === 'phone' ? 'To your Mac' : 'From your iPhone')}
            {way(came, here === 'mac', here === 'phone' ? 'From your Mac' : 'To your iPhone')}
          </li>
        ))}
      </ol>
      {!all && meetings.length > SHOWN && <button className="text-link" onClick={() => setAll(true)}>Show earlier ones</button>}
    </>
  );
}

/** How much there is of everything. `same` is whether the other one is known to have just the same. */
export function Held({ same }: { same: boolean }) {
  const { games, mistakes, done } = useLibrary();
  const { openings, patterns, lessons } = useSettings();
  const all: [string, number][] = [
    ['Games', games.length],
    ['Exercises from your games', mistakes.length],
    ['Finished exercises', done.length],
    ['Puzzles solved', Object.values(patterns).reduce((sum, { solved }) => sum + solved.length, 0)],
    ['Openings practised', Object.keys(openings).length],
    ['Lessons done', Object.keys(lessons).length],
  ];
  return (
    <dl className="held">
      {all.map(([name, n]) => (
        <div key={name}>
          <dt>{same && <Check aria-label="The same on both" />}{name}</dt>
          <dd>{n}</dd>
        </div>
      ))}
    </dl>
  );
}
