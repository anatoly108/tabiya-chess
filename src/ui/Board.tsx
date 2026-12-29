import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { chessgroundDests } from 'chessops/compat';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import '@lichess-org/chessground/assets/chessground.base.css';
import { addressOf } from '../base.ts';
import { positionFromFen, turnOf, type Color, type Role } from '../chess/core.ts';
import { makePly } from '../chess/game.ts';
import { useLook } from '../look/store.ts';
import { useSettings } from '../state/settings.ts';
import { usePointed } from './MoveName.tsx';
import { TOUCH } from './touch.ts';

export type ArrowKind = 'best' | 'played' | 'slip' | 'hint' | 'threat' | 'idea' | 'quiet';
/**
 * `width` is in 64ths of a square, and `label` a word or number at the tip, or in the corner of a square alone.
 * `won` is what White has won so far, in points. The board says it for whoever sits at the bottom.
 */
export type Shape = { from: string; to?: string; kind: ArrowKind; width?: number; label?: string; won?: number };
export type Badge = { square: string; glyph: string; tone: string };

export const COLORS: Record<ArrowKind, string> = {
  best: '#3f9b5b',
  played: '#c9492f',
  slip: '#d9772b',
  hint: '#2f7fb8',
  threat: '#c0392b',
  idea: '#d29a2f',
  quiet: '#6f7f7c',
};
const brush = (kind: ArrowKind) => ({
  key: kind,
  color: COLORS[kind],
  opacity: kind === 'quiet' ? 0.42 : 0.85,
  lineWidth: kind === 'quiet' ? 8 : 11,
});
const BRUSHES = {
  green: { key: 'g', color: COLORS.best, opacity: 0.8, lineWidth: 10 },
  red: { key: 'r', color: COLORS.threat, opacity: 0.8, lineWidth: 10 },
  blue: { key: 'b', color: COLORS.hint, opacity: 0.8, lineWidth: 10 },
  yellow: { key: 'y', color: COLORS.idea, opacity: 0.8, lineWidth: 10 },
  ...Object.fromEntries((Object.keys(COLORS) as ArrowKind[]).map((kind) => [kind, brush(kind)])),
};

/** A word or a number in the corner of a square, over whatever stands there. */
const tag = (text: string, tone: string) => {
  const width = 16 + 13 * text.length;
  return `<g transform="translate(${104 - width} -4)"><rect width="${width}" height="32" rx="16" fill="${tone}" stroke="#fff" stroke-width="2.500"/><text x="${width / 2}" y="16.500" text-anchor="middle" dominant-baseline="central" font-family="Archivo Variable, sans-serif" font-weight="800" font-size="21" fill="#fff">${text}</text></g>`;
};

/** Such as "+3" and "−2". */
const signed = (points: number) => (points > 0 ? `+${points}` : points < 0 ? `−${-points}` : '0');

/** A count, as good or bad news for the side at the bottom. */
function counted({ won, ...shape }: Shape, orientation: Color): Shape {
  if (won === undefined) return shape;
  const own = orientation === 'white' ? won : -won;
  return { ...shape, kind: own > 0 ? 'best' : own < 0 ? 'threat' : 'quiet', label: signed(own) };
}

export type BoardProps = {
  fen: string;
  orientation: Color;
  lastMove?: string | null;
  /** Which side can be moved from here. Omit for a board to look at. */
  movable?: Color | 'both' | null;
  onMove?: (uci: string) => void;
  /** Told about a click on a square, on a board without moves. */
  onSquare?: ((square: string) => void) | undefined;
  /** Lets the user queue a move while the opponent thinks. */
  premove?: boolean;
  shapes?: Shape[];
  badge?: Badge | null;
  /** The king that falls over, once the game is lost. */
  fallen?: Color | null;
  /** Letters and numbers at the edge, whatever the settings say. */
  coordinates?: boolean | undefined;
  label?: string;
  /** Lies over the board. */
  children?: ReactNode;
};

const PROMOTIONS: Role[] = ['queen', 'knight', 'rook', 'bishop'];

