import { positionFromFen, type Color, type Role } from '../chess/core.ts';
import { COLORS, PieceIcon } from './Board.tsx';

const squareOf = (name: string) => 'abcdefgh'.indexOf(name[0]!) + 8 * (Number(name[1]) - 1);
const PROMOTED: Record<string, Role> = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' };

/** Where everything goes when a move is played. Castling moves two pieces, and en passant takes a pawn that stands next to the square. */
function played(fen: string, uci: string) {
  const { board } = positionFromFen(fen);
  const [from, to] = [squareOf(uci.slice(0, 2)), squareOf(uci.slice(2, 4))];
  const mover = board.get(from);
  const goes = new Map([[from, to]]);
  const row = from - (from & 7);
  if (mover?.role === 'king' && (Math.abs(from - to) === 2 || board.get(to)?.color === mover.color)) {
    const short = to > from;
    goes.set(from, row + (short ? 6 : 2)).set(row + (short ? 7 : 0), row + (short ? 5 : 3));
    return { goes, taken: null, becomes: undefined };
  }
  const aside = mover?.role === 'pawn' && (from & 7) !== (to & 7) && !board.has(to);
  return { goes, taken: aside ? row + (to & 7) : to, becomes: PROMOTED[uci[4] ?? ''] };
}

type Props = {
  fen: string;
  orientation: Color;
  move?: string | undefined;
  /** The move has been played. */
  played?: boolean;
  /** Pairs of squares, such as "c7e8", and squares to light up. */
  arrows?: string[];
  lit?: string[];
};

/** A small picture of a position, light enough to show dozens of them. With a move, it can be played on it. */
export function MiniBoard({ fen, orientation, move, played: over = false, arrows = [], lit = [] }: Props) {
  const [x, y] = orientation === 'white' ? [(square: number) => square & 7, (square: number) => 7 - (square >> 3)] : [(square: number) => 7 - (square & 7), (square: number) => square >> 3];
  const place = (square: number) => `${x(square) * 100}% ${y(square) * 100}%`;
  const { goes, taken, becomes } = move ? played(fen, move) : { goes: new Map<number, number>(), taken: null, becomes: undefined };
  return (
    <span className={`mini-board${over ? ' played' : ''}`} aria-hidden>
      {move && [move.slice(0, 2), move.slice(2, 4)].map((name) => <b key={name} style={{ translate: place(squareOf(name)) }} />)}
      {lit.map((name) => <b key={`lit ${name}`} className="lit" style={{ translate: place(squareOf(name)) }} />)}
      {[...positionFromFen(fen).board].map(([square, { role, color }]) => (
        <i key={square} className={goes.has(square) ? 'mover' : square === taken ? 'victim' : undefined} style={{ translate: place((over ? goes.get(square) : undefined) ?? square) }}>
          <PieceIcon role={over && goes.has(square) ? (becomes ?? role) : role} color={color} />
        </i>
      ))}
      {arrows.length > 0 && (
        <svg viewBox="0 0 8 8">
          {arrows.map((arrow) => <Arrow key={arrow} from={squareOf(arrow.slice(0, 2))} to={squareOf(arrow.slice(2, 4))} at={(square) => [x(square) + 0.5, y(square) + 0.5]} />)}
        </svg>
      )}
    </span>
  );
}

function Arrow({ from, to, at }: { from: number; to: number; at: (square: number) => [number, number] }) {
  const [[x1, y1], [x2, y2]] = [at(from), at(to)];
  const length = Math.hypot(x2 - x1, y2 - y1);
  return (
    <path
      fill={COLORS.threat}
      transform={`translate(${x1} ${y1}) rotate(${(Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI})`}
      d={`M0.15 -0.09H${length - 0.55}V-0.28L${length - 0.1} 0L${length - 0.55} 0.28V0.09H0.15Z`}
    />
  );
}
