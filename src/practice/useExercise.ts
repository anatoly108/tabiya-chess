// Runs one exercise on a board: the opponent's lead, the user's moves, replies, hints and the answer.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Outcome } from '../../shared/types.ts';
import { turnOf, type Color } from '../chess/core.ts';
import { extend, lastFen, makePly, newLine, type GameLine } from '../chess/game.ts';
import { liveEngine } from '../engine/browser.ts';
import { play, soundFor } from '../ui/sound.ts';
import { answerLength, judgeMove, prepare, type Exercise, type Verdict } from './exercise.ts';

export type ExerciseState = {
  exercise: Exercise;
  side: Color;
  line: GameLine;
  fen: string;
  lastMove: string | null;
  status: 'leading' | 'your-turn' | 'checking' | 'replying' | 'wrong' | 'solved' | 'revealed';
  /** The last wrong move, in UCI, and what is the matter with it. */
  wrong: { uci: string; why: Verdict } | null;
  /** Moves still to play until checkmate, once the first one is found. */
  left: number | null;
  /** 0 none, 1 which piece, 2 the move. */
  hint: 0 | 1 | 2;
  /** How it ends if the right moves come from here on, or how it has ended. */
  outcome: Outcome;
  /** The user is on, or finished on, another good way than the solution. */
  alternative: boolean;
  /** The move the solution wants now. */
  next: string | null;
  /** The trick has just been played, and its lines are on the board. */
  seen: boolean;
  move: (uci: string) => void;
  giveHint: () => void;
  reveal: () => void;
  retry: () => void;
  /** Ends whatever is still being shown move by move, with all of it on the board. */
  settle: () => void;
};

/** How an exercise ended, for when the user comes back to it. `clean` is whether it was solved at the first try. */
export type Ended = { how: 'solved' | 'revealed'; /** The moves on the board. */ moves: string[]; clean: boolean; left: number | null };

/** How long the reply waits after a right move, and after one that shows something worth looking at. */
const [REPLY, LOOK] = [420, 1700];

/**
 * Runs one exercise. `onDone` is called once, however often it is played again after that.
 * `other` is whether the user went another good way than the solution. With `ended`, it begins as it
 * was left the last time, and `slipped` is whether it has gone wrong before.
 */
