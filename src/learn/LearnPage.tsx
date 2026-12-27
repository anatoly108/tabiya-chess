import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { OpeningsPage } from '../openings/OpeningsPage.tsx';
import { MetOpenings } from '../openings/OpeningTile.tsx';
import { PHONE } from '../phone/here.ts';
import { useSettings } from '../state/settings.ts';
import { Link } from '../ui/bits.tsx';
import { TOUCH } from '../ui/touch.ts';
import { MATES } from '../data/mates.ts';
import { BeautifulLink, BeautifulMove, BeautifulPage } from './Beautiful.tsx';
import { ClassicPage, ClassicTile, ClassicsPage } from './Classics.tsx';
import { EndgamesPage, EndingPage, EndingTile } from './Endgames.tsx';
import { ENDINGS } from './endgames.ts';
import { MatePage, MateTile, MatesPage } from './Mates.tsx';
import { FreshGames, TournamentPage, TournamentsPage, useWhatIsOn } from './Tournaments.tsx';
import { VideoTile, VideosPage } from './Videos.tsx';
import { VIDEOS } from '../data/videos.ts';
import { useClassics } from './useClassics.ts';
import { WORDS_WITH_PICTURES, WordTile, WordsPage } from './Words.tsx';

export function LearnPage({ section, item }: { section: string | null; item: string | null }) {
  switch (section) {
    case 'games':
      return item ? <ClassicPage key={item} id={item} /> : <ClassicsPage />;
    case 'openings':
      return <OpeningsPage item={item} />;
    case 'moves':
      return item ? <BeautifulMove key={item} id={item} /> : <BeautifulPage />;
    case 'mates':
      return item ? <MatePage key={item} id={item} /> : <MatesPage />;
    case 'endgames':
      return item ? <EndingPage key={item} id={item} /> : <EndgamesPage />;
    case 'tournaments':
      return PHONE ? <Hub /> : item ? <TournamentPage key={item} id={item} /> : <TournamentsPage />;
    case 'videos':
      return <VideosPage />;
    case 'words':
      return <WordsPage />;
    default:
      return <Hub />;
  }
}

/** Something new from every part. */
function Hub() {
  const classics = useClassics();
  const lessons = useSettings((s) => s.lessons);
  const fresh = classics?.filter(({ id }) => !lessons[`game:${id}`]) ?? [];
  const newMates = MATES.filter(({ id }) => !lessons[`mate:${id}`]);
  const newVideos = VIDEOS.filter(({ id }) => !lessons[`video:${id}`]);
  return (
    <div className="page wide">
      <header className="page-head">
        <h1>Learn</h1>
      </header>
      <BeautifulLink />
      <Part title="Openings" about="How they go, what they are after, and which ones come up in your own games." to="/learn/openings" all="All openings">
        <MetOpenings />
      </Part>
      <Part title="Famous games" about="Watch them, or find the winner’s moves yourself." to="/learn/games" all={`All ${classics?.length ?? ''}`}>
        <div className="tiles first-row">
          {(fresh.length ? fresh : (classics ?? [])).slice(0, 6).map((classic) => <ClassicTile key={classic.id} classic={classic} />)}
        </div>
      </Part>
      <Part title="Checkmates to know by sight" about="See the picture, understand it, then find it in real games." to="/learn/mates" all={`All ${MATES.length}`}>
        <div className="tiles first-row">
          {(newMates.length ? newMates : MATES).slice(0, 6).map((mate) => <MateTile key={mate.id} mate={mate} />)}
        </div>
      </Part>
      <Part title="Endgames" about="Win what is won, against a defender who makes no mistakes." to="/learn/endgames" all={`All ${ENDINGS.length}`}>
        <div className="tiles first-row">{ENDINGS.map((lesson) => <EndingTile key={lesson.id} lesson={lesson} />)}</div>
      </Part>
      {!PHONE && <Tournaments />}
      <Part title="Worth watching" about="Videos by good teachers, and where to practise each of them." to="/learn/videos" all={`All ${VIDEOS.length}`}>
        <div className="tiles videos first-row">{(newVideos.length ? newVideos : VIDEOS).slice(0, 4).map((video) => <VideoTile key={video.id} video={video} />)}</div>
      </Part>
      <Part title="Chess words" about={`What they mean and what they look like. Wherever you meet one, ${TOUCH ? 'tap' : 'point at'} it and it explains itself.`} to="/learn/words" all="All words">
        <div className="tiles first-row">{WORDS_WITH_PICTURES.slice(0, 6).map((word) => <WordTile key={word.id} word={word} />)}</div>
      </Part>
    </div>
  );
}

/** What is on comes from the internet, by way of the Mac. */
function Tournaments() {
  return (
    <Part title="Tournaments" about={useWhatIsOn()} to="/learn/tournaments" all="All tournaments">
      <FreshGames />
    </Part>
  );
}

function Part({ title, about, to, all, children }: { title: string; about: string; to: string; all: string; children: ReactNode }) {
  return (
    <section>
      <header className="section-head">
        <div>
          <h2>{title}</h2>
          <small>{about}</small>
        </div>
        <Link to={to} className="button">{all} <ArrowRight aria-hidden /></Link>
      </header>
      {children}
    </section>
  );
}
