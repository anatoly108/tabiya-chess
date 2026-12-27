import { Check, CloudOff, Clock, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, toast } from '../ui/bits.tsx';
import { count } from '../words.ts';
import { inWords, whenMet } from './Synced.tsx';
import { useSync } from './sync.ts';

/** How the phone and the Mac stand, in few words. */
export function useStanding(): { title: string; detail: string; Icon: typeof Check; good: boolean } {
  const { running, contact, synced, waiting, results } = useSync();
  const last = synced ? `Last synced ${whenMet(synced)}` : 'Not synced yet';
  if (running) return { title: 'Looking for your Mac', detail: last, Icon: RefreshCw, good: false };
  if (contact === 'refused') return { title: 'Not connected any more', detail: 'Tap here to connect again', Icon: CloudOff, good: false };
  if (contact === 'failed') return { title: 'That did not work', detail: 'Tap here to see why', Icon: CloudOff, good: false };
  if (waiting) return { title: results ? `${count(results, 'result')} ${results === 1 ? 'waits' : 'wait'} for your Mac` : 'Something waits for your Mac', detail: last, Icon: Clock, good: false };
  if (contact === 'here') return { title: 'Everything is synced', detail: whenMet(synced!).replace(/^\w/, (letter) => letter.toUpperCase()), Icon: Check, good: true };
  return { title: 'Nothing left to send', detail: last, Icon: Check, good: true };
}

/** Syncs because somebody asked, and says how that went. */
export function SyncButton({ onAway }: { onAway?: (away: boolean) => void }) {
  const { running, sync } = useSync();
  return (
    <button
      className={`button sync-now${running ? ' running' : ''}`}
      disabled={running}
      onClick={() =>
        void sync().then((meeting) => {
          const away = useSync.getState().contact === 'away';
          onAway?.(away);
          if (!meeting) return away && !onAway && toast('Your Mac was not found', true);
          const { sent, came } = meeting;
          toast(sent.length || came.length ? [sent.length && `Sent ${inWords(sent)}.`, came.length && `Got ${inWords(came)}.`].filter(Boolean).join(' ') : 'Everything is synced. Nothing was new.');
        })
      }
    >
      <RefreshCw aria-hidden /> Sync now
    </button>
  );
}

/** The same in one line above the exercises. It leads to what was synced. */
export function SyncLine() {
  const { running, contact, synced } = useSync();
  /** Shown only when somebody asked. On the way everybody knows that the Mac is not there. */
  const [away, setAway] = useState(false);
  const standing = useStanding();
  const { title, detail, Icon, good } = away && contact === 'away' && !running ? { title: 'Your Mac was not found', detail: 'Tap here for help', Icon: CloudOff, good: false } : standing;
  useEffect(() => {
    if (contact === 'here') setAway(false);
  }, [contact]);
  if (!synced) return null;
  return (
    <div className="sync-line">
      <Link to="/settings" className={good ? 'good' : undefined}>
        <Icon aria-hidden />
        <span role="status">
          <strong>{title}</strong>
          <small>{detail}</small>
        </span>
      </Link>
      <SyncButton onAway={setAway} />
    </div>
  );
}
