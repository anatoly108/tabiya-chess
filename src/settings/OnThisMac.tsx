import { AppWindowMac } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../state/api.ts';
import { Switch, toast } from '../ui/bits.tsx';
import { install, useInstall } from './install.ts';

/** Tabiya is always there: it runs in the background, and needs no network. */
export function OnThisMac() {
  const [kept, setKept] = useState<boolean | null>(null);
  const { offer, installed } = useInstall();
  useEffect(() => {
    let live = true;
    api.server().then(({ kept }) => live && setKept(kept), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (kept === null) return null;
  return (
    <section>
      <h2>On this Mac</h2>
      <Switch
        checked={kept}
        onChange={(on) => {
          setKept(on);
          api.keepRunning(on).then(({ kept }) => setKept(kept), (error: Error) => {
            setKept(!on);
            toast(error.message, true);
          });
        }}
      >
        <strong>Keep Tabiya running</strong>
        <small>It starts by itself when you log in, and again if it ever stops. Then {location.host} always opens, in any network and without one.</small>
      </Switch>
      <p className="hint">
        Without the internet everything works except the coach, new games from chess.com, tournaments and videos. The bot that plays like a person needs it once, the first
        time.
      </p>
      {installed ? null : offer ? (
        <div className="row"><button className="button" onClick={() => void install()}><AppWindowMac aria-hidden /> Give it a window of its own</button></div>
      ) : (
        <p className="hint">
          Would you like Tabiya in the Dock? In Safari: <b>File</b>, <b>Add to Dock</b>. In Chrome: the menu <b>⋮</b>, <b>Cast, Save and Share</b>, and there the line that
          installs it. It stays the same page, in a window of its own.
        </p>
      )}
    </section>
  );
}
