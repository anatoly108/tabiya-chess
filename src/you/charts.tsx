// The pictures on the page about the user's own chess. One colour carries the data, grey is for comparison.
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { OUTCOME } from '../games/outcome.ts';
import { navigate, useChoice } from '../state/router.ts';
import { Segmented, dayOf, dayWithin } from '../ui/bits.tsx';
import { TOUCH } from '../ui/touch.ts';
import { HABIT_NAMES } from './advice.ts';
import type { GameFacts } from './facts.ts';
import { ratedOf, type Report, type Stage, type Step } from './report.ts';

type Measure = 'accuracy' | 'rating';
type Scale = { from: number; to: number; ticks: number[] };

/** Round numbers around the values, four or five of them. */
function scaleFor(values: readonly number[]): Scale {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const step = [10, 25, 50, 100, 200, 500].find((size) => Math.ceil(high / size) - Math.floor(low / size) <= 4) ?? 1000;
  const from = Math.floor(low / step) * step;
  const to = Math.max(from + step, Math.ceil(high / step) * step);
  return { from, to, ticks: Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step) };
}

/** The average of up to ten games, ending with each one. It starts once there are five. */
const averages = (values: readonly number[]): (number | null)[] =>
  values.map((_, i) => {
    const some = values.slice(Math.max(0, i - 9), i + 1);
    return some.length < 5 ? null : some.reduce((sum, value) => sum + value, 0) / some.length;
  });

const PERCENT: Scale = { from: 0, to: 100, ticks: [0, 25, 50, 75, 100] };

/** A dot for every game, the oldest first. Point at one to see which it was, click to look at it again. */
export function GameByGame({ games }: { games: GameFacts[] }) {
  const lists: Record<Measure, GameFacts[]> = { accuracy: games.filter((game) => game.accuracy !== null), rating: ratedOf(games) };
  const measures = (['accuracy', 'rating'] as const).filter((m) => lists[m].length >= 3);
  const [measure, setMeasure] = useChoice<Measure>('chart');
  const [at, setAt] = useState<number | null>(null);
  const shown = measures.find((m) => m === measure) ?? measures[0];
  if (!shown) return null;
  const list = lists[shown];
  const values = list.map((game) => game[shown]!);
  const scale = shown === 'accuracy' ? PERCENT : scaleFor(values);
  const x = (i: number) => ((i + 0.5) / list.length) * 100;
  const y = (value: number) => 100 - ((value - scale.from) / (scale.to - scale.from)) * 100;
  const line = shown === 'accuracy' ? averages(values) : values;
  const path = line.flatMap((value, i) => (value === null ? [] : [`${x(i)},${y(value)}`])).join(' ');
  const chosen = at === null ? null : (list[at] ?? null);
  const open = (game: GameFacts) => navigate(`/review/${game.id}`);

  /** Whether a click opens the game. A finger cannot point first: its first tap shows which game it is, and one on that opens it. */
  const opens = useRef(true);
  const point = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const named = (event.target as Element).closest('.tip') !== null;
    const next = named ? at : Math.max(0, Math.min(list.length - 1, Math.floor(((event.clientX - box.left) / box.width) * list.length)));
    if (event.type === 'pointerdown') opens.current = event.pointerType !== 'touch' || next === at;
    setAt(next);
  };
  const step = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && chosen) return open(chosen);
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    setAt(Math.max(0, Math.min(list.length - 1, (at ?? (by > 0 ? -1 : list.length)) + by)));
  };

  return (
    <section>
      <header className="section-head">
        <div>
          <h2>Game by game</h2>
          <small>{shown === 'accuracy' ? 'How close your moves were to the best ones.' : `How your rating${list[0]!.speed ? ` in ${list[0]!.speed} games` : ''} went up and down.`} {TOUCH ? 'Tap a dot to see which game it was.' : 'Click a game to look at it again.'}</small>
        </div>
        {measures.length > 1 && (
          <Segmented<Measure>
            label="What to show"
            value={shown}
            onChange={(value) => { setMeasure(value); setAt(null); }}
            options={[{ value: 'accuracy', label: 'Accuracy' }, { value: 'rating', label: 'Rating' }]}
          />
        )}
      </header>
      <figure className="sheet game-chart">
        <div className="plot">
          <div
            className="plot-area"
            role="group"
            tabIndex={0}
            aria-label={`${shown === 'accuracy' ? 'Accuracy' : 'Rating'} in your last ${list.length} games. Use the arrow keys to go through them.`}
            onPointerMove={point}
            onPointerDown={point}
            onPointerLeave={(event) => event.pointerType !== 'touch' && setAt(null)}
            onBlur={() => setAt(null)}
            onKeyDown={step}
            onClick={() => opens.current && chosen && open(chosen)}
          >
            {scale.ticks.map((tick) => <span key={tick} className="grid-line" style={{ top: `${y(tick)}%` }}><small>{tick}{shown === 'accuracy' && '%'}</small></span>)}
            {at !== null && <i className="cross-hair" style={{ left: `${x(at)}%` }} />}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden><polyline points={path} /></svg>
            {list.map((game, i) => <i key={game.id} className={`dot ${game.result}${i === at ? ' on' : ''}`} style={{ left: `${x(i)}%`, top: `${y(values[i]!)}%` }} />)}
            {chosen && (
              <div className={`tip${y(values[at!]!) < 45 ? ' below' : ''}`} style={{ left: `${x(at!)}%`, top: `${y(values[at!]!)}%`, translate: `-${x(at!)}% 0` }} role="status">
                <strong>{Math.round(values[at!]!)}{shown === 'accuracy' && '%'}</strong>
                <span>{OUTCOME[chosen.result] || 'Played'} against {chosen.opponent}</span>
                <small>{[dayOf(chosen.playedOn), chosen.opening].filter(Boolean).join(', ')}</small>
                {TOUCH && <span className="text-link">Look at it again</span>}
              </div>
            )}
          </div>
        </div>
        <figcaption>
          <span><i className="dot won" /> Won</span>
          {list.some(({ result }) => result === 'drawn') && <span><i className="dot drawn" /> Draw</span>}
          <span><i className="dot lost" /> Lost</span>
          {shown === 'accuracy' && path && <span><i className="dash" /> Average of ten games</span>}
          <span className="dates">{dayOf(list[0]!.playedOn)} to {dayWithin(list.at(-1)!.playedOn)}</span>
        </figcaption>
      </figure>
    </section>
  );
}

