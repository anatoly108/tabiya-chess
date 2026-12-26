import { CloudOff, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { dayName } from '../ui/bits.tsx';
import { count } from '../words.ts';
import { useSync } from './sync.ts';

/** "today at 18:20", in the middle of a sentence. */
export const whenMet = (time: number) => `${dayName(time).replace(/^[TY]/, (letter) => letter.toLowerCase())} at ${new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;

/** How the phone and the Mac stand, in one line. A tap tries again. */
export function SyncLine() {
  const { running, contact, synced, results, sync } = useSync();
  /** Shown only when somebody asked. On the way everybody knows that the Mac is not there. */
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (contact === 'here') setAsked(false);
  }, [contact]);
  if (!synced) return null;
  const text = running ? 'Looking for your Mac'
    : contact === 'refused' ? 'Not connected to your Mac any more'
    : asked && contact === 'away' ? 'Your Mac is not in this Wi-Fi, or asleep'
    : results ? `${count(results, 'result')} ${results === 1 ? 'waits' : 'wait'} for your Mac`
    : `Synced with your Mac ${whenMet(synced)}`;
  return (
    <button className={`sync-line${running ? ' running' : ''}`} onClick={() => { setAsked(true); void sync(); }} disabled={running}>
      {asked && contact === 'away' && !running ? <CloudOff aria-hidden /> : <RefreshCw aria-hidden />}
      <span role="status">{text}</span>
    </button>
  );
}
