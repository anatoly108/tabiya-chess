// Clocks tick many times a second, so they live outside the saved session and are written back
// whenever something happens in the game.
import { create } from 'zustand';
import { pagePath } from '../base.ts';
import { opposite, positionFromFen, turnOf, type Color } from '../chess/core.ts';
import { lastFen } from '../chess/game.ts';
import { activeGame, usePlay } from './store.ts';

export const useClocks = create<{ game: string | null; left: Record<Color, number> | null }>(() => ({
  game: null,
  left: null,
}));

/** Only when time has passed: a window that nobody looks at may hold an older state of the game, which is not to come back. */
export function commitClocks() {
  const { session, patchGame } = usePlay.getState();
  const { game, left } = useClocks.getState();
  const kept = session && game ? session.games[game]?.clocks : null;
  if (left && kept && (left.white !== kept.white || left.black !== kept.black)) patchGame(game!, { clocks: { ...left } });
}

let before = performance.now();
let wasOnScreen = false;

/** Time runs only while the game is on screen, has begun, and is not waiting for a decision or for an engine that stopped. */
function tick(onFlag: (winner: Color | null) => void) {
  const now = performance.now();
  // A longer gap means the computer was asleep, and that is nobody's thinking time.
  const passed = Math.min(1000, now - before);
  before = now;
  const onScreen = document.visibilityState === 'visible' && /^\/(play)?$/.test(pagePath());
  const counts = onScreen && wasOnScreen;
  wasOnScreen = onScreen;
  const { session, engineError } = usePlay.getState();
  const game = session ? activeGame(session) : null;
  const clocks = useClocks.getState();
  if (!game?.clocks) {
    if (clocks.left) useClocks.setState({ game: null, left: null });
    return;
  }
  const fresh = clocks.game !== game.id || !clocks.left;
  const left = fresh ? { ...game.clocks } : { ...clocks.left! };
  if (!game.end && !game.pause && !engineError && game.line.plies.length > 0 && counts && !fresh) {
    const turn = turnOf(lastFen(game.line));
    left[turn] = Math.max(0, left[turn] - passed);
    if (left[turn] === 0) {
      useClocks.setState({ game: game.id, left });
      commitClocks();
      const pos = positionFromFen(lastFen(game.line));
      const winner = opposite(turn);
      return onFlag(pos.hasInsufficientMaterial(winner) ? null : winner);
    }
  }
  useClocks.setState({ game: game.id, left });
}

/** After a move the increment was added in the session, so the ticking copy starts from there. */
export function resetClocks() {
  const { session } = usePlay.getState();
  const game = session ? activeGame(session) : null;
  useClocks.setState({ game: game?.id ?? null, left: game?.clocks ? { ...game.clocks } : null });
}

export function startClocks(onFlag: (winner: Color | null) => void) {
  setInterval(tick, 100, onFlag);
  // Hidden pages tick rarely, so close the account at the moment the page goes away.
  document.addEventListener('visibilitychange', () => {
    tick(onFlag);
    if (document.visibilityState === 'hidden') commitClocks();
  });
  addEventListener('pagehide', commitClocks);
}
