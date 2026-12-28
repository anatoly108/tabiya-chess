import { RotateCcw, Swords } from 'lucide-react';
import { Fragment } from 'react';
import { turnOf } from '../chess/core.ts';
import { fenAt, moveLabel } from '../chess/game.ts';
import { MoveName, Say } from '../ui/MoveName.tsx';
import type { Walk } from '../ui/useWalk.ts';
import { finished } from './analyse.ts';
import { movesOf, playIt } from './explain.ts';
import { describeScore } from './score.ts';
import type { LiveScore } from './useLiveScore.ts';

/** The moves that were tried out, what Stockfish would do next, and the way back. */
export function VariationCard({ walk, live, onBack, onPlayOn }: { walk: Walk; live: LiveScore | null; onBack: () => void; onPlayOn: (() => void) | undefined }) {
  const { variation, shown, ply, fen } = walk;
  if (!variation) return null;
  return (
    <div className="card variation">
      <p className="sequence">
        {shown.plies.slice(variation.base).map((p, i) => {
          const at = variation.base + i;
          const before = fenAt(shown, at);
          return (
            <Fragment key={at}>
              <MoveName move={{ fen: before, uci: p.uci }}>{i === 0 || turnOf(before) === 'white' ? moveLabel(shown, at) : ''}{p.san}</MoveName>{' '}
            </Fragment>
          );
        })}
      </p>
      {live && ply > variation.base && (
        <p className="hint">
          {live.line.length ? (
            <>
              Stockfish would go on with <Say said={[...movesOf(fen, live.line, 3, 'idea'), '.', ...playIt(fen, live.line, 'idea', 5)]} />
            </>
          ) : (
            `${describeScore(live.score)}. The game would end here.`
          )}
        </p>
      )}
      <div className="row">
        <button className="button" onClick={onBack}><RotateCcw aria-hidden /> Back to the game</button>
        {onPlayOn && <button className="button" onClick={onPlayOn} disabled={finished(fen) !== null}><Swords aria-hidden /> Play it out</button>}
      </div>
    </div>
  );
}
