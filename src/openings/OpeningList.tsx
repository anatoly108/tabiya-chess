// Openings in a list, wherever one can be looked at or chosen.
import { Check, Search } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import type { Lesson } from '../data/repertoire.ts';
import { bookKey, type Found } from '../play/openings.ts';
import { CleanRuns } from '../practice/CleanRuns.tsx';
import { useSettings } from '../state/settings.ts';
import { useResting } from '../ui/LinePreview.tsx';
import { count } from '../words.ts';

export function OpeningRow({
  name,
  about,
  end,
  on,
  ticked,
  onLook,
  onChoose,
  children,
  parts,
}: {
  name: string;
  about?: ReactNode;
  /** Stands at the end of the row. */
  end?: ReactNode;
  /** It is the one on the board. */
  on: boolean;
  /** Whether it is chosen, in a list to choose from. */
  ticked?: boolean;
  /** The mouse has come to rest on it, or the keyboard has got to it. */
  onLook: () => void;
  onChoose: () => void;
  /** What can be done with it. */
  children?: ReactNode;
  /** More rows that belong to this one. */
  parts?: ReactNode;
}) {
  return (
    <li>
      <div className={`opening-row${on ? ' on' : ''}`}>
        <button className="opening" aria-pressed={ticked} aria-current={on || undefined} {...useResting(onLook)} onClick={onChoose}>
          {ticked !== undefined && <span className="tick" aria-hidden>{ticked && <Check />}</span>}
          <span className="opening-about">
            <strong>{name}</strong>
            {about && <small>{about}</small>}
          </span>
          {end && <span className="opening-side">{end}</span>}
        </button>
        {children}
      </div>
      {parts}
    </li>
  );
}

/** Looks for a name, or for the first moves. */
export const OpeningSearch = ({ query, onQuery, ...input }: { query: string; onQuery: (query: string) => void } & ComponentProps<'input'>) => (
  <label className="search">
    <Search aria-hidden />
    <input
      type="search"
      value={query}
      onChange={(event) => onQuery(event.target.value)}
      placeholder="A name, or moves such as e4 e5 Nf3"
      aria-label="Search openings"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      {...input}
    />
  </label>
);

/** How often a beginner meets it, and how well the user knows it. */
function Standing({ lesson: { id, common } }: { lesson: Lesson }) {
  const progress = useSettings((s) => s.openings[id]);
  return (
    <>
      {common === 3 && <em>Common</em>}
      {progress && <CleanRuns clean={progress.clean} />}
    </>
  );
}

/** The openings with a lesson, by how the game begins, and what a search found in the rest of the book. */
export function OpeningList({
  lessons,
  found,
  ready = true,
  row,
  children,
}: {
  lessons: readonly Lesson[];
  /** Null while nothing is looked for. */
  found: Found | null;
  /** Whether the book is there. */
  ready?: boolean;
  row: (key: string, name: string, about: string, end?: ReactNode) => ReactNode;
  /** Comes before the rest of the book. */
  children?: ReactNode;
}) {
  const shown = found?.lessons ?? lessons;
  return (
    <>
      {[...new Set(shown.map(({ group }) => group))].map((group) => (
        <section key={group}>
          <h2>{group}</h2>
          <ul>{shown.filter((lesson) => lesson.group === group).map((lesson) => row(lesson.id, lesson.name, lesson.about, <Standing lesson={lesson} />))}</ul>
        </section>
      ))}
      {children}
      {found && (found.book.length > 0 || !shown.length) && (
        <section>
          <h2>Full opening book</h2>
          {found.book.length ? (
            <ul>{found.book.map(({ name, line }) => row(bookKey(name), name, `${count(Math.ceil(line.length / 2), 'move')} long`))}</ul>
          ) : (
            <p className="hint">{ready ? 'Nothing by that name. Try a shorter word, such as “gambit”, or the first moves.' : 'Loading the book…'}</p>
          )}
          {found.more > 0 && <p className="hint">And {found.more} more. They come up when you type more of the name.</p>}
        </section>
      )}
    </>
  );
}
