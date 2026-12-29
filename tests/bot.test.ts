import { afterAll, describe, expect, it } from 'vitest';
import { FULL_STRENGTH, LEVELS, engineMove, noiseFor, styleBonus } from '../src/bot/bot.ts';
import { legalMoves, positionFromFen } from '../src/chess/core.ts';
import { lastFen, newLine } from '../src/chess/game.ts';
import { nodeEngine } from '../src/engine/node.ts';
import { lineFromSan } from './helpers.ts';

const engine = nodeEngine();
afterAll(() => engine.dispose());

describe('bot', { timeout: 300_000 }, () => {
  it('gets steadily less noisy as the rating rises', () => {
    const values = [300, 400, 500, 650, 800, 1000, 1100, 1300, 1320].map(noiseFor);
    for (let i = 1; i < values.length; i++) expect(values[i]!).toBeLessThan(values[i - 1]!);
  });

  it('plays a legal move at every level and in every style', async () => {
    const line = lineFromSan('e4 e5 Nf3 Nc6 Bc4 Nf6');
    const legal = new Set(legalMoves(positionFromFen(lastFen(line))).map((m) => m.uci));
    for (const { elo } of LEVELS)
      for (const style of ['balanced', 'attacking', 'solid'] as const)
        expect(legal.has(await engineMove(engine, line, { elo, style }))).toBe(true);
  });

  it('mates at full strength', async () => {
    const line = lineFromSan('e4 e5 Qh5 Nc6 Bc4 Nf6');
    expect(await engineMove(engine, line, { elo: FULL_STRENGTH, style: 'balanced' })).toBe('h5f7');
  });

  it('lets style show', () => {
    const pos = positionFromFen('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5');
    expect(styleBonus(pos, 'e1g1', 'solid')).toBeGreaterThan(styleBonus(pos, 'e1g1', 'attacking'));
    expect(styleBonus(pos, 'c4f7', 'attacking')).toBeGreaterThan(styleBonus(pos, 'c4f7', 'solid'));
    expect(newLine().plies).toEqual([]);
  });
});
