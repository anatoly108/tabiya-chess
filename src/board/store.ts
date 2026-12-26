import { create } from 'zustand';
import { INITIAL_FEN } from '../chess/core.ts';
import { freeBoard, restored, saved, type FreeBoard, type Saved } from './lines.ts';

const KEY = 'tabiya-board';

type State = { board: FreeBoard; /** What was on it before other positions took its place. The latest comes first. */ before: FreeBoard[] };

/** How many of them are kept. */
const KEEP = 6;

function kept(): State {
  try {
    // An older version kept only one of them, and not in a list.
    const { board, before } = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { board?: Saved; before?: Saved[] | Saved | null };
    return { board: (board && restored(board)) || freeBoard(), before: [before ?? []].flat().flatMap((one) => restored(one) ?? []) };
  } catch {
    return { board: freeBoard(), before: [] };
  }
}

/** What is on the free board. It is still there after a look at something else, and after a reload. */
export const useFree = create<State>(kept);
useFree.subscribe(({ board, before }) => localStorage.setItem(KEY, JSON.stringify({ board: saved(board), before: before.map(saved) })));

export const put = (board: FreeBoard) => useFree.setState({ board });

/** Everything but the pieces as they stand before a game. */
const worthKeeping = ({ line }: FreeBoard) => line.plies.length > 0 || line.startFen !== INITIAL_FEN;

/** Starts from another position. What was there can be brought back. */
export function open(next: FreeBoard) {
  const { board, before } = useFree.getState();
  useFree.setState({ board: next, before: worthKeeping(board) ? [board, ...before].slice(0, KEEP) : before });
}

/** Brings back something that was there before. What is there now takes its place, so nothing is lost. */
export function bringBack(one: FreeBoard) {
  const { board, before } = useFree.getState();
  const rest = before.filter((other) => other !== one);
  useFree.setState({ board: one, before: worthKeeping(board) ? [board, ...rest] : rest });
}
