// Going through a game with side steps: any move can be tried on the board, and the game itself
// stays as it was.
import { useMemo, useState } from 'react';
import { fenAfter } from '../chess/core.ts';
import { extend, fenAt, lastFen, makePly, type GameLine, type Ply } from '../chess/game.ts';
import type { Previous } from '../chess/tactics.ts';
import type { CoachContext } from '../coach/facts.ts';
import type { LinkedMove } from '../coach/links.ts';
import { sharedMoves } from '../play/store.ts';
import { stopPointing } from './MoveName.tsx';
import { play, soundFor } from './sound.ts';

export type Walk = ReturnType<typeof useWalk>;

/** The move that led to a position. */
export const lastMoveAt = (line: GameLine, ply: number): Previous =>
  ply > 0 ? { fen: fenAt(line, ply - 1), uci: line.plies[ply - 1]!.uci } : null;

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
      if (shown.plies[ply]?.uci !== made.uci) {
        const base = variation ? Math.min(variation.base, ply) : ply;
        setVariation({ base, plies: [...shown.plies.slice(base, ply), made] });
      }
      setPly(ply + 1);
      return true;
    },

    /** Plays a line from the coach's answer about `talk`. */
    follow(talk: CoachContext, move: LinkedMove): boolean {
      const known = shown.plies.findIndex((_, i) => fenAt(shown, i) === talk.fen);
      const at = known >= 0 ? known : lastFen(shown) === talk.fen ? shown.plies.length : null;
      const reach = [[], [talk.played], [talk.best?.line[0]]].find(
        (moves) => moves.every(Boolean) && fenAfter(talk.fen, moves as string[]) === move.from,
      );
      if (at === null || !reach) return false;
      const full = extend({ startFen: line.startFen, plies: shown.plies.slice(0, at) }, [...(reach as string[]), ...move.line]);
      const base = sharedMoves(line, full);
      play(soundFor(full.plies.at(-1)!.san));
      stopPointing();
      setVariation(base === full.plies.length ? null : { base, plies: full.plies.slice(base) });
      setPly(full.plies.length);
      return true;
    },
  };
}
