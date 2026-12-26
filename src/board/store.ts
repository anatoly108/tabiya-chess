import { create } from 'zustand';
import { freeBoard, restored, saved, type FreeBoard, type Saved } from './lines.ts';

const KEY = 'tabiya-board';

function kept(): FreeBoard {
  try {
    const text = localStorage.getItem(KEY);
    return (text && restored(JSON.parse(text) as Saved)) || freeBoard();
  } catch {
    return freeBoard();
  }
}

type State = { board: FreeBoard; /** What was on it before another position took its place. */ before: FreeBoard | null };

/** What is on the free board. It is still there after a look at something else, and after a reload. */
export const useFree = create<State>(() => ({ board: kept(), before: null }));

export function put(board: FreeBoard) {
  localStorage.setItem(KEY, JSON.stringify(saved(board)));
  useFree.setState({ board });
}

/** Starts from another position. What was there can be brought back. */
export function open(next: FreeBoard) {
  const { board, before } = useFree.getState();
  put(next);
  useFree.setState({ before: board.line.plies.length ? board : before });
}

export function bringBack() {
  const { before } = useFree.getState();
  if (!before) return;
  put(before);
  useFree.setState({ before: null });
}
