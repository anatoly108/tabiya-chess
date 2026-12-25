import { usePlay } from './store.ts';
import { GameView } from './GameView.tsx';
import { SetupView } from './SetupView.tsx';

export function PlayPage() {
  const session = usePlay((s) => s.session);
  return session ? <GameView session={session} /> : <SetupView />;
}
