import { describe, expect, test } from 'vitest';
import { fenAfter, positionFromFen } from '../src/chess/core.ts';
import { fenAt, lastFen, moveLabel, sideAt } from '../src/chess/game.ts';
import { moveReader } from '../src/coach/links.ts';
import { CLASSICS } from '../src/data/classics.ts';
import { classicLine, clueOf, guessPlies, momentOf, nextToFind, plyOf } from '../src/learn/classics.ts';
import { patternById } from '../src/practice/patterns.ts';

const square = (name: string) => 'abcdefgh'.indexOf(name[0]!) + 8 * (Number(name[1]) - 1);

describe('famous games', () => {
  test('have a place for every label', () => {
    expect([plyOf('1.'), plyOf('1...'), plyOf('16.'), plyOf('17...')]).toEqual([0, 1, 30, 33]);
    expect(new Set(CLASSICS.map((c) => c.id)).size).toBe(CLASSICS.length);
  });

  test('have a famous move that can be asked for, with a clue that does not say it', () => {
    for (const classic of CLASSICS) {
      const { line, key, fen, lead, rest } = momentOf(classic);
      expect(fen).toBe(fenAt(line, key));
      expect(lead?.uci).toBe(line.plies[key - 1]!.uci);
      expect(rest.slice(0, line.plies.length - key)).toEqual(line.plies.slice(key).map(({ uci }) => uci));
      // A checkmate that is played out has to end in one.
      const { mate = null } = classic;
      if (mate) expect(positionFromFen(fenAfter(fen, rest.slice(0, 2 * mate - 1))).isCheckmate(), classic.id).toBe(true);
      expect(classic.notes[classic.key], classic.id).toBeTruthy();
      const { san, uci } = line.plies[key]!;
      const clue = clueOf(classic);
      expect(clue, classic.id).not.toContain(san);
      expect(clue, classic.id).not.toContain(uci.slice(2, 4));
      if (classic.practise) expect(patternById(classic.practise), classic.id).not.toBeNull();
    }
  });

  test('are found one after the other, then the ones that were looked up', () => {
    const ids = (found: string[], after?: string, shown: string[] = []) =>
      nextToFind(CLASSICS, ({ id }) => (found.includes(id) ? { right: 1 } : shown.includes(id) ? { right: 0 } : undefined), after)?.id;
    expect(ids([])).toBe('legal');
    expect(ids([], 'legal')).toBe('reti');
    expect(ids(['reti'], 'legal')).toBe('opera');
    expect(ids([], CLASSICS.at(-1)!.id)).toBe('legal');
    // The one on the board does not count as left, whether it was found or not.
    const all = CLASSICS.map(({ id }) => id);
    expect(ids(all.slice(1), 'legal')).toBeUndefined();
    expect(ids(all)).toBeUndefined();
    expect(ids([], 'legal', ['reti'])).toBe('opera');
    expect(ids(all.slice(2), undefined, ['legal', 'reti'])).toBe('legal');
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
      expect(moveLabel(line, ply)).toBe(label);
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
