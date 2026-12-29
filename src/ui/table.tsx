// The parts around a board: who is playing, what was captured, clocks, scores and moves.
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, GitFork } from 'lucide-react';
import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import type { Color, Role } from '../chess/core.ts';
import { inWords, positionFromFen, turnOf } from '../chess/core.ts';
import { fenAt, moveNumber, type GameLine } from '../chess/game.ts';
import { VALUE } from '../chess/trades.ts';
import type { Label, Review } from '../review/analyse.ts';
import { formatScore, winChance, describeScore, type Score } from '../review/score.ts';
import { PieceIcon } from './Board.tsx';
import { Glyph, LABELS, isError } from './labels.tsx';
import { MoveButton, Term } from './MoveName.tsx';
import { showBoard, showTask } from './touch.ts';

const FULL: [Role, number][] = [['queen', 1], ['rook', 2], ['bishop', 2], ['knight', 2], ['pawn', 8]];

/** Pieces of the other colour that `color` has captured, and the lead in points. */
function captured(fen: string, color: Color) {
  const { board } = positionFromFen(fen);
  const enemy = color === 'white' ? 'black' : 'white';
  const count = (side: Color, role: Role) => board.pieces(side, role).size();
  const taken = FULL.flatMap(([role, full]) => Array<Role>(Math.max(0, full - count(enemy, role))).fill(role));
  const total = (side: Color) => FULL.reduce((sum, [role]) => sum + count(side, role) * VALUE[role], 0);
  return { taken, enemy: enemy as Color, lead: total(color) - total(enemy) };
}

export function PlayerStrip({
  color,
  name,
  detail,
  fen,
  clock,
  active,
  thinking,
  children,
}: {
  color: Color;
  name: string;
  detail?: ReactNode;
  fen: string;
  clock?: number | null;
  active?: boolean;
  thinking?: boolean;
  children?: ReactNode;
}) {
  const { taken, enemy, lead } = captured(fen, color);
  return (
    <div className={`player${active ? ' active' : ''}`}>
      <span className={`disc ${color}`} aria-hidden />
      <div className="player-name">
        <strong>{name}</strong>
        {detail && <small>{detail}</small>}
        {thinking && <span className="dots" role="status" aria-label="Thinking"><i /><i /><i /></span>}
      </div>
      <div className="taken" aria-label={taken.length ? `Captured: ${taken.join(', ')}` : undefined}>
        {taken.map((role, i) => (
          <span key={i} className={role !== taken[i - 1] ? 'first' : ''}>
            <PieceIcon role={role} color={enemy} />
          </span>
        ))}
        {lead > 0 && <b><Term id="points">+{lead}</Term></b>}
      </div>
      {children}
      {clock != null && <ClockFace ms={clock} running={!!active} />}
    </div>
  );
}

