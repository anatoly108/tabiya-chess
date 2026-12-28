import { RefreshCw } from 'lucide-react';
import { useId, useState } from 'react';
import { DEMO } from '../demo/here.ts';
import { OwnGames } from '../demo/InTheApp.tsx';
import { newGames, useChessCom } from '../state/chesscom.ts';
import { useSettings } from '../state/settings.ts';
import { toast } from '../ui/bits.tsx';

const clock = (time: number) => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Connects a chess.com player, then shows that their games come in by themselves. */
export const ChessCom = (props: { manage?: boolean }) => (DEMO ? <OwnGames /> : <Player {...props} />);

function Player({ manage = false }: { manage?: boolean }) {
  const player = useSettings((s) => s.settings.chessCom);
  const change = useSettings((s) => s.change);
  const { running, checked, error, behind, check, connect } = useChessCom();
  const [name, setName] = useState('');
  const field = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (player)
    return (
      <div className="chesscom">
        <div>
          <strong>{player.name} on chess.com</strong>
          <small role="status">
            {running !== null
              ? running > 0 ? `${running} games so far…` : 'Looking for new games…'
              : error ??
                (behind
                  ? `Nothing new in chess.com’s list from ${clock(behind.from)}. It makes a new one about every half hour, and Tabiya looks again at ${clock(behind.again)}.`
                  : `New games come in by themselves.${checked ? ` Last checked at ${clock(checked)}.` : ''}`)}
          </small>
        </div>
        <button
          className="button"
          disabled={running !== null}
          onClick={() =>
            void check().then(
              (n) => {
                const { behind: old } = useChessCom.getState();
                toast(n ? newGames(n) : old ? `Nothing new in chess.com’s list from ${clock(old.from)}` : 'No new games');
              },
              (e: Error) => toast(e.message, true),
            )
          }
        >
          <RefreshCw aria-hidden /> Check now
        </button>
        {manage && <button className="button" onClick={() => change({ chessCom: null })}>Disconnect</button>}
      </div>
    );

  return (
    <form
      className="chesscom"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setProblem(null);
        connect(name.trim())
          .then((n) => toast(n ? newGames(n) : 'Connected. Your next games will show up here.'))
          .catch((e: Error) => setProblem(e.message))
          .finally(() => setBusy(false));
      }}
    >
      <div>
        <label htmlFor={field}><strong>Do you play on chess.com?</strong></label>
        <small>All your games come in now, and new ones by themselves. Only your username is needed.</small>
      </div>
      <div className="row">
        <input
          id={field}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="chess.com username"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
        />
        <button className="button primary" disabled={busy || !name.trim()}>{busy ? 'Looking…' : 'Get my games'}</button>
      </div>
      {problem && <p className="field-error" role="alert">{problem}</p>}
    </form>
  );
}
