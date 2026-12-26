import { ArrowRight, Check, CirclePlay } from 'lucide-react';
import type { ReactNode } from 'react';
import { VIDEO_GROUPS, lengthOf, urlOf, type Video } from '../data/videos.ts';
import { PHONE } from '../phone/here.ts';
import { useSettings } from '../state/settings.ts';
import { Link, dayName } from '../ui/bits.tsx';
import { Say } from '../ui/MoveName.tsx';

export function VideosPage() {
  return (
    <div className="page wide">
      <header className="page-head">
        <h1>Worth watching</h1>
        <Link to="/learn" className="button">All lessons</Link>
      </header>
      <p className="hint">Watching feels like learning, but it only stays once you have done it yourself. So every video comes with a place to practise it. They open on YouTube.</p>
      {VIDEO_GROUPS.map(({ name, about, videos }) => (
        <section key={name}>
          <header>
            <h2>{name}</h2>
            <small>{about}</small>
          </header>
          <div className="tiles videos">{videos.map((video) => <VideoTile key={video.id} video={video} />)}</div>
        </section>
      ))}
    </div>
  );
}

/** A link to YouTube that remembers when it was followed. */
export function VideoLink({ video, children }: { video: Video; children: ReactNode }) {
  const recordLesson = useSettings((s) => s.recordLesson);
  return (
    <a href={urlOf(video)} target="_blank" rel="noreferrer" onClick={() => recordLesson(`video:${video.id}`, 1, 1)}>
      {children}
    </a>
  );
}

export function VideoTile({ video }: { video: Video }) {
  const opened = useSettings((s) => s.lessons[`video:${video.id}`]);
  return (
    <article className="tile video">
      <VideoLink video={video}>
        <CirclePlay aria-hidden />
        <span>
          <strong>{video.title}</strong>
          <small>{video.by}, {lengthOf(video)}</small>
        </span>
      </VideoLink>
      <p><Say said={video.about} /></p>
      <footer>
        {opened && <small className="tile-done"><Check aria-hidden /> Opened {dayName(opened.last).replace(/^[TY]/, (letter) => letter.toLowerCase())}</small>}
        {video.then.filter(({ to }) => !PHONE || (to !== '/' && to !== '/review')).map(({ to, name }) => <Link key={to} to={to}>{name} <ArrowRight aria-hidden /></Link>)}
      </footer>
    </article>
  );
}