export function Board({
  fen,
  orientation,
  lastMove = null,
  movable = null,
  onMove,
  onSquare,
  premove = false,
  shapes = [],
  badge = null,
  fallen = null,
  coordinates: atTheEdge,
  label,
  children,
}: BoardProps) {
  const element = useRef<HTMLDivElement>(null);
  const ground = useRef<Api>(undefined);
  const moveHandler = useRef(onMove);
  const promotionCheck = useRef<(from: string, to: string) => boolean>(() => false);
  const [syncs, setSyncs] = useState(0);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const { coordinates: wanted, showMoves } = useSettings((s) => s.settings);
  const coordinates = atTheEdge ?? wanted;
  const spot = usePointed((s) => s.spot);
  /** What there is to see once the move that is being pointed at has been played. */
  const seen = usePointed((s) => (s.move?.after === fen && s.move.shapes.length ? s.move.shapes : null));
  // A picture belongs to one position. While another one is on the board, there is nothing to draw.
  const picture = useLook(({ pictures }) => (pictures.at(-1)?.fen === fen ? pictures.at(-1)! : null));
  const looking = useLook((s) => s.watching);
  /** A finger does not stay where it was, so the board shows what is being talked about. */
  const held = useLook((s) => (TOUCH ? s.held : null));

  const position = useRef(fen);

  const { turn, check, dests } = useMemo(() => {
    const pos = positionFromFen(fen);
    return { turn: turnOf(fen), check: pos.isCheck(), dests: chessgroundDests(pos) as Map<Key, Key[]>, pos };
  }, [fen]);

  useLayoutEffect(() => {
    moveHandler.current = onMove;
    promotionCheck.current = (from, to) => {
      const piece = positionFromFen(fen).board.get('abcdefgh'.indexOf(from[0]!) + 8 * (Number(from[1]) - 1));
      return piece?.role === 'pawn' && (to[1] === '1' || to[1] === '8');
    };
  });

  useEffect(() => {
    const api = Chessground(element.current!, {
      // Chessground listens for clicks only if the board is not view-only from the start, so a
      // board that is locked for a moment must not use it.
      viewOnly: !moveHandler.current,
      animation: { enabled: true, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200 },
      drawable: { enabled: true, brushes: BRUSHES },
      draggable: { showGhost: true },
      highlight: { lastMove: true, check: true },
      movable: {
        free: false,
        rookCastle: true,
        events: {
          after: (from, to, meta) => {
            if (promotionCheck.current(from, to)) {
              if (meta.premove) moveHandler.current?.(`${from}${to}q`);
              else return setPromotion({ from, to });
            } else moveHandler.current?.(from + to);
            // The board has already moved the piece; bring it back if the move was not kept.
            setSyncs((n) => n + 1);
          },
        },
      },
    });
    ground.current = api;
    // The board measures itself once, so tell it whenever the layout changes.
    const observer = new ResizeObserver(() => api.redrawAll());
    observer.observe(element.current!);
    return () => {
      observer.disconnect();
      api.destroy();
    };
  }, []);

  useEffect(() => {
    const api = ground.current!;
    const mine = movable === 'both' ? turn : movable;
    const { coordinates: drawn } = api.state;
    api.set({
      fen,
      orientation,
      turnColor: turn,
      check: check ? turn : false,
      lastMove: lastMove ? [lastMove.slice(0, 2) as Key, lastMove.slice(2, 4) as Key] : [],
      coordinates,
      movable: {
        color: mine ?? undefined,
        dests: mine === turn ? dests : new Map(),
        showDests: showMoves,
      },
      premovable: { enabled: premove, showDests: showMoves },
    } as Parameters<Api['set']>[0]);
    // What stands at the edge is only drawn together with the board itself.
    if (coordinates !== drawn) api.redrawAll();
    // A piece picked up in another game or for the other side is no longer selected.
    const { selected, pieces } = api.state;
    if (selected && (!mine || pieces.get(selected)?.color !== mine)) api.selectSquare(null);
    // A queued move answers the opponent's next move. After anything else, such as a take back or
    // a look at an earlier position, it belongs to a position that is gone.
    const before = position.current;
    position.current = fen;
    if (fen !== before) setPromotion(null);
    if (!premove || (fen !== before && !(lastMove && makePly(before, lastMove)?.fen === fen))) api.cancelPremove();
    else if (movable === turn) api.playPremove();
  }, [fen, orientation, turn, check, dests, lastMove, movable, premove, coordinates, showMoves, syncs]);

  useEffect(() => {
    const marks = new Map<Key, string>();
    const { pieces } = ground.current!.state;
    // A piece would hide what is drawn in the middle of its square.
    const mark = (square: string, look: string) => marks.set(square as Key, `${marks.get(square as Key) ?? (pieces.has(square as Key) ? 'look oc' : 'look')} look-${look}`);
    for (const [square, look] of Object.entries(picture?.squares ?? {})) mark(square, look);
    for (const square of spot?.squares ?? (held ? [held] : [])) mark(square, 'spot');
    ground.current!.set({ highlight: { custom: marks } });
  }, [picture, spot, held]);

  const looks = spot ? (spot.shapes ?? []) : (seen ?? picture?.shapes ?? []);
  const shapesKey = JSON.stringify([shapes, badge, looks]);
  useEffect(() => {
    const drawn: DrawShape[] = [...looks, ...shapes].map((shape) => counted(shape, orientation)).map(({ from, to, kind, width, label }) => label && !to ? { orig: from as Key, customSvg: { html: tag(label, COLORS[kind]) } } : ({
      orig: from as Key,
      ...(to ? { dest: to as Key } : {}),
      ...(width ? { modifiers: { lineWidth: width } } : {}),
      ...(label ? { label: { text: label, fill: COLORS[kind] } } : {}),
      brush: kind,
    }));
    if (badge) {
      const width = badge.glyph.length > 1 ? 40 : 46;
      drawn.push({
        orig: badge.square as Key,
        customSvg: {
          html: `<g transform="translate(76 4)"><circle cx="12" cy="12" r="17" fill="${badge.tone}" stroke="#fff" stroke-width="2.500"/><text x="12" y="12" text-anchor="middle" dominant-baseline="central" font-family="Archivo Variable, sans-serif" font-weight="800" font-size="${width / 2}" fill="#fff">${badge.glyph}</text></g>`,
        },
      });
    }
    ground.current!.setAutoShapes(drawn);
    // shapesKey stands for shapes and badge, which are rebuilt on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapesKey, orientation]);

  const squareUnder = (event: MouseEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left, event.clientY - box.top].map((n) => Math.max(0, Math.min(7, Math.floor((n / box.width) * 8)))) as [number, number];
    return orientation === 'white' ? `${'abcdefgh'[x]}${8 - y}` : `${'abcdefgh'[7 - x]}${y + 1}`;
  };
  /** Where the button went down, unless a piece was in hand already. */
  const pressed = useRef<{ square: string; fen: string } | null>(null);
  /** Tells the look card what is under the pointer; a piece that was picked up comes first. */
  const point = (event: PointerEvent<HTMLElement>) => {
    const { selected, draggable } = ground.current!.state;
    useLook.setState({ at: draggable.current?.orig ?? selected ?? squareUnder(event) });
  };
  /** A click that neither picks up a piece nor moves one holds the square. The next one there lets go of it. */
  const hold = (event: PointerEvent<HTMLElement>) => {
    const { selected } = ground.current!.state;
    const square = squareUnder(event);
    const clicked = pressed.current?.square === square && pressed.current.fen === fen && !selected;
    const again = clicked && useLook.getState().held === square;
    if (selected || again) useLook.setState({ held: null });
    else if (clicked) useLook.setState({ held: square });
    // A mouse still points at it then, and a finger at nothing any more.
    if (again && event.pointerType === 'touch') useLook.setState({ at: null });
    else point(event);
  };

  const finishPromotion = (role: Role | null) => {
    if (promotion && role) onMove?.(`${promotion.from}${promotion.to}${role === 'knight' ? 'n' : role[0]}`);
    setPromotion(null);
    setSyncs((n) => n + 1);
  };

  return (
    <div className={`board${fallen ? ` fallen-${fallen}` : ''}${onSquare ? ' asking' : ''}`} role="group" aria-label={label ?? 'Chess board'}>
      <div
        ref={element}
        className="cg-wrap"
        {...(onSquare && { onClick: (event) => onSquare(squareUnder(event)) })}
        {...(looking && {
          onPointerDownCapture: (event) => (pressed.current = event.button === 0 && !ground.current!.state.selected ? { square: squareUnder(event), fen } : null),
          onPointerMove: point,
          onPointerUp: hold,
          onPointerLeave: (event) => event.pointerType !== 'touch' && !ground.current!.state.selected && useLook.setState(({ held }) => ({ at: held })),
        })}
      />
      {children}
      {promotion && (
        <div
          className="promotion"
          onClick={() => finishPromotion(null)}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            finishPromotion(null);
          }}
        >
          <div
            className="promotion-choices"
            role="dialog"
            aria-label="Choose a piece"
            style={{
              insetInlineStart: `${('abcdefgh'.indexOf(promotion.to[0]!) * (orientation === 'white' ? 1 : -1) + (orientation === 'white' ? 0 : 7)) * 12.5}%`,
              [(promotion.to[1] === '8') === (orientation === 'white') ? 'top' : 'bottom']: 0,
            }}
          >
            {PROMOTIONS.map((role) => (
              <button
                key={role}
                aria-label={role}
                autoFocus={role === 'queen'}
                onClick={(event) => {
                  event.stopPropagation();
                  finishPromotion(role);
                }}
              >
                <PieceIcon role={role} color={turn} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const LETTER: Record<Role, string> = { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: 'P' };
const pictureOf = (set: string, color: Color, role: Role) => addressOf(`/pieces/${set}/${color[0]}${LETTER[role]}.svg`);

export function PieceIcon({ role, color, set }: { role: Role; color: Color; set?: string }) {
  const chosen = useSettings((s) => s.settings.pieces);
  return <img className="piece-icon" alt="" draggable={false} src={pictureOf(set ?? chosen, color, role)} />;
}

/** Piece images for the chosen set, as one small stylesheet. */
export function PieceStyles() {
  const { pieces, board } = useSettings((s) => s.settings);
  useEffect(() => {
    document.documentElement.dataset['board'] = board;
  }, [board]);
  const rules = (['white', 'black'] as const).flatMap((color) =>
    (Object.keys(LETTER) as Role[]).map(
      (role) =>
        `.cg-wrap piece.${role}.${color}{--piece:url(${pictureOf(pieces, color, role)})}`,
    ),
  );
  return <style>{rules.join('')}</style>;
}
