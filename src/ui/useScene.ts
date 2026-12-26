// Examples that play themselves: a position, a few moves, and what matters in between.
import { useEffect, useMemo, useState } from 'react';
import { fenAfter } from '../chess/core.ts';
import type { Example } from '../data/terms.ts';

export type Scene = { fen: string; before: string; move: string | null; arrows: string[]; lit: string[] };

const words = (text = '') => text.split(' ').filter(Boolean);

/** Every position of an example, with the arrows and squares that belong to it. */
export function scenesOf({ fen, moves, at = moves ? 1 : 0, arrows, lit }: Example): Scene[] {
  const ucis = words(moves);
  const fens = ucis.reduce((all, uci) => [...all, fenAfter(all.at(-1)!, [uci])], [fen]);
  return fens.map((after, i) => ({
    fen: after,
    before: fens[Math.max(0, i - 1)]!,
    move: ucis[i - 1] ?? null,
    arrows: i === at ? words(arrows) : [],
    lit: i === at ? words(lit) : [],
  }));
}

/** Plays an example over and over, with more time for the position it is about. */
export function useScene(example: Example): Scene {
  const scenes = useMemo(() => scenesOf(example), [example]);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const matters = scenes.findIndex((scene) => scene.arrows.length + scene.lit.length > 0);
  const [playing, setPlaying] = useState({ scenes, n: 0 });
  const n = playing.scenes === scenes ? playing.n : 0;
  useEffect(() => {
    if (still || scenes.length === 1) return;
    const last = n === scenes.length - 1;
    const timer = setTimeout(() => setPlaying({ scenes, n: last ? 0 : n + 1 }), last ? 2600 : n === matters ? 2000 : n === 0 ? 700 : 900);
    return () => clearTimeout(timer);
  }, [scenes, n, still, matters]);
  return scenes[still ? (matters < 0 ? scenes.length - 1 : matters) : n]!;
}
