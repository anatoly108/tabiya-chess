// What the demo says where the app does more.
import { ExternalLink } from 'lucide-react';
import { useRoute } from '../state/router.ts';
import { Link } from '../ui/bits.tsx';
import { TOUCH } from '../ui/touch.ts';
import { answers, model, type Recorded } from './coach.ts';
import { SOURCE } from './here.ts';

export const GetTheApp = ({ primary = false }: { primary?: boolean }) => (
  <a className={`button${primary ? ' primary' : ''}`} href={SOURCE} target="_blank" rel="noreferrer">Get the app <ExternalLink aria-hidden /></a>
);

/** In place of the field for a name on chess.com, which does not answer the pages of other websites. */
export function OwnGames() {
  const { page } = useRoute();
  return (
    <div className="chesscom">
      <div>
        <strong>Your own games</strong>
        <small>
          The app brings in everything you play on chess.com by itself. A website is not allowed to, so here you add a game by hand: copy its PGN and paste it{' '}
          {!TOUCH ? 'anywhere' : page === 'games' ? 'with “Add a game” above' : 'with “Add a game” on the page with all games'}.
        </small>
      </div>
      <GetTheApp />
    </div>
  );
}

export const TheCoach = () => (
  <>
    <p>In the app you ask it anything about any move, in your own words. You sign in with ChatGPT, it uses your own plan, and you choose the model and how long it thinks.</p>
    <p className="hint">This demo repeats answers that {model} gave in the app:</p>
    <Asked list={answers} />
  </>
);

const Asked = ({ list }: { list: readonly Recorded[] }) => (
  <ul className="asked-before">
    {[...new Map(list.map((one) => [one.to, one])).values()].map(({ to, name }) => <li key={to}><Link className="text-link" to={to}>{name}</Link></li>)}
  </ul>
);

/** Under a conversation, where the app has the field for a question of one's own. */
export const CoachNote = ({ list }: { list: readonly Recorded[] }) =>
  list.length ? (
    <p className="model-note">Recorded in the app with {model}. There you ask anything, on your own ChatGPT plan.</p>
  ) : (
    <div className="card">
      <p>Nobody has asked the coach about this position yet. In the app you can, on your own ChatGPT plan. The demo has its answers to these:</p>
      <Asked list={answers} />
    </div>
  );
