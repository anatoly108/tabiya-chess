import { create } from 'zustand';
import { INITIAL_FEN } from '../chess/core.ts';
import { freeBoard, restored, saved, type FreeBoard, type Saved } from './lines.ts';

const KEY = 'tabiya-board';

type State = { board: FreeBoard; /** What was on it before another position took its place. */ before: FreeBoard | null };

function kept(): State {
  try {
    const { board, before } = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { board?: Saved; before?: Saved | null };
    return { board: (board && restored(board)) || freeBoard(), before: before ? restored(before) : null };
  } catch {
    return { board: freeBoard(), before: null };
  }
}

/** What is on the free board. It is still there after a look at something else, and after a reload. */
export const useFree = create<State>(kept);
useFree.subscribe(({ board, before }) => localStorage.setItem(KEY, JSON.stringify({ board: saved(board), before: before && saved(before) })));

export const put = (board: FreeBoard) => useFree.setState({ board });

/** Everything but the pieces as they stand before a game. */
const worthKeeping = ({ line }: FreeBoard) => line.plies.length > 0 || line.startFen !== INITIAL_FEN;

/** Starts from another position. What was there can be brought back. */
export function open(next: FreeBoard) {
  const { board, before } = useFree.getState();
  useFree.setState({ board: next, before: worthKeeping(board) ? board : before });
}

/** Brings back what was there before. What is there now takes its place, so nothing is lost. */
export function bringBack() {
  const { board, before } = useFree.getState();
  if (before) useFree.setState({ board: before, before: worthKeeping(board) ? board : null });
}
