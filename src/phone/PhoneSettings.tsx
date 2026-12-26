import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Look } from '../settings/SettingsPage.tsx';
import { wordsFor } from '../state/errors.ts';
import { toast } from '../ui/bits.tsx';
import { count } from '../words.ts';
import { CodeForm } from './Door.tsx';
import { whenMet } from './SyncLine.tsx';
import { useSync } from './sync.ts';

export function PhoneSettings() {
  return (
    <div className="page narrow settings">
      <header className="page-head"><h1>Settings</h1></header>
      <WithMac />
      <Look />
    </div>
  );
}

/** How the phone and the Mac stand, and what to do when they do not find each other. */
function WithMac() {
  const { running, contact, problem, synced, results, waiting, kept, connect, sync } = useSync();
  const [wrong, setWrong] = useState<string | null>(null);
  const refused = contact === 'refused';
  return (
    <section>
      <h2>Your Mac</h2>
      <div className="account">
        <span>
          <strong>{running ? 'Looking for your Mac' : refused ? 'Not connected any more' : synced ? `Synced ${whenMet(synced)}` : 'Not synced yet'}</strong>
          <small>
            {results ? `${count(results, 'result')} ${results === 1 ? 'waits' : 'wait'} here for your Mac` : waiting ? 'Something waits here for your Mac' : 'Your Mac has everything you did here'}
          </small>
        </span>
        {!refused && <button className="button" onClick={() => void sync()} disabled={running}><RefreshCw aria-hidden /> Sync now</button>}
      </div>
      {refused ? (
        <>
          <p>Your Mac does not know this phone any more. Open Tabiya on your Mac, Settings, On your iPhone, and type the code that you see there. Nothing you did here is lost.</p>
          <CodeForm
            disabled={running}
            onCode={(code) => {
              setWrong(null);
              connect(code).then(() => toast('Connected with your Mac'), (error: Error) => setWrong(wordsFor(error)));
            }}
          />
          {wrong && <p className="field-error" role="alert">{wrong}</p>}
        </>
      ) : contact === 'away' ? (
        <p className="hint">Your Mac was not found just now. It has to be awake, with Tabiya running, and in the same Wi-Fi as this phone.</p>
      ) : contact === 'failed' ? (
        <p className="field-error" role="alert">{problem}</p>
      ) : (
        <p className="hint">The two sync by themselves whenever you open Tabiya here while your Mac is awake and in the same Wi-Fi.</p>
      )}
      {!kept && <p className="hint">The app itself is not completely on this phone yet. Open it once more near your Mac before you go.</p>}
    </section>
  );
}