const nameOf = ({ from, to }: Stage) => (to === null ? `${from}+` : `${from}–${to}`);

/** Mistakes in 100 moves for every ten moves of a game. */
export function StageChart({ stages, worst }: { stages: Stage[]; worst: Stage }) {
  const top = Math.max(...stages.map(({ rate }) => rate), 1);
  return (
    <figure className="stage-chart" aria-label="Mistakes in 100 moves, by how far the game has gone">
      {stages.map((stage) => (
        <div key={stage.from} className={stage === worst ? 'worst' : ''} title={`${Math.round(stage.rate)} of 100 moves were mistakes. You made ${stage.moves} moves here.`}>
          <span className="column"><b>{Math.round(stage.rate)}</b><i style={{ '--share': stage.rate / top } as CSSProperties} /></span>
          <small>{nameOf(stage)}</small>
        </div>
      ))}
    </figure>
  );
}

const share = (value: number) => Math.round(value * 100);

/** Where the user stands with each habit, and where players of the next level do. */
export function StepChart({ next }: { next: Report['next'] }) {
  return (
    <div className="steps-chart">
      <div className="steps-head" aria-hidden>
        <span><i className="dot won" /> You</span>
        <span><i className="dot them" /> {next.rating}</span>
      </div>
      <ul>
        {next.steps.map((step) => <StepRow key={step.id} step={step} rating={next.rating} />)}
      </ul>
    </div>
  );
}

function StepRow({ step: { id, you, next, there, more }, rating }: { step: Step; rating: number }) {
  const words = HABIT_NAMES[id]!;
  return (
    <li>
      <span>
        <strong>{words.name}</strong>
        <small>{words.of}{there ? '. You are there already.' : more ? '' : ', the fewer the better'}</small>
      </span>
      <b><span className="sr">You </span>{share(you)}</b>
      <b><span className="sr">Players rated {rating} </span>{share(next)}</b>
      <span className="track" aria-hidden>
        <i className="way" style={{ left: `${Math.min(you, next) * 100}%`, width: `${Math.abs(you - next) * 100}%` }} />
        <i className="dot them" style={{ left: `${next * 100}%` }} />
        <i className="dot won" style={{ left: `${you * 100}%` }} />
      </span>
    </li>
  );
}
