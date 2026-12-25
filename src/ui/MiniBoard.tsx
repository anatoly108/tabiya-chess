import { positionFromFen, type Color } from '../chess/core.ts';
import { PieceIcon } from './Board.tsx';

/** A small picture of a position, light enough to show dozens of them. With a move, it can be played on it. */
export function MiniBoard({ fen, orientation, move, played = false }: { fen: string; orientation: Color; move?: string | undefined; played?: boolean }) {
  const place = (square: number) =>
    orientation === 'white' ? `${(square & 7) * 100}% ${(7 - (square >> 3)) * 100}%` : `${(7 - (square & 7)) * 100}% ${(square >> 3) * 100}%`;
  const [from, to] = move ? [move.slice(0, 2), move.slice(2, 4)].map((name) => 'abcdefgh'.indexOf(name[0]!) + 8 * (Number(name[1]) - 1)) : [];
  return (
    <span className={`mini-board${played ? ' played' : ''}`} aria-hidden>
      {from !== undefined && <b style={{ translate: place(from) }} />}
      {to !== undefined && <b style={{ translate: place(to) }} />}
      {[...positionFromFen(fen).board].map(([square, { role, color }]) => (
        <i key={square} className={square === from ? 'mover' : square === to ? 'victim' : undefined} style={{ translate: place(played && square === from ? to! : square) }}>
          <PieceIcon role={role} color={color} />
        </i>
      ))}
    </span>
  );
}
