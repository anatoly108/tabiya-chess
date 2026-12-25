import { positionFromFen, type Color } from '../chess/core.ts';
import { PieceIcon } from './Board.tsx';

/** A small picture of a position, light enough to show dozens of them. */
export function MiniBoard({ fen, orientation }: { fen: string; orientation: Color }) {
  const white = orientation === 'white';
  return (
    <span className="mini-board" aria-hidden>
      {[...positionFromFen(fen).board].map(([square, { role, color }]) => (
        <i
          key={square}
          style={{ gridColumn: white ? (square & 7) + 1 : 8 - (square & 7), gridRow: white ? 8 - (square >> 3) : (square >> 3) + 1 }}
        >
          <PieceIcon role={role} color={color} />
        </i>
      ))}
    </span>
  );
}
