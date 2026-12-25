import { describe, expect, test } from 'vitest';
import { positionFromFen } from '../src/chess/core.ts';
import { fenAt, lastFen, sideAt } from '../src/chess/game.ts';
import { moveReader } from '../src/coach/links.ts';
import { CLASSICS } from '../src/data/classics.ts';
import { classicLine, guessPlies, labelOf, plyOf } from '../src/learn/classics.ts';

const square = (name: string) => 'abcdefgh'.indexOf(name[0]!) + 8 * (Number(name[1]) - 1);

describe('famous games', () => {
  test('have a place for every label', () => {
    expect([plyOf('1.'), plyOf('1...'), plyOf('16.'), plyOf('17...')]).toEqual([0, 1, 30, 33]);
    expect([0, 1, 30, 33].map(labelOf)).toEqual(['1.', '1...', '16.', '17...']);
    expect(new Set(CLASSICS.map((c) => c.id)).size).toBe(CLASSICS.length);
  });

  test.each(CLASSICS.map((c) => [c.id, c] as const))('%s can be played, guessed and read', (_, classic) => {
    const line = classicLine(classic);
    // Every move in the text was legal, or the line would be shorter.
    expect(line.plies.length).toBe(classic.moves.replace(/\d+\.|1-0|0-1/g, ' ').trim().split(/\s+/).length);
    if (classic.moves.endsWith('#')) expect(positionFromFen(lastFen(line)).isCheckmate()).toBe(true);
    expect(sideAt(line, plyOf(classic.key))).toBe(classic.hero);

    const guesses = guessPlies(classic, line);
    expect(guesses[0]).toBe(plyOf(classic.from));
    expect(guesses).toContain(plyOf(classic.key));
    expect(guesses.length).toBeGreaterThanOrEqual(4);
    expect(guesses.length).toBeLessThanOrEqual(14);

    for (const [label, text] of Object.entries(classic.notes)) {
      const ply = plyOf(label);
      expect(labelOf(ply)).toBe(label);
      expect(ply).toBeLessThan(line.plies.length);
      const [before, after] = [fenAt(line, ply), fenAt(line, ply + 1)];
      const pieces = moveReader([after, before])(text);
      // A move that is not legal where the text puts it stays plain text.
      const plain = pieces.filter((p) => typeof p === 'string').join(' ');
      expect(plain, `${label} ${text}`).not.toMatch(/\b[KQRBN][a-h1-8]?x?[a-h][1-8]\b|\b[a-h]x[a-h][1-8]\b|O-O/);
      // "The knight on d7": it has to stand there, before the move, after it, or in a line of the text.
      const seen = [before, after, ...pieces.flatMap((p) => (typeof p === 'string' ? [] : [p.after]))].map((fen) => positionFromFen(fen).board);
      for (const [, role, on] of text.matchAll(/\b(king|queen|rook|bishop|knight|pawn) on ([a-h][1-8])/g))
        expect(seen.some((board) => board.getRole(square(on!)) === role), `${label} the ${role} on ${on}: ${text}`).toBe(true);
    }
  });
});
