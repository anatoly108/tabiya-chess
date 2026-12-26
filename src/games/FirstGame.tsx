import { Swords } from 'lucide-react';
import { Link } from '../ui/bits.tsx';

/** For the pages that live on the user's games, as long as there is none. */
export const FirstGame = ({ then = 'When it is over, you find it here and see where it turned.' }: { /** What comes of it. */ then?: string }) => (
  <div className="card first-game">
    <h2>Play your first game</h2>
    <p>Against a gentle opponent, with a warning before you lose a piece. {then}</p>
    <div className="row"><Link to="/" className="button primary"><Swords aria-hidden /> Play a game</Link></div>
  </div>
);
