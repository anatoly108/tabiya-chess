import { ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FULL_STRENGTH, levelFor } from '../bot/bot.ts';
import { COLOR_NAME, type Color } from '../chess/core.ts';
import type { GameLine } from '../chess/game.ts';
import { DEMO } from '../demo/here.ts';
import { prepareMaia } from '../engine/people.ts';
import { leaveGame } from '../play/controller.ts';
import { timeFor } from '../play/SetupView.tsx';
import { usePlay } from '../play/store.ts';
import { navigate } from '../state/router.ts';
import { useSettings, type Setup } from '../state/settings.ts';
import { Dialog } from '../ui/bits.tsx';
import { MaiaProgress, useHasMaia, type MaiaState } from './MaiaProgress.tsx';
import { myRating, studyOf, useRivals } from './store.ts';

/** Asks who to play a position out against, and starts that game. */
export function PlayOn({ from, color, opponent, onClose }: { from: GameLine; color: Color; opponent: string | null; onClose: () => void }) {
  const { setup } = useSettings((s) => s.settings);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const progress = useRivals((s) => (opponent ? s.reading[opponent.toLowerCase()] : undefined));
  const rating = myRating();
  /** Whoever only looks at the demo may be on the way, and pay for every megabyte. */
  const size = !useHasMaia() && DEMO ? ', after a download of 46 MB' : '';
  /** Getting ready can take a while, and closing the window calls it off. */
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);

  const begin = (kind: string, choose: () => Promise<Partial<Setup>>) => async () => {
    setBusy(kind);
    setError(null);
    try {
      const chosen = await choose();
      if (!open.current) return;
      if (!(await leaveGame())) return setBusy(null);
      usePlay.getState().start({ ...setup, color, openings: [], guide: 'off', ...chosen }, null, { user: color, line: from });
      navigate('/');
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };
  const option = (kind: string, title: string, about: string, choose: () => Promise<Partial<Setup>>) => (
    <button className="choice" onClick={() => void begin(kind, choose)()} disabled={busy !== null}>
      <span>
        <strong>{title}</strong>
        <small>{busy === kind ? (progress ? 'Looking at how they play' : 'One moment') : about}</small>
      </span>
      <ArrowRight aria-hidden />
    </button>
  );
  const waiting: MaiaState = { ready: false, error: null, retry: () => undefined };
  return (
    <Dialog title="Play on from here" onClose={onClose}>
      <p>You have {COLOR_NAME[color]}. Who takes the other side?</p>
      <div className="play-on">
        {opponent &&
          option('rival', opponent, `With their habits, at their level${size}`, async () => {
            const [study] = await Promise.all([studyOf(opponent).then((known) => known ?? useRivals.getState().study(opponent)), prepareMaia()]);
            const theirs = study.rating ?? rating;
            return { bot: 'person', rating: theirs, rival: { name: study.name, rating: theirs } };
          })}
        {option('person', 'Maia', `Plays like the people you meet, about ${rating}${size}`, async () => {
          await prepareMaia();
          return { bot: 'person', rating };
        })}
        {option('stockfish', 'Stockfish', setup.elo >= FULL_STRENGTH ? 'Full strength' : `${levelFor(setup.elo).name}, ${setup.elo}, as in your last game`, async () => ({ bot: 'stockfish' }))}
      </div>
      <p>{timeFor(setup.clock)}</p>
      {busy && busy !== 'stockfish' && <MaiaProgress maia={waiting} />}
      {error && <p className="field-error" role="alert">{error}</p>}
    </Dialog>
  );
}
