// Going through a game with side steps: any move can be tried on the board, and the game itself
// stays as it was.
import { useMemo, useState } from 'react';
import { fenAfter } from '../chess/core.ts';
import { extend, fenAt, lastFen, lastMoveAt, makePly, type GameLine, type Ply } from '../chess/game.ts';
import type { CoachContext } from '../coach/facts.ts';
import type { LinkedMove } from '../coach/links.ts';
import { sharedMoves } from '../play/store.ts';
import { stopPointing } from './MoveName.tsx';
import { play, soundFor } from './sound.ts';

export type Walk = ReturnType<typeof useWalk>;

/** Said to the coach about a move that is not part of the game. */
export const TRIED = 'The student is trying out this move in an analysis; it was not played in the game.';

/** What the coach has to know about the move that led to a position, or about the start of a game. */
export function talkAbout(line: GameLine, ply: number, more: Partial<CoachContext> = {}): CoachContext {
  const at = Math.max(0, ply - 1);
  return {
    fen: fenAt(line, at),
    history: line.plies.slice(0, at).map((p) => p.san),
    previous: lastMoveAt(line, at),
    user: null,
    opening: null,
    played: line.plies[ply - 1]?.uci ?? null,
    best: null,
    ...more,
  };
}

export function useWalk(line: GameLine, start = 0) {
  const [ply, setPly] = useState(() => Math.max(0, Math.min(line.plies.length, start)));
  const [variation, setVariation] = useState<{ base: number; plies: Ply[] } | null>(null);
  /** The game up to where the side step starts, and then the side step. */
  const shown = useMemo<GameLine>(
    () => (variation ? { startFen: line.startFen, plies: [...line.plies.slice(0, variation.base), ...variation.plies] } : line),
    [line, variation],
  );
  const fen = fenAt(shown, ply);
  /** Puts these moves on the board. Those that are in the game as well do not make a side step. */
  const show = (plies: Ply[]) => {
    const base = sharedMoves(line, { startFen: line.startFen, plies });
    setVariation(base === plies.length ? null : { base, plies: plies.slice(base) });
  };

  return {
    ply,
    variation,
    shown,
    fen,
    /** Whether the position on the board is part of the game. */
    onMain: !variation || ply <= variation.base,

    go(to: number) {
      const next = Math.max(0, Math.min(shown.plies.length, to));
      if (next === ply + 1) play(soundFor(shown.plies[ply]!.san));
      stopPointing();
      setPly(next);
    },

    goMain(to: number) {
      setVariation(null);
      stopPointing();
      setPly(Math.max(0, Math.min(line.plies.length, to)));
    },

    explore(uci: string): boolean {
      const made = makePly(fen, uci);
      if (!made) return false;
      play(soundFor(made.san));
      stopPointing();
      if (shown.plies[ply]?.uci !== made.uci) show([...shown.plies.slice(0, ply), made]);
      setPly(ply + 1);
      return true;
    },

    /** Plays a line that belongs to the position of `talk`, such as one from the coach's answer about it. */
    follow(talk: Pick<CoachContext, 'fen' | 'played' | 'best'>, move: Pick<LinkedMove, 'from' | 'line'>): boolean {
      const known = shown.plies.findIndex((_, i) => fenAt(shown, i) === talk.fen);
      const at = known >= 0 ? known : lastFen(shown) === talk.fen ? shown.plies.length : null;
      const reach = [[], [talk.played], [talk.best?.line[0]]].find(
        (moves) => moves.every(Boolean) && fenAfter(talk.fen, moves as string[]) === move.from,
      );
      if (at === null || !reach) return false;
      const full = extend({ startFen: line.startFen, plies: shown.plies.slice(0, at) }, [...(reach as string[]), ...move.line]);
      play(soundFor(full.plies.at(-1)!.san));
      stopPointing();
      show(full.plies);
      setPly(full.plies.length);
      return true;
    },
  };
}
