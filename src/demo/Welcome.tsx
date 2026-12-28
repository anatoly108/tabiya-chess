import { Dumbbell, GitFork, type LucideIcon, MessageCircleQuestion, Search, Sparkles, Swords } from 'lucide-react';
import { useState } from 'react';
import { continueGame, leaveGame } from '../play/controller.ts';
import { useSaved } from '../play/saved.ts';
import { usePlay } from '../play/store.ts';
import { navigate } from '../state/router.ts';
import { Dialog } from '../ui/bits.tsx';
import { letGo } from '../ui/letGo.ts';
import { TOUCH } from '../ui/touch.ts';
import { GetTheApp } from './InTheApp.tsx';
import { startOver } from './kept.ts';

/** Kept once somebody has seen what this is. */
const SEEN = 'tabiya-demo-seen';

const open = (to: string) => async () => navigate(to);
/** Goes on with the game that waits, in the first of its parallel games. */
async function parallel() {
  const waiting = useSaved.getState().games.find(({ about }) => about.parallels > 0);
  if (waiting && !(await continueGame(waiting.id))) return;
  const { session, switchTo } = usePlay.getState();
  if (session && session.order.length > 1) switchTo(session.order[1]!);
  navigate('/');
}
/** A new game, while the one on the board waits. */
async function another() {
  if (usePlay.getState().session && (await leaveGame())) usePlay.getState().quit();
  navigate('/');
}

const DOORS: { Icon: LucideIcon; name: string; about: string; go: () => Promise<void> }[] = [
  { Icon: Search, name: 'See where a game was lost', about: `${TOUCH ? 'Tap' : 'Point at'} any move in the text, and it happens on the board.`, go: open('/review/game-03?ply=15') },
  { Icon: Dumbbell, name: 'Turn mistakes into exercises', about: 'Positions from Sam’s own games. Find the better move.', go: open('/practice/today') },
  { Icon: Sparkles, name: 'Watch an opening play itself', about: 'The ones Sam meets, with what each side is after.', go: open('/learn/openings') },
  { Icon: GitFork, name: 'Try an idea in a parallel game', about: 'A copy to play on in, while the real game waits.', go: parallel },
  { Icon: MessageCircleQuestion, name: 'Ask the coach why', about: 'Its answers here are recorded. In the app it is your ChatGPT.', go: open('/review/game-08?ply=47&ask') },
  { Icon: Swords, name: 'Play Stockfish at your level', about: 'It runs right here, in your browser.', go: another },
];

/** Says what the demo is and what to try in it: on the first visit, and whenever somebody asks. */
export function Welcome() {
  const [seen, setSeen] = useState(() => localStorage.getItem(SEEN) !== null);
  const [shown, setShown] = useState(!seen);
  const close = () => {
    localStorage.setItem(SEEN, '1');
    setSeen(true);
    setShown(false);
  };
  return (
    <>
      <button className="demo-chip" onClick={(event) => { letGo(event); setShown(true); }}>Demo</button>
      {shown && (
        <Dialog title="Learn chess from your own games" onClose={close} open>
          <p>This is Tabiya with the games of Sam, a made-up beginner. {TOUCH ? 'Tap whatever you like: what' : 'Everything can be clicked, and what'} you do stays in this browser.</p>
          <div className="doors">
            {DOORS.map(({ Icon, name, about, go }) => (
              <button key={name} className="choice" onClick={() => { close(); void go(); }}>
                <Icon aria-hidden />
                <span><strong>{name}</strong><small>{about}</small></span>
              </button>
            ))}
          </div>
          <div className="row">
            <button className="button primary" onClick={close}>Look around</button>
            <GetTheApp />
            {seen && <button className="text-link" onClick={() => void startOver()}>Forget what I did here</button>}
          </div>
          <p className="hint">The app is free and runs on your own computer, a Mac or one with Linux.</p>
        </Dialog>
      )}
    </>
  );
}
