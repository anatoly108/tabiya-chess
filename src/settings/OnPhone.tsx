import { Smartphone, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { encode } from 'uqr';
import type { ConnectedPhone, PhoneStatus } from '../../shared/types.ts';
import { whenMet } from '../phone/SyncLine.tsx';
import { api } from '../state/api.ts';
import { Switch, ask, toast } from '../ui/bits.tsx';

/** While a phone is being set up, every step on it shows here at once. */
const [CLOSELY, NOW_AND_THEN] = [2000, 15_000];

/** The app on the user's phone: setting it up, and which phones there are. */
export function OnPhone() {
  const [status, setStatus] = useState<PhoneStatus | null>(null);
  /** Whether a phone is being set up. Null as long as the user has not said so: then it is the first one that is. */
  const [adding, setAdding] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const setup = status?.on === true && (adding ?? !status.phones.length);

  useEffect(() => {
    let live = true;
    const look = () => {
      if (document.visibilityState === 'visible') api.phone(setup).then((now) => live && setStatus(now), () => undefined);
    };
    look();
    const timer = setInterval(look, setup ? CLOSELY : NOW_AND_THEN);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [setup]);

  // The newest one is the one that was just set up.
  const newest = status ? Math.max(0, ...status.phones.map(({ id }) => id)) : null;
  const [seen, setSeen] = useState<number | null>(null);
  useEffect(() => {
    if (newest === null) return;
    if (seen !== null && newest > seen) {
      setAdding(false);
      toast(`Your ${status!.phones.find(({ id }) => id === newest)!.name} is connected`);
    }
    setSeen(newest);
  }, [newest, seen, status]);

  if (!status?.possible) return null;
  const change = (request: Promise<PhoneStatus>) => {
    setBusy(true);
    request.then(setStatus, (error: Error) => toast(error.message, true)).finally(() => setBusy(false));
  };
  const several = status.phones.length > 1;
  const remove = async (phone: ConnectedPhone) => {
    const sure = await ask({
      title: `Remove this ${phone.name}?`,
      text: `${several ? `It is the one that was connected ${whenMet(phone.since)}. ` : ''}It keeps the exercises that are on it, but it does not sync with this Mac any more. You can connect it again at any time.`,
      yes: 'Remove',
      no: 'Keep it',
    });
    if (sure) change(api.forgetPhone(phone.id));
  };
  const problem = status.problem && <p className="field-error" role="alert">{status.problem}</p>;

  return (
    <section>
      <h2>On your iPhone</h2>
      {!status.on ? (
        <>
          <p>
            Take your exercises with you: blunders, checkmates, patterns, openings and lessons, also without the internet. What you do on the way comes back
            here by itself when you are at home.
          </p>
          <div className="row"><button className="button primary" disabled={busy} onClick={() => change(api.changePhone({ on: true }))}><Smartphone aria-hidden /> {status.phones.length ? 'Turn it on' : 'Set it up'}</button></div>
          {problem}
          <p className="hint">Phones in your Wi-Fi can then ask this Mac for the exercises, once you have connected them with a code. The coach and your ChatGPT account stay out of their reach.</p>
        </>
      ) : (
        <>
          {status.phones.length > 0 && (
            <ul className="learned">
              {status.phones.map((phone) => (
                <li key={phone.id}>
                  <span>
                    <strong>{phone.name}</strong>
                    <small>
                      {several && `Connected ${whenMet(phone.since)}. `}
                      {phone.synced ? `Synced ${whenMet(phone.synced)}` : several ? 'Not synced yet' : 'Connected, not synced yet'}
                    </small>
                  </span>
                  <button className="icon-button" aria-label={`Remove this ${phone.name}`} title="Remove" onClick={() => void remove(phone)}><X /></button>
                </li>
              ))}
            </ul>
          )}
          {problem}
          {setup && status.start && <Setup start={status.start} step={status.step} />}
          {status.atLogin !== null && (
            <Switch checked={status.atLogin} onChange={(atLogin) => change(api.changePhone({ atLogin }))}>
              <strong>Start Tabiya when I log in to this Mac</strong>
              <small>Your iPhone can only sync while Tabiya is running here. If this Mac then asks whether “node” may find devices on your network, allow it.</small>
            </Switch>
          )}
          <div className="row">
            {!setup && <button className="button" onClick={() => setAdding(true)}><Smartphone aria-hidden /> Connect {status.phones.length ? 'another' : 'a'} phone</button>}
            {setup && status.phones.length > 0 && <button className="button" onClick={() => setAdding(false)}>Not now</button>}
            <button className="button" disabled={busy} onClick={() => { setAdding(null); change(api.changePhone({ on: false })); }}>Turn off</button>
          </div>
          {status.phones.length > 0 && !setup && <p className="hint">Your iPhone syncs whenever you open Tabiya on it while this Mac is awake and in the same Wi-Fi.</p>}
        </>
      )}
    </section>
  );
}

/** What to do on the new phone, with every step ticked off as soon as it is done. */
function Setup({ start: { url, code }, step }: { start: { url: string; code: string }; step: PhoneStatus['step'] }) {
  return (
    <div className="phone-setup">
      <QrCode text={url} />
      <ol className="method">
        <Step done={step !== 'none'}>Point the camera of your iPhone at this code, and tap the link that appears. It has to open in Safari.</Step>
        <Step done={step === 'trusted'}>Go through the three steps on the iPhone. They tell it to trust this Mac.</Step>
        <Step done={false}>Add Tabiya to the Home Screen, and open it there.</Step>
      </ol>
      <p className="hint">
        Do this at home: both have to be in your own Wi-Fi. If the iPhone asks for a code, it is <b>{code.slice(0, 4)} {code.slice(4)}</b>. Instead of using the camera you
        can also type the address into Safari: {url.split('/?')[0]}
      </p>
    </div>
  );
}

const Step = ({ done, children }: { done: boolean; children: ReactNode }) => (
  <li className={done ? 'done' : undefined}>
    <span>{done && <span className="sr">Done. </span>}{children}</span>
  </li>
);

function QrCode({ text }: { text: string }) {
  const { size, data } = useMemo(() => encode(text, { ecc: 'M', border: 2 }), [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="A code for the camera of your iPhone" shapeRendering="crispEdges">
      <path d={data.map((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('')} />
    </svg>
  );
}
