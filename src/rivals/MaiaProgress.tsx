import { useCallback, useEffect, useState } from 'react';
import { DEMO } from '../demo/here.ts';
import { prepareMaia, useMaia } from '../engine/people.ts';
import { api } from '../state/api.ts';

export type MaiaState = { ready: boolean; error: string | null; retry: () => void };

/** Gets Maia onto this computer as soon as it is `wanted`. Whoever only looks at the demo is asked first. */
export function useMaiaFor(wanted: boolean): MaiaState {
  const here = useHasMaia();
  const ready = useMaia((s) => s.status?.state === 'ready');
  const [error, setError] = useState<string | null>(null);
  const get = useCallback(() => {
    setError(null);
    prepareMaia().catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    if (wanted && (here || !DEMO)) get();
  }, [wanted, here, get]);
  return { ready, error, retry: get };
}

let looked = false;

/** Whether Maia is on this computer already. Asking does not bring it here. */
export function useHasMaia(): boolean {
  useEffect(() => {
    if (looked) return;
    looked = true;
    api.maia().then((status) => useMaia.setState({ status }), () => (looked = false));
  }, []);
  return useMaia((s) => s.status?.state === 'ready');
}

const megabytes = (bytes: number) => Math.round(bytes / 1e6);

/** Shown while Maia is on its way; nothing once it is here. */
export function MaiaProgress({ maia }: { maia: MaiaState }) {
  const status = useMaia((s) => s.status);
  if (maia.error)
    return (
      <div className="card bad">
        <p>Maia could not be downloaded. {maia.error}</p>
        <button className="button" onClick={maia.retry}>Try again</button>
      </div>
    );
  if (DEMO && status?.state === 'missing') return <button className="button" onClick={maia.retry}>Get Maia, once, {megabytes(status.total)} MB</button>;
  if (status?.state !== 'downloading') return null;
  return (
    <div className="maia-progress" role="status">
      <p className="hint">Getting Maia, once: {megabytes(status.done)} of {megabytes(status.total)} MB</p>
      <span className="meter"><i style={{ width: `${(status.done / status.total) * 100}%` }} /></span>
    </div>
  );
}
