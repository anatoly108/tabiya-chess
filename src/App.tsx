import { Dumbbell, GraduationCap, Grid3x3, LibraryBig, Pause, Play, Settings2, Swords } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BoardPage } from './board/BoardPage.tsx';
import { useCoach } from './coach/store.ts';
import { DEMO } from './demo/here.ts';
import { Welcome } from './demo/Welcome.tsx';
import { LearnPage } from './learn/LearnPage.tsx';
import { startController } from './play/controller.ts';
import { catchUp as catchUpGames } from './play/saved.ts';
import { PlayPage } from './play/PlayPage.tsx';
import { PracticePage } from './practice/PracticePage.tsx';
import { ReviewPage } from './review/ReviewPage.tsx';
import { RivalsPage } from './rivals/RivalsPage.tsx';
import { GamesPage } from './games/GamesPage.tsx';
import { useImportAnywhere } from './games/ImportBox.tsx';
import { SettingsPage } from './settings/SettingsPage.tsx';
import { api } from './state/api.ts';
import { useChessCom } from './state/chesscom.ts';
import { useLibrary } from './state/library.ts';
import { whenBack } from './state/presence.ts';
import { navigate, useRoute } from './state/router.ts';
import { useSettings } from './state/settings.ts';
import { Dialog, Link, toast } from './ui/bits.tsx';
import { Boot, Frame, type Place } from './ui/Frame.tsx';
import { letGo } from './ui/letGo.ts';
import { YouPage } from './you/YouPage.tsx';

const PAGES: Place[] = [
  { id: 'play', path: '/', label: 'Play', Icon: Swords },
  { id: 'practice', path: '/practice', label: 'Practice', Icon: Dumbbell },
  { id: 'learn', path: '/learn', label: 'Learn', Icon: GraduationCap },
  { id: 'board', path: '/board', label: 'Board', Icon: Grid3x3 },
  { id: 'games', path: '/games', label: 'Games', Icon: LibraryBig },
  { id: 'settings', path: '/settings', label: 'Settings', Icon: Settings2 },
];

const Nothing = () => (
  <div className="page finished">
    <h1>There is nothing here</h1>
    <p>No page of Tabiya has this address.</p>
    <Link to="/" className="button primary">Play</Link>
  </div>
);

/** Pages that belong to another one. */
const PARTS: Record<string, string> = { rivals: 'play', review: 'games', you: 'practice' };

export function App() {
  const [state, setState] = useState<'loading' | 'ready' | string>('loading');
  const { page, id, item, search } = useRoute();
  const [planNotice, setPlanNotice] = useState(false);
  const dropping = useImportAnywhere();
  const signIn = search.get('chatgpt');

  // ChatGPT sends the user back here after signing in, with the outcome in the address.
  useEffect(() => {
    if (!signIn) return;
    const url = new URL(location.href);
    url.searchParams.delete('chatgpt');
    navigate(url.pathname + url.search, { replace: true });
    if (signIn === 'connected') {
      if (localStorage.getItem('tabiya-plan-notice')) toast('ChatGPT connected');
      else setPlanNotice(true);
    } else if (signIn === 'consent') toast('Signed in, but Tabiya may not use your plan yet.', true);
    else toast(signIn === 'declined' ? 'The sign-in was cancelled.' : 'The sign-in did not work. Try again.', true);
  }, [signIn]);

  useEffect(() => {
    let live = true;
    useSettings
      .getState()
      .load()
      .then(() => {
        if (!live) return;
        setState('ready');
        startController();
        void useLibrary.getState().load();
        void useCoach.getState().refresh().catch(() => undefined);
      })
      .catch((error: Error) => live && setState(error.message));
    return () => {
      live = false;
    };
  }, []);

  // Another window may have imported games or changed settings in the meantime, and the user may
  // have played on chess.com.
  useEffect(() => {
    if (state !== 'ready') return;
    const lookForGames = () => void useChessCom.getState().look();
    const reload = () => {
      void useSettings.getState().load().catch(() => undefined);
      void useLibrary.getState().refresh().catch(() => undefined);
    };
    const catchUp = () => {
      reload();
      void catchUpGames().catch(() => undefined);
    };
    // The phone may bring its results while this window is in front.
    let known = performance.timeOrigin;
    const lookAtPhone = async () => {
      if (document.visibilityState === 'hidden') return;
      const { at } = await api.brought();
      if (at > known) reload();
      known = Math.max(known, at);
    };
    lookForGames();
    const stop = whenBack(lookForGames);
    addEventListener('focus', catchUp);
    const timer = setInterval(() => void lookAtPhone().catch(() => undefined), 5000);
    return () => {
      stop();
      removeEventListener('focus', catchUp);
      clearInterval(timer);
    };
  }, [state]);

  if (state !== 'ready') return <Boot problem={state === 'loading' ? null : state} />;

  return (
    <>
      <Frame places={PAGES} part={PARTS[page] ?? page} more={<><AnalysisChip />{DEMO && <Welcome />}</>}>
        {page === 'review' && id ? (
          <ReviewPage key={id} id={id} />
        ) : page === 'practice' ? (
          <PracticePage key={id} deck={id} item={item} />
        ) : page === 'learn' ? (
          <LearnPage section={id} item={item} />
        ) : page === 'board' ? (
          <BoardPage />
        ) : page === 'rivals' ? (
          <RivalsPage name={id} />
        ) : page === 'you' ? (
          <YouPage />
        ) : page === 'games' || page === 'review' ? (
          <GamesPage />
        ) : page === 'settings' ? (
          <SettingsPage />
        ) : page === 'play' ? (
          <PlayPage />
        ) : (
          <Nothing />
        )}
      </Frame>
      {dropping && <div className="drop-here" aria-hidden><p>Drop your PGN files</p></div>}
      {planNotice && (
        <Dialog title="You’re using your ChatGPT plan" onClose={() => setPlanNotice(false)}>
          <p>The coach’s answers count towards your ChatGPT limits. You can check them under Manage usage, and pick the model and effort in Settings.</p>
          <div className="row end">
            <button
              className="button primary"
              autoFocus
              onClick={() => {
                localStorage.setItem('tabiya-plan-notice', '1');
                setPlanNotice(false);
              }}
            >
              Got it
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function AnalysisChip() {
  const { queue, current, paused, setPaused, games } = useLibrary();
  if (!queue.length) return null;
  const fresh = queue.filter((id) => !games.find((g) => g.id === id)?.reviewed).length;
  const share = current?.share ?? 0;
  return (
    <button
      className="analysis-chip"
      onClick={(event) => { letGo(event); setPaused(!paused); }}
      title={paused ? 'Continue analysing' : fresh ? 'Pause analysing' : 'Stockfish is taking a longer look at your games. Click to pause.'}
    >
      <svg viewBox="0 0 36 36" aria-hidden>
        <circle cx="18" cy="18" r="15" />
        <circle cx="18" cy="18" r="15" pathLength="1" strokeDasharray={`${share} 1`} transform="rotate(-90 18 18)" />
      </svg>
      {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
      <span>{paused ? 'Paused' : fresh ? `${fresh} to analyse` : `Second look, ${queue.length} left`}</span>
    </button>
  );
}
