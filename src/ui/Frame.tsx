import type { LucideIcon } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { addressOf } from '../base.ts';
import { navigate, useRoute } from '../state/router.ts';
import { PieceStyles } from './Board.tsx';
import { Link, Questions, Toasts } from './bits.tsx';
import { Mishap } from './Mishap.tsx';
import { TermCard } from './TermCard.tsx';
import { TOUCH, keepReading } from './touch.ts';

export type Place = { id: string; path: string; label: string; Icon: LucideIcon };

/** What is around every page: the way to the others, and what can come up on any of them. */
export function Frame({ places, part, more, children }: { places: Place[]; /** The one that the page belongs to. */ part: string; more?: ReactNode; children: ReactNode }) {
  const { page, id, item } = useRoute();
  useEffect(() => (TOUCH ? keepReading() : undefined), []);
  return (
    <div className="app">
      <PieceStyles />
      <nav className="rail" aria-label="Main">
        <a
          className="brand"
          href={addressOf('/')}
          onClick={(event) => {
            event.preventDefault();
            navigate('/');
          }}
        >
          <img src={addressOf('/icon.svg')} alt="" />
          <span>Tabiya</span>
        </a>
        {places.map(({ id: key, path, label, Icon }) => (
          <Link key={key} to={path} className="rail-link" current={key === part}>
            <Icon aria-hidden />
            <span>{label}</span>
          </Link>
        ))}
        {more}
      </nav>
      <main>
        <Mishap place={`${page} ${id} ${item}`}>{children}</Mishap>
      </main>
      <TermCard />
      <Toasts />
      <Questions />
    </div>
  );
}

/** Before there is anything to show, and when something is in the way. */
export function Boot({ problem }: { problem: string | null }) {
  if (problem === null) return <div className="boot" aria-busy="true" />;
  return (
    <div className="boot">
      <p>{problem}</p>
      <button className="button primary" onClick={() => location.reload()}>
        Try again
      </button>
    </div>
  );
}