export function useExercise(
  exercise: Exercise | null,
  onDone?: (outcome: Outcome, other: boolean, ended: Ended) => void,
  { ended, slipped = false }: { ended?: Ended | null | undefined; slipped?: boolean } = {},
): ExerciseState | null {
  const start = useMemo(() => (exercise ? newLine(exercise.fen) : null), [exercise]);
  const opened = start && ended ? extend(start, ended.moves) : start;
  const [line, setLine] = useState(opened);
  const [status, setStatus] = useState<ExerciseState['status']>(ended?.how ?? (exercise?.lead ? 'leading' : 'your-turn'));
  const [wrong, setWrong] = useState<ExerciseState['wrong']>(null);
  const [hint, setHint] = useState<0 | 1 | 2>(0);
  const soFar: Outcome = ended?.how === 'revealed' ? 'shown' : (ended?.clean ?? !slipped) ? 'clean' : 'helped';
  const [outcome, setOutcome] = useState(soFar);
  const [left, setLeft] = useState<number | null>(ended?.left ?? null);
  /** The moves expected from the start, which change when the user goes another way. */
  const [plan, setPlan] = useState<string[]>(exercise?.solution ?? []);
  const [current, setCurrent] = useState(exercise);
  const abort = useRef<AbortController>(new AbortController());
  const reported = useRef<string | null>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  const reset = () => {
    setLine(start);
    setPlan(exercise?.solution ?? []);
    setWrong(null);
    setLeft(null);
    setHint(0);
  };
  // A new exercise starts from scratch, in the same render that brings it in.
  if (exercise !== current) {
    setCurrent(exercise);
    reset();
    setLine(opened);
    setLeft(ended?.left ?? null);
    setStatus(ended?.how ?? (exercise?.lead ? 'leading' : 'your-turn'));
    setOutcome(soFar);
  }

  useEffect(() => {
    abort.current = new AbortController();
    reported.current = null;
    if (exercise && !ended) prepare(exercise, liveEngine);
    const lead = status === 'leading' ? exercise?.lead : undefined;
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
    // Whether there is a move to show first is settled when the exercise comes in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise]);

  /** Whoever has seen the answer cannot find it any more. */
  const spoil = (so: Outcome) => setOutcome((now) => (now === 'shown' ? now : so));
  const report = useCallback(
    (outcome: Outcome, other: boolean, ended: Ended) => {
      if (!exercise || reported.current === exercise.id) return;
      reported.current = exercise.id;
      done.current?.(outcome, other, ended);
    },
    [exercise],
  );

  if (!exercise || !line) return null;
  const step = line.plies.length;
  const fen = status === 'leading' ? exercise.lead!.fen : lastFen(line);
  const played = line.plies.map((p) => p.uci);
  const next = played.every((uci, i) => uci === plan[i]) ? (plan[step] ?? null) : null;
  const alternative = !played.every((uci, i) => uci === exercise.solution[i]);
  const { trick } = exercise;
  const seen = !!trick && !alternative && step === trick.ply + 1 && (status === 'replying' || status === 'solved' || status === 'revealed');
  const answer = extend(start!, exercise.solution.slice(0, answerLength(exercise)));

  const move = (uci: string) => {
    if (status !== 'your-turn' && status !== 'wrong') return;
    const before = lastFen(line);
    const ply = makePly(before, uci);
    if (!ply) return;
    const { signal } = abort.current;
    const moved = extend(line, [uci]);
    setLine(moved);
    setStatus('checking');
    setHint(0);
    play(soundFor(ply.san));
    void judgeMove(exercise, played, uci, liveEngine, signal)
      .then((verdict) => {
        if (signal.aborted) return;
        if (!verdict.ok) {
          // A long way to checkmate is still a way, so it is taken back without counting as a slip.
          if (!verdict.slow) {
            play('wrong');
            spoil('helped');
          }
          setWrong({ uci: ply.uci, why: verdict });
          setStatus('wrong');
          // Leave the wrong move on the board long enough to be seen.
          setTimeout(() => !signal.aborted && setLine(line), 550);
          return;
        }
        setWrong(null);
        setLeft(verdict.left);
        const finish = () => {
          play('right');
          setStatus('solved');
          const moves = [...played, ply.uci];
          report(outcome, !moves.every((move, i) => move === exercise.solution[i]), { how: 'solved', moves, clean: outcome === 'clean', left: verdict.left });
        };
        if (verdict.done) return void setTimeout(() => !signal.aborted && finish(), 200);
        setPlan([...played, ply.uci, ...verdict.rest]);
        setStatus('replying');
        setTimeout(() => {
          if (signal.aborted) return;
          const answered = extend(moved, verdict.rest.slice(0, 1));
          play(soundFor(answered.plies.at(-1)!.san));
          setLine(answered);
          setStatus('your-turn');
        }, trick?.ply === step && ply.uci === exercise.solution[step] ? LOOK : REPLY);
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
    left,
    hint,
    outcome,
    alternative,
    next,
    seen,
    move,
    giveHint: () => {
      // The second one is the move itself.
      spoil(hint === 0 ? 'helped' : 'shown');
      setHint(hint === 0 ? 1 : 2);
    },
    reveal: () => {
      spoil('shown');
      setWrong(null);
      setHint(0);
      setPlan(exercise.solution);
      setStatus('revealed');
      report('shown', false, { how: 'revealed', moves: answer.plies.map((p) => p.uci), clean: false, left: null });
      // Show the whole idea, from the position it starts in, until the user takes over.
      abort.current.abort();
      abort.current = new AbortController();
      const { signal } = abort.current;
      const show = (n: number) => {
        if (signal.aborted) return;
        setLine({ ...answer, plies: answer.plies.slice(0, n) });
        if (n > 0) play(soundFor(answer.plies[n - 1]!.san));
        if (n < answer.plies.length) setTimeout(() => show(n + 1), n && trick?.ply === n - 1 ? LOOK : 800);
      };
      const shared = alternative ? 0 : line.plies.length;
      show(Math.min(shared, answer.plies.length - 1));
    },
    settle: () => {
      if (status !== 'revealed') return;
      abort.current.abort();
      setLine(answer);
    },
    retry: () => {
      abort.current.abort();
      abort.current = new AbortController();
      reset();
      setStatus('your-turn');
    },
  };
}

