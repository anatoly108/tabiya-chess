// Tabiya on the phone: everything there is to practise and to look at, out of the phone's own copy. Playing,
// the long analysis and the coach stay on the Mac.
import { Dumbbell, GraduationCap, Grid3x3, LibraryBig, Settings2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BoardPage } from '../board/BoardPage.tsx';
import { GamesPage } from '../games/GamesPage.tsx';
import { LearnPage } from '../learn/LearnPage.tsx';
import { PracticePage } from '../practice/PracticePage.tsx';
import { ReviewPage } from '../review/ReviewPage.tsx';
import { useLibrary } from '../state/library.ts';
import { useRoute } from '../state/router.ts';
import { useSettings } from '../state/settings.ts';
import { Boot, Frame, type Place } from '../ui/Frame.tsx';
import { YouPage } from '../you/YouPage.tsx';
import { PhoneSettings } from './PhoneSettings.tsx';

const PAGES: Place[] = [
  { id: 'practice', path: '/practice', label: 'Practice', Icon: Dumbbell },
  { id: 'learn', path: '/learn', label: 'Learn', Icon: GraduationCap },
  { id: 'games', path: '/games', label: 'Games', Icon: LibraryBig },
  { id: 'board', path: '/board', label: 'Board', Icon: Grid3x3 },
  { id: 'settings', path: '/settings', label: 'Settings', Icon: Settings2 },
];

export function PhoneApp() {
  const [state, setState] = useState<'loading' | 'ready' | string>('loading');
  const { page, id, item } = useRoute();
  useEffect(() => {
    let live = true;
    Promise.all([useSettings.getState().load(), useLibrary.getState().refresh()]).then(
      () => live && setState('ready'),
      (error: Error) => live && setState(error.message),
    );
    return () => {
      live = false;
    };
  }, []);
  if (state !== 'ready') return <Boot problem={state === 'loading' ? null : state} />;

  const part = PAGES.some((one) => one.id === page) ? page : page === 'review' ? 'games' : 'practice';
  return (
    <Frame places={PAGES} part={part}>
      {page === 'review' && id ? (
        <ReviewPage key={id} id={id} />
      ) : page === 'learn' ? (
        <LearnPage section={id} item={item} />
      ) : page === 'games' || page === 'review' ? (
        <GamesPage />
      ) : page === 'board' ? (
        <BoardPage />
      ) : page === 'you' ? (
        <YouPage />
      ) : page === 'settings' ? (
        <PhoneSettings />
      ) : (
        <PracticePage key={page === 'practice' ? id : null} deck={page === 'practice' ? id : null} item={item} />
      )}
    </Frame>
  );
}
