import { Check, Download } from 'lucide-react';
import { useState } from 'react';
import { Look } from '../settings/SettingsPage.tsx';
import { wordsFor } from '../state/errors.ts';
import { toast } from '../ui/bits.tsx';
import { CodeForm } from './Door.tsx';
import { updateNow } from './keep.ts';
import { SyncButton, useStanding } from './SyncLine.tsx';
import { Held, Meetings } from './Synced.tsx';
import { useSync } from './sync.ts';

export function PhoneSettings() {
  return (
    <div className="page narrow settings">
      <header className="page-head"><h1>Settings</h1></header>
      <WithMac />
      <Version />
      <Look />
    </div>
  );
}

/** How the phone and the Mac stand, what went across, and what to do when they do not find each other. */
function WithMac() {
  const { running, contact, problem, meetings, waiting, connect } = useSync();
  const { title, detail, Icon, good } = useStanding();
  const [wrong, setWrong] = useState<string | null>(null);
  const refused = contact === 'refused';
  return (
    <>
      <section>
        <h2>Your Mac</h2>
        <div className={`sync-state${good ? ' good' : ''}`}>
          <Icon aria-hidden />
          <span role="status">
            <strong>{title}</strong>
            <small>{refused || contact === 'failed' ? '' : detail}</small>
          </span>
          {!refused && <SyncButton />}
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
          <div className="card">
            <p>Your Mac was not found just now. To sync,</p>
            <ul className="needs">
              <li>your Mac has to be awake, with its lid open</li>
              <li>both have to be in the same Wi-Fi, or your Mac on the hotspot of this iPhone, and not on one of another phone or iPad</li>
            </ul>
            <p>Until then everything here works, and nothing gets lost.</p>
          </div>
        ) : contact === 'failed' ? (
          <p className="field-error" role="alert">{problem}</p>
        ) : (
          <p className="hint">The two also sync by themselves whenever you open Tabiya here while your Mac is near and awake.</p>
        )}
      </section>
      <section>
        <h2>On this iPhone</h2>
        <Held same={contact === 'here' && !waiting} />
        <p className="hint">Your Mac shows the same list in Settings, On your iPhone.</p>
      </section>
      <section>
        <h2>What was synced</h2>
        {meetings.length ? <Meetings meetings={meetings} here="phone" /> : <p className="hint">From now on you see here what went to your Mac, and what came from it.</p>}
      </section>
    </>
  );
}

/** The app itself. It comes from the Mac, and so does every new version of it. */
function Version() {
  const { kept, newer, contact } = useSync();
  const [busy, setBusy] = useState(false);
  const [title, detail] = !kept
    ? ['Not completely on this phone yet', 'Open it once more near your Mac before you go']
    : newer
      ? ['There is a new version', 'It also comes by itself the next time you open Tabiya']
      : contact === 'here' ? ['Tabiya is up to date', 'The same version as on your Mac'] : ['Tabiya updates itself', 'New versions come from your Mac when the two sync'];
  return (
    <section>
      <h2>This app</h2>
      <div className={`sync-state${kept && !newer ? ' good' : ''}`}>
        {kept && !newer ? <Check aria-hidden /> : <Download aria-hidden />}
        <span role="status">
          <strong>{title}</strong>
          <small>{detail}</small>
        </span>
        {kept && newer && (
          <button
            className="button primary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              updateNow().catch((error: Error) => {
                setBusy(false);
                toast(wordsFor(error), true);
              });
            }}
          >
            {busy ? 'Updating…' : 'Update now'}
          </button>
        )}
      </div>
    </section>
  );
}
