// Clocks tick many times a second, so they live outside the saved session and are written back
// whenever something happens in the game.
import { create } from 'zustand';
import { opposite, positionFromFen, turnOf, type Color } from '../chess/core.ts';
import { lastFen } from '../chess/game.ts';
import { activeGame, usePlay } from './store.ts';

export const useClocks = create<{ game: string | null; left: Record<Color, number> | null }>(() => ({
  game: null,
  left: null,
}));

export function commitClocks() {
  const { session, patchGame } = usePlay.getState();
  const { game, left } = useClocks.getState();
  if (session && left && game && session.games[game]?.clocks) patchGame(game, { clocks: { ...left } });
}

let before = performance.now();
function tick() {
  const now = performance.now();
  const passed = now - before;
  before = now;
  const { session, pause, end } = usePlay.getState();
  const game = session ? activeGame(session) : null;
  const clocks = useClocks.getState();
  if (!game?.clocks) {
    if (clocks.left) useClocks.setState({ game: null, left: null });
    return;
  }
  const fresh = clocks.game !== game.id || !clocks.left;
  const left = fresh ? { ...game.clocks } : { ...clocks.left! };
  // Time runs only while the game is on screen, has begun, and is not waiting for a decision.
  const onScreen = document.visibilityState === 'visible' && /^\/(play)?$/.test(location.pathname);
  if (!game.end && !pause && game.line.plies.length > 0 && onScreen && !fresh) {
    const turn = turnOf(lastFen(game.line));
    left[turn] = Math.max(0, left[turn] - passed);
    if (left[turn] === 0) {
      useClocks.setState({ game: game.id, left });
      commitClocks();
      const pos = positionFromFen(lastFen(game.line));
      const winner = opposite(turn);
      return end({ winner: pos.hasInsufficientMaterial(winner) ? null : winner, reason: 'timeout' });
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

export function startClocks() {
  setInterval(tick, 100);
  addEventListener('pagehide', commitClocks);
}
