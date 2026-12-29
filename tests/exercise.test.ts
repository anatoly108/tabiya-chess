import { afterAll, describe, expect, it } from 'vitest';
import type { Mistake } from '../shared/types.ts';
import { nodeEngine } from '../src/engine/node.ts';
import { judgeMove, mistakeExercise, type Exercise } from '../src/practice/exercise.ts';
import { puzzleExercise } from '../src/practice/patterns.ts';

const engine = nodeEngine('full');
afterAll(() => engine.dispose());

const mate = (fen: string, solution: string[], mateIn: number): Exercise => ({ id: fen, fen, solution, rule: 'mate', mateIn });
/** Quickest is Qxe6+ in three, and almost every other move mates as well, only later. */
const queen = mate('k5r1/p1p2Npp/1pK1P3/2b5/8/4P3/q2B4/8 b - - 6 32', ['a2e6', 'f7d6', 'a7a6', 'c6c7', 'e6d6'], 3);

describe('exercises', { timeout: 120_000 }, () => {
  it('follows the solution move by move without asking the engine', async () => {
    const never = { search: () => Promise.reject(new Error('not needed')) };
    expect(await judgeMove(queen, [], 'a2e6', never)).toMatchObject({ ok: true, done: false, left: 2, rest: ['f7d6', 'a7a6', 'c6c7', 'e6d6'] });
    expect(await judgeMove(queen, ['a2e6', 'f7d6', 'a7a6', 'c6c7'], 'e6d6', never)).toMatchObject({ ok: true, done: true });
  });

  it('accepts another checkmate, also a slightly longer one', async () => {
    const other = await judgeMove(queen, [], 'a2c4', engine);
    expect(other).toMatchObject({ ok: true, done: false, left: 3 });
    // The reply comes with the move to play after it, so there is still a hint.
    expect(other.rest.length).toBeGreaterThan(1);
    const two = mate('6k1/5ppp/8/8/8/8/8/RR4K1 w - - 0 1', ['a1a8'], 1);
    expect(await judgeMove(two, [], 'b1b8', engine)).toMatchObject({ ok: true, done: true });
  });

  it('sends the user back from a checkmate that takes far too long, and from a move that has none', async () => {
    const long = await judgeMove(queen, [], 'a7a5', engine);
    expect(long.ok).toBe(false);
    expect(long.slow).toBeGreaterThan(5);
    const only = mate('r1b5/pp2bQp1/8/q3kpN1/6n1/2PPB2P/PP3PP1/R4RK1 w - - 4 24', ['e3f4'], 5);
    expect(await judgeMove(only, [], 'e3d4', engine)).toMatchObject({ ok: false, slow: null });
    // Stalemate is no checkmate.
    const stale = mate('7k/5Q2/8/8/8/8/8/K7 w - - 0 1', ['f7g6'], 3);
    expect(await judgeMove(stale, [], 'f7g6', engine)).toMatchObject({ ok: false });
  });

  it('never takes the move from the game for the answer, and says what it allows', async () => {
    // Everything is lost here, but only the king's step to h6 is checkmate on the next move.
    const lost: Exercise = { id: 'x', fen: '3R4/1pp1N1pk/p3B3/1P2PPp1/2r5/P1n3B1/1KP4P/R7 b - - 1 35', solution: ['c3a4'], rule: 'best', mateIn: null, played: 'h7h6' };
    expect(await judgeMove(lost, [], 'h7h6', engine)).toMatchObject({ ok: false, mated: 1, answer: ['d8h8'] });
    expect(await judgeMove(lost, [], 'c4e4', engine)).toMatchObject({ ok: true });
  });

  it('plays a checkmate that was missed to the end, also when only its first moves are known', async () => {
    const missed = { id: 'x', kind: 'missed-mate', mateIn: 4, fen: queen.fen, line: ['a2c4'], played: 'a2a3' } as unknown as Mistake;
    const exercise = mistakeExercise(missed);
    expect(exercise.rule).toBe('mate');
    const first = await judgeMove(exercise, [], 'a2c4', engine);
    expect(first).toMatchObject({ ok: true, done: false });
    expect(first.rest.length).toBeGreaterThan(1);
    expect(mistakeExercise({ ...missed, kind: 'blunder', mateIn: null }).rule).toBe('best');
  });

  it('takes any checkmate in a pattern about checkmate, and any move as good in the others', async () => {
    const back = puzzleExercise(['p', '6k1/p4ppp/8/8/8/8/8/1RR3K1 b - - 0 1', 'a7a6 b1b8', 500]);
    expect(back).toMatchObject({ rule: 'mate', mateIn: 1 });
    expect(await judgeMove(back, [], 'c1c8', engine)).toMatchObject({ ok: true, done: true });
    // Two knights hang; the puzzle wants one of them.
    const free = puzzleExercise(['q', '4k3/7p/8/3n1n2/8/8/3R1R2/4K3 b - - 0 1', 'h7h6 d2d5 f5e7', 500]);
    expect(free.rule).toBe('line');
    expect(await judgeMove(free, [], 'f2f5', engine)).toMatchObject({ ok: true, done: true });
    expect(await judgeMove(free, [], 'e1e2', engine)).toMatchObject({ ok: false });
  });
});
