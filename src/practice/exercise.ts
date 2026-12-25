// One position to solve. The same rules serve the user's own mistakes, the pattern puzzles and
// "try it yourself" in a review.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Mistake } from '../../shared/types.ts';
import { opposite, positionFromFen, turnOf, type Color } from '../chess/core.ts';
import { extend, lastFen, makePly, newLine, type GameLine } from '../chess/game.ts';
import { liveEngine } from '../engine/browser.ts';
import type { EnginePool } from '../engine/pool.ts';
import { mateFor, toWhite, winChance } from '../review/score.ts';
import { play, soundFor } from '../ui/sound.ts';

export type Exercise = {
  id: string;
  /** The position to solve. */
  fen: string;
  /** The opponent's move that led here, played on the board first. */
  lead?: { fen: string; uci: string } | undefined;
  /** The user's move first, then the reply, and so on. */
  solution: string[];
  /**
   * line: the moves of the solution, in order. mate: any forced mate that is as quick.
   * best: any single move about as good as the best one.
   */
  rule: 'line' | 'mate' | 'best';
  mateIn: number | null;
};

export type Verdict = { ok: boolean; done: boolean; reply: string | null; exact: boolean };

const NO: Verdict = { ok: false, done: false, reply: null, exact: false };

/** Judges the user's move after `step` moves of the exercise have been played. */
export async function judgeMove(
  exercise: Exercise,
  fen: string,
  uci: string,
  step: number,
  engine: Pick<EnginePool, 'search'>,
  signal?: AbortSignal,
): Promise<Verdict> {
  const after = makePly(fen, uci);
  if (!after) return NO;
  const side = turnOf(fen);
  if (positionFromFen(after.fen).isCheckmate()) return { ok: true, done: true, reply: null, exact: true };
  const exact = exercise.solution[step] === uci;
  const options = signal ? { signal } : {};

  if (exercise.rule === 'line') {
    if (!exact) return NO;
    const reply = exercise.solution[step + 1] ?? null;
    return { ok: true, exact, reply, done: reply === null || exercise.solution.length <= step + 2 };
  }

  if (exercise.rule === 'mate') {
    const left = (exercise.mateIn ?? 1) - Math.floor(step / 2) - 1;
    if (left < 1) return NO;
    const { lines } = await engine.search({ fen: after.fen, limit: { nodes: 600_000 }, ...options });
    const mate = lines[0] ? mateFor(toWhite(lines[0].score, opposite(side)), side) : null;
    return mate !== null && mate <= left
      ? { ok: true, done: false, reply: lines[0]!.pv[0] ?? null, exact }
      : NO;
  }

  if (exact) return { ok: true, done: true, reply: null, exact };
  const best = exercise.solution[0]!;
  const evaluate = async (move: string) => {
    const { lines } = await engine.search({ fen, limit: { nodes: 400_000 }, searchMoves: [move], ...options });
    return winChance(toWhite(lines[0]!.score, side), side);
  };
  const target = await evaluate(best);
  return target - (await evaluate(uci)) < 5 ? { ok: true, done: true, reply: null, exact: false } : NO;
}

export const mistakeExercise = (mistake: Pick<Mistake, 'fen' | 'line' | 'kind' | 'mateIn'> & { id: string }, lead?: Exercise['lead']): Exercise => ({
  id: mistake.id,
  fen: mistake.fen,
  lead,
  solution: mistake.line,
  rule: mistake.kind === 'missed-mate' ? 'mate' : 'best',
  mateIn: mistake.mateIn,
});

export type ExerciseState = {
  exercise: Exercise;
  side: Color;
  line: GameLine;
  fen: string;
  lastMove: string | null;
  status: 'leading' | 'your-turn' | 'checking' | 'replying' | 'wrong' | 'solved' | 'revealed';
  /** The last wrong move, in UCI. */
  wrong: string | null;
  /** 0 none, 1 which piece, 2 the move. */
  hint: 0 | 1 | 2;
  /** Solved without a wrong move, a hint or looking at the answer. */
  clean: boolean;
  /** The user found a different move that is just as good. */
  alternative: boolean;
  /** The move the solution wants now. */
  next: string | null;
  move: (uci: string) => void;
  giveHint: () => void;
  reveal: () => void;
  retry: () => void;
};