function ClockFace({ ms, running }: { ms: number; running: boolean }) {
  const seconds = Math.max(0, ms / 1000);
  const m = Math.floor(seconds / 60);
  const text =
    seconds < 20 ? `${m}:${(seconds % 60).toFixed(1).padStart(4, '0')}` : `${m}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  return (
    <time className={`clock${running ? ' running' : ''}${seconds < 30 ? ' low' : ''}`}>{text}</time>
  );
}

export function EvalBar({ score, orientation }: { score: Score | null; orientation: Color }) {
  const white = score ? winChance(score, 'white') : 50;
  const whiteAhead = white >= 50;
  return (
    <div
      className={`eval-bar ${orientation}`}
      role="img"
      aria-label={score ? `${describeScore(score)}, ${formatScore(score)}` : 'No evaluation yet'}
      title={score ? describeScore(score) : undefined}
    >
      <i style={{ height: `${white}%`, '--white': `${white}%` } as CSSProperties} />
      {score && <b className={whiteAhead ? 'for-white' : 'for-black'}>{formatScore(score).replace(/^[+-]/, '')}</b>}
    </div>
  );
}

export function MoveList({
  line,
  current,
  onSelect,
  labels,
  forks = {},
  from = 0,
  pointable = false,
}: {
  line: GameLine;
  /** Number of moves played in the position on the board. */
  current: number;
  onSelect: (ply: number) => void;
  /** What each move was worth, for the ones that stand out. */
  labels?: (Label | undefined)[] | undefined;
  /** How many parallel games start after each ply. */
  forks?: Record<number, number>;
  /** Moves before this one are shared with another game and shown dimmed. */
  from?: number;
  /** Shows a move on the board while the mouse is on it. Not for a game that is being played. */
  pointable?: boolean;
}) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const box = list.current;
    if (!box) return;
    const element = box.querySelector('[aria-current]');
    if (!element) return void (box.scrollTop = 0);
    let height = 0;
    const show = (behavior: ScrollBehavior) => {
      height = box.clientHeight;
      const top = element.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      if (top < box.scrollTop + 24 || top > box.scrollTop + box.clientHeight - 60)
        box.scrollTo({ top: top - (height - element.clientHeight) / 2, behavior });
    };
    show('smooth');
    // What comes up above the list can leave it with less room.
    const observer = new ResizeObserver(() => box.clientHeight !== height && show('instant'));
    observer.observe(box);
    return () => observer.disconnect();
  }, [current, line]);

  const words = useMemo(() => line.plies.map(({ uci }, ply) => inWords(fenAt(line, ply), uci)), [line]);
  const rows: { number: number; plies: (number | null)[] }[] = [];
  line.plies.forEach((_, ply) => {
    if (turnOf(fenAt(line, ply)) === 'white') rows.push({ number: moveNumber(line, ply), plies: [ply] });
    else if (rows.length) rows.at(-1)!.plies.push(ply);
    else rows.push({ number: moveNumber(line, ply), plies: [null, ply] });
  });

  return (
    <ol className="moves" ref={list} aria-label="Moves">
      {rows.map((row) => (
        <li key={row.plies.find((p) => p !== null)}>
          <span className="move-number">{row.number}</span>
          {row.plies.map((ply, i) =>
            ply === null ? (
              <span key={i} className="move-gap">…</span>
            ) : (
              <MoveButton
                key={i}
                move={{ fen: fenAt(line, ply), uci: line.plies[ply]!.uci }}
                still={!pointable}
                title={pointable ? undefined : words[ply]}
                className={ply < from ? 'shared' : ''}
                aria-current={current === ply + 1 ? 'step' : undefined}
                onClick={() => { onSelect(ply + 1); showTask(); }}
              >
                {line.plies[ply]!.san}
                {labels?.[ply] && !['good', 'excellent', 'forced', 'best', 'book'].includes(labels[ply]) && <Glyph label={labels[ply]} size="s" />}
                {forks[ply + 1] && (
                  <span className="fork" title={`${forks[ply + 1]} parallel ${forks[ply + 1] === 1 ? 'game starts' : 'games start'} here`}>
                    <GitFork aria-hidden />
                  </span>
                )}
              </MoveButton>
            ),
          )}
        </li>
      ))}
    </ol>
  );
}

export function StepButtons({ ply, last, onStep }: { ply: number; last: number; onStep: (ply: number) => void }) {
  const step = (to: number) => () => {
    onStep(to);
    showBoard();
  };
  return (
    <div className="steps" role="group" aria-label="Go through the moves">
      <button aria-label="First position" disabled={ply <= 0} onClick={step(0)}><ChevronFirst /></button>
      <button aria-label="Previous move" disabled={ply <= 0} onClick={step(ply - 1)}><ChevronLeft /></button>
      <button aria-label="Next move" disabled={ply >= last} onClick={step(ply + 1)}><ChevronRight /></button>
      <button aria-label="Last position" disabled={ply >= last} onClick={step(last)}><ChevronLast /></button>
    </div>
  );
}

const W = 400;
const H = 84;

/** White's winning chances over the game. Click anywhere to go there. */
export function EvalGraph({
  review,
  line,
  ply,
  onSelect,
  side,
}: {
  review: Review;
  line: GameLine;
  ply: number;
  onSelect: (ply: number) => void;
  side: Color | null;
}) {
  const points = review.positions.map((p) => winChance(p.score, 'white'));
  const last = Math.max(1, points.length - 1);
  const x = (i: number) => (i / last) * W;
  const y = (value: number) => H - (value / 100) * H;
  const path = points.map((value, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(value).toFixed(1)}`).join('');
  const pick = (event: { clientX: number; currentTarget: Element }) => {
    const box = event.currentTarget.getBoundingClientRect();
    onSelect(Math.round(Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * last));
  };
  /** Where a finger came down, until it goes along the graph. Up or down it moves the page. */
  const finger = useRef<{ x: number; y: number } | null>(null);
  return (
    <div className="graph">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="White’s winning chances through the game"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          finger.current = event.pointerType === 'touch' ? { x: event.clientX, y: event.clientY } : null;
          if (!finger.current) pick(event);
        }}
        onPointerMove={(event) => {
          if (event.buttons !== 1) return;
          if (finger.current) {
            const along = Math.abs(event.clientX - finger.current.x);
            if (along < 8 || along < Math.abs(event.clientY - finger.current.y)) return;
            finger.current = null;
          }
          pick(event);
        }}
        onClick={pick}
      >
        <path className="graph-white" d={`${path}L${W} ${H}L0 ${H}Z`} />
        <line className="graph-middle" x1="0" x2={W} y1={H / 2} y2={H / 2} />
        <path className="graph-line" d={path} />
        <line className="graph-now" x1={x(ply)} x2={x(ply)} y1="0" y2={H} />
      </svg>
      {review.moves.map((move, i) => {
        const mine = side === null || turnOf(fenAt(line, i)) === side;
        return isError(move.label) && move.label !== 'inaccuracy' ? (
          <i
            key={i}
            className={mine ? '' : 'theirs'}
            style={{ left: `${((i + 1) / last) * 100}%`, top: `${100 - points[i + 1]!}%`, background: LABELS[move.label].tone }}
          />
        ) : null;
      })}
    </div>
  );
}
