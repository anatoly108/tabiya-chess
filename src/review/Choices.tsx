import { Telescope } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { COLOR_NAME, turnOf } from '../chess/core.ts';
import type { Previous } from '../chess/tactics.ts';
import { THREADS, liveEngine } from '../engine/browser.ts';
import type { HumanView } from '../engine/maia.ts';
import { askPeople } from '../engine/people.ts';
import { usePicture } from '../look/LookCard.tsx';
import { MaiaProgress, useMaiaFor } from '../rivals/MaiaProgress.tsx';
import { myRating } from '../rivals/store.ts';
import { Glyph } from '../ui/labels.tsx';
import { MoveButton, Say } from '../ui/MoveName.tsx';
import { finished, type Label } from './analyse.ts';
import { HIGHEST, LOWEST, RATINGS, aboutMove, arrowsFor, choicesFrom, isGood, outOf100, storyOf, verdictOn, type Played } from './choices.ts';
import { toWhite, type Worth } from './score.ts';

type Props = {
  fen: string;
  previous: Previous;
  /** What was played here, if anything was. */
  played: Played | null;
  /** The best move, as far as it is known. Undefined while Stockfish is still looking. */
  best: string | undefined;
  /** Plays a move on the board. */
  onTry: (uci: string) => void;
  /** Another decision to look at. */
  children?: ReactNode;
};

/** What people of any rating play in a position, and what Stockfish thinks of it. */
export function Choices(props: Props) {
  if (finished(props.fen)) return <div className="card"><p>The game is over here.</p>{props.children}</div>;
  return <Decision {...props} />;
}

/** The rating to look through stays as it was set while the user goes through a game. */
const useChosen = create<{ rating: number | null }>(() => ({ rating: null }));
const STEP = 50;
const rounded = (rating: number) => Math.max(LOWEST, Math.min(HIGHEST, Math.round(rating / STEP) * STEP));


/** How many positions Stockfish looks at to compare the moves; each further look is four times as long. */
const FIRST_LOOK = 1_200_000 * THREADS;
const LOOKS = 2;

