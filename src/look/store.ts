import { create } from 'zustand';
import type { Shape } from '../ui/Board.tsx';
import type { Mark } from './pictures.ts';

/** Between the look card, which works out what there is to see, and the board that shows it. */
export const useLook = create<{
  /** A look card is open, so the board says what is being pointed at. */
  watching: boolean;
  /** The square under the pointer, or of the piece in hand. */
  at: string | null;
  /** A click holds a square: it comes back when the pointer leaves the board, to point at what the card says about it. */
  held: string | null;
  /** What is there to be drawn, the newest last. The board shows the last one. */
  pictures: { id: string; fen: string; squares: Record<string, Mark>; shapes: Shape[] }[];
}>(() => ({ watching: false, at: null, held: null, pictures: [] }));