/** Runs one exercise. `onDone` is called once, with whether it was solved without help. */
export function useExercise(exercise: Exercise | null, onDone?: (clean: boolean) => void): ExerciseState | null {
  const start = useMemo(() => (exercise ? newLine(exercise.fen) : null), [exercise]);
  const [line, setLine] = useState(start);
  const [status, setStatus] = useState<ExerciseState['status']>(exercise?.lead ? 'leading' : 'your-turn');
  const [wrong, setWrong] = useState<string | null>(null);
  const [hint, setHint] = useState<0 | 1 | 2>(0);
  const [clean, setClean] = useState(true);
  const [alternative, setAlternative] = useState(false);
  const [current, setCurrent] = useState(exercise);
  const abort = useRef<AbortController>(new AbortController());
  const reported = useRef<string | null>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  // A new exercise starts from scratch, in the same render that brings it in.
  if (exercise !== current) {
    setCurrent(exercise);
    setLine(start);
    setStatus(exercise?.lead ? 'leading' : 'your-turn');
    setWrong(null);
    setHint(0);
    setClean(true);
    setAlternative(false);
  }

  useEffect(() => {
    abort.current = new AbortController();
    reported.current = null;
    const { lead } = exercise ?? {};
    const timer = lead
      ? setTimeout(() => {
          const ply = makePly(lead.fen, lead.uci);
          if (ply) play(soundFor(ply.san));
          setStatus('your-turn');
        }, 650)
      : undefined;
    return () => {
      clearTimeout(timer);
      abort.current.abort();
    };
  }, [exercise]);

  const report = useCallback(
    (result: boolean) => {
      if (!exercise || reported.current === exercise.id) return;
      reported.current = exercise.id;
      done.current?.(result);
    },
    [exercise],
  );

  if (!exercise || !line) return null;
  const step = line.plies.length;
  const fen = status === 'leading' ? exercise.lead!.fen : lastFen(line);
  // Off the main line of a mate there is no prepared hint, only the engine's judgement.
  const next = line.plies.every((p, i) => p.uci === exercise.solution[i]) ? (exercise.solution[step] ?? null) : null;

  const move = (uci: string) => {
    if (status !== 'your-turn' && status !== 'wrong') return;
    const before = lastFen(line);
    const ply = makePly(before, uci);
    if (!ply) return;
    const { signal } = abort.current;
    const played = extend(line, [uci]);
    setLine(played);
    setStatus('checking');
    setHint(0);
    play(soundFor(ply.san));
    void judgeMove(exercise, before, uci, step, liveEngine, signal)
      .then((verdict) => {
        if (signal.aborted) return;
        if (!verdict.ok) {
          play('wrong');
          setWrong(uci);
          setClean(false);
          setStatus('wrong');
          // Leave the wrong move on the board long enough to be seen.
          setTimeout(() => !signal.aborted && setLine(line), 550);
          return;
        }
        setWrong(null);
        const finish = () => {
          play('right');
          setAlternative(!verdict.exact);
          setStatus('solved');
          report(clean);
        };
        if (verdict.done) return void setTimeout(() => !signal.aborted && finish(), 200);
        setStatus('replying');
        setTimeout(() => {
          if (signal.aborted) return;
          if (verdict.reply) {
            const answered = extend(played, [verdict.reply]);
            play(soundFor(answered.plies.at(-1)!.san));
            setLine(answered);
          }
          setStatus('your-turn');
        }, 420);
      })
      .catch(() => {
        if (signal.aborted) return;
        setLine(line);
        setStatus('your-turn');
      });
  };

  return {
    exercise,
    side: turnOf(exercise.fen),
    line,
    fen,
    lastMove: status === 'leading' ? null : (line.plies.at(-1)?.uci ?? exercise.lead?.uci ?? null),
    status,
    wrong,
    hint,
    clean,
    alternative,
    next,
    move,
    giveHint: () => {
      setClean(false);
      setHint(hint === 0 ? 1 : 2);
    },
    reveal: () => {
      setClean(false);
      setWrong(null);
      setStatus('revealed');
      report(false);
      // Show the whole idea, from the position it starts in, until the user takes over.
      abort.current.abort();
      abort.current = new AbortController();
      const count = exercise.rule === 'mate' ? (exercise.mateIn ?? 1) * 2 - 1 : exercise.rule === 'line' ? exercise.solution.length : 1;
      const full = extend(start!, exercise.solution.slice(0, count));
      const { signal } = abort.current;
      const show = (n: number) => {
        if (signal.aborted) return;
        setLine({ ...full, plies: full.plies.slice(0, n) });
        if (n > 0) play(soundFor(full.plies[n - 1]!.san));
        if (n < full.plies.length) setTimeout(() => show(n + 1), 800);
      };
      const shared = line.plies.every((p, i) => p.uci === full.plies[i]?.uci) ? line.plies.length : 0;
      show(Math.min(shared, full.plies.length - 1));
    },
    retry: () => {
      abort.current.abort();
      abort.current = new AbortController();
      setLine(start);
      setStatus('your-turn');
      setWrong(null);
      setHint(0);
    },
  };
}