function Decision({ fen, previous, played, best, onTry, children }: Props) {
  const side = turnOf(fen);
  const maia = useMaiaFor(true);
  const { views, error, retry } = usePeople(fen, maia.ready);
  const mine = useMemo(() => rounded(myRating()), []);
  const rating = useChosen((s) => s.rating) ?? mine;
  const further = useFurtherLook(fen);

  // The moves stay the same while the slider moves; only how many people play them changes.
  const choices = useMemo(
    () => (views && best !== undefined ? choicesFrom(views, mine, [played?.uci, best, further.best]) : null),
    [views, mine, played?.uci, best, further.best],
  );
  const compared = useWorth(fen, choices?.map((c) => c.uci) ?? null, FIRST_LOOK * 2 ** further.looks);

  const { rows, verdicts } = useMemo(() => {
    const top = compared && compared.worth[compared.order[0]!];
    if (!choices || !compared || !top) return { rows: null, verdicts: {} as Record<string, Label> };
    const place = ({ uci }: { uci: string }) => (compared.order.indexOf(uci) + 1 || 99);
    return {
      // One that has just been found comes in as soon as Stockfish has compared it with the others.
      rows: choices.filter(({ uci }) => compared.worth[uci]).sort((a, b) => place(a) - place(b)),
      verdicts: Object.fromEntries(choices.flatMap(({ uci }) => (compared.worth[uci] ? [[uci, verdictOn(fen, top, compared.worth[uci], previous)]] : []))),
    };
    // The move before is the same one as long as the position is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choices, compared, fen]);

  const picture = useMemo(() => ({ squares: {}, shapes: rows ? arrowsFor(rows, verdicts, rating) : [] }), [rows, verdicts, rating]);
  usePicture(fen, picture);

  if (!maia.ready)
    return (
      <div className="card">
        <p>Maia learned from millions of games between people. It knows how many players of any rating choose each move.</p>
        <MaiaProgress maia={maia} />
      </div>
    );
  /** With checkmate in every line there is nothing left to look for. */
  const settled = compared !== null && Object.values(compared.worth).every(({ score }) => 'mate' in score);
  const rest = rows ? 100 - rows.reduce((sum, choice) => sum + outOf100(choice, rating), 0) : 0;
  // The best move is looked at further than the others.
  const depth = Math.max(compared?.depth ?? 0, further.depth);

  return (
    <div className="card choices">
      <div className="choices-head">
        <h3><span className={`disc ${side}`} aria-hidden /> {COLOR_NAME[side]} to move</h3>
        {children}
      </div>
      <div className="choices-rating">
        <label htmlFor="choices-rating">Players rated <strong>{rating}</strong></label>
        {rating !== mine && <button className="text-link" onClick={() => useChosen.setState({ rating: null })}>Back to my level</button>}
        <input
          id="choices-rating"
          type="range"
          min={LOWEST}
          max={HIGHEST}
          step={STEP}
          value={rating}
          onChange={(event) => useChosen.setState({ rating: Number(event.target.value) })}
          // The arrow keys belong to the game again once the pointer lets go.
          onPointerUp={(event) => event.currentTarget.blur()}
          style={{ '--fill': `${((rating - LOWEST) / (HIGHEST - LOWEST)) * 100}%` } as React.CSSProperties}
        />
      </div>
      {rows ? (
        <>
          <p className="choices-story"><Say said={storyOf(fen, rows, verdicts, played, rating)} /></p>
          <ul className="options">
            {rows.map((choice) => {
              const { uci, san } = choice;
              const verdict = verdicts[uci]!;
              const count = outOf100(choice, rating);
              return (
                <li key={uci} className={uci === played?.uci ? 'played' : undefined}>
                  <MoveButton move={{ fen, uci, kind: isGood(verdict) ? 'best' : 'played' }} onClick={() => onTry(uci)}>
                    <Glyph label={verdict} size="s" />
                    <strong>{san}</strong>
                    <em>{uci === played?.uci && played.tag}</em>
                    <span className="share" aria-hidden><i style={{ width: `${count}%` }} /></span>
                    <span className="percent">{count}<small>%</small></span>
                  </MoveButton>
                  <About fen={fen} uci={uci} worth={compared!.worth[uci]!} verdict={verdict} best={compared!.worth[compared!.order[0]!]!} previous={previous} />
                </li>
              );
            })}
          </ul>
          <div className="choices-foot">
            <p className="hint">
              {rest > 0 && <>Something else: {rest}%. </>}
              {further.busy ? `Stockfish is looking further: ${inMoves(depth)}` : settled ? 'Stockfish saw it through to checkmate' : `Stockfish looked ${inMoves(depth)}`}
            </p>
            {further.looks < LOOKS && !settled && (
              <button className="button" onClick={further.look} disabled={further.busy || !compared!.done}><Telescope aria-hidden /> Look further</button>
            )}
          </div>
        </>
      ) : error ? (
        <div className="row"><p className="hint">Maia did not answer. {error}</p><button className="button" onClick={retry}>Try again</button></div>
      ) : (
        <p className="hint choices-wait" role="status">Asking Maia and Stockfish</p>
      )}
    </div>
  );
}

/** Engines count the moves of each side one by one. People count both together. */
const inMoves = (depth: number) => `${Math.ceil(depth / 2)} moves ahead`;

function About({ fen, uci, worth, verdict, best, previous }: { fen: string; uci: string; worth: Worth; verdict: Label; best: Worth; previous: Previous }) {
  const said = useMemo(() => aboutMove(fen, uci, worth, verdict, best, previous), [fen, uci, worth, verdict, best, previous]);
  return said.length ? <p><Say said={said} /></p> : null;
}

/** On a walk through a game only the positions where the user stops for a moment count. */
const PAUSE = 120;

/** What people do here, one view for each of `RATINGS`. */
function usePeople(fen: string, ready: boolean): { views: HumanView[] | null; error: string | null; retry: () => void } {
  const [found, setFound] = useState<{ fen: string; views: HumanView[] | null; error: string | null } | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    const say = (views: HumanView[] | null, error: string | null) => live && setFound({ fen, views, error });
    const timer = setTimeout(() => void askPeople(fen, RATINGS).then((views) => say(views, null), (error: Error) => say(null, error.message)), PAUSE);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [fen, ready, tries]);
  const retry = () => {
    setFound(null);
    setTries(tries + 1);
  };
  return { views: null, error: null, ...(found?.fen === fen ? found : {}), retry };
}

type Compared = { worth: Record<string, Worth>; /** Best first. */ order: string[]; depth: number; done: boolean };

/** Lets Stockfish compare some moves with each other. */
function useWorth(fen: string, moves: string[] | null, nodes: number): Compared | null {
  const [found, setFound] = useState<(Compared & { fen: string }) | null>(null);
  const key = moves && [...moves].sort().join(' ');
  useEffect(() => {
    if (!key) return;
    const searchMoves = key.split(' ');
    const side = turnOf(fen);
    const abort = new AbortController();
    type Lines = Parameters<NonNullable<Parameters<typeof liveEngine.search>[0]['onUpdate']>>[0];
    const show = (lines: Lines, done: boolean) => {
      // Until every move has been looked at, there is nothing to compare.
      if (abort.signal.aborted || lines.length < searchMoves.length || (!done && lines.at(-1)!.depth < 8)) return;
      const worth = Object.fromEntries(lines.map(({ score, pv }) => [pv[0]!, { score: toWhite(score, side), line: pv }]));
      const { depth } = lines.at(-1)!;
      setFound((last) => {
        const old = last?.fen === fen && searchMoves.every((uci) => last.worth[uci]) ? last : null;
        // A longer search starts from the beginning, and says nothing new until it is past the one before.
        if (old && !done && depth < old.depth) return { ...old, done };
        // The rows keep their places while Stockfish thinks, so nothing jumps under the pointer.
        return { fen, worth, order: old && !done ? old.order : lines.map(({ pv }) => pv[0]!), depth, done };
      });
    };
    liveEngine
      .search({ fen, searchMoves, multipv: searchMoves.length, limit: { nodes }, signal: abort.signal, onUpdate: (lines) => show(lines, false) })
      .then(({ lines }) => show(lines, true))
      .catch(() => undefined);
    return () => abort.abort();
  }, [fen, key, nodes]);
  return found?.fen === fen ? found : null;
}

type Look = { fen: string; looks: number; best: string | null; busy: boolean; depth: number };

/** A longer search among all moves, for whatever the first one did not see. */
function useFurtherLook(fen: string): Look & { look: () => void } {
  const [state, setState] = useState<Look | null>(null);
  const now: Look = state?.fen === fen ? state : { fen, looks: 0, best: null, busy: false, depth: 0 };
  const running = useRef<AbortController>(undefined);
  useEffect(() => () => running.current?.abort(), [fen]);
  const look = () => {
    const { signal } = (running.current = new AbortController());
    const looks = now.looks + 1;
    setState({ ...now, busy: true });
    liveEngine
      .search({
        fen,
        limit: { nodes: FIRST_LOOK * 4 ** looks },
        signal,
        // It starts from the beginning, and says nothing new until it is past the one before.
        onUpdate: ([first]) => first && !signal.aborted && setState((last) => ({ ...now, busy: true, depth: Math.max(last?.depth ?? 0, first.depth) })),
      })
      .then(({ best }) => setState((last) => ({ ...now, looks, best, busy: false, depth: last?.depth ?? now.depth })))
      .catch(() => !signal.aborted && setState({ ...now, busy: false }));
  };
  return { ...now, look };
}
