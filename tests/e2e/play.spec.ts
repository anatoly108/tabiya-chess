import { expect, test } from '@playwright/test';
import { clickMove, dragMove, expectMoves, moves, openPosition, squareAt } from './board.ts';

test('sets up a game against a chosen opening and learns the line', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: 'White' }).check();
  await page.locator('.choice').click();
  await page.getByRole('button', { name: 'Any opening The bot decides' }).click();
  await page.getByRole('button', { name: /^Sicilian Defense/ }).click();
  await page.getByRole('button', { name: 'Use this opening' }).click();
  await page.getByRole('button', { name: 'Start game' }).click();

  await expect(page.locator('.your-move')).toContainText('e4');
  // Clicking a piece shows where it can go.
  const e2 = await squareAt(page, 'e2');
  await page.mouse.click(e2.x, e2.y);
  await expect(page.locator('square.move-dest:visible')).toHaveCount(2);
  await page.mouse.click(e2.x, e2.y);
  await expect(page.locator('square.move-dest:visible')).toHaveCount(0);

  await clickMove(page, 'e2e4');
  await expectMoves(page, ['e4', 'c5']);
  await dragMove(page, 'g1f3');
  await expectMoves(page, ['e4', 'c5', 'Nf3', 'd6']);

  await clickMove(page, 'a2a3');
  await expect(page.getByText('a3 leaves the line.')).toBeVisible();
  await page.getByRole('button', { name: 'Tell me' }).click();
  await expect(page.locator('.card.bad')).toContainText('d4');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expectMoves(page, ['e4', 'c5', 'Nf3', 'd6']);
  await clickMove(page, 'd2d4');
  await expectMoves(page, ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4']);
});

test('plays parallel games without touching the original', async ({ page }) => {
  await openPosition(page, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  await clickMove(page, 'e2e4');
  await expect.poll(async () => (await moves(page)).length).toBe(2);
  const original = await moves(page);

  await page.getByRole('button', { name: 'Parallel', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Parallel 1' })).toHaveAttribute('aria-selected', 'true');
  await page.getByText('Move both sides myself').click();
  await clickMove(page, 'b1c3');
  await expect.poll(async () => (await moves(page)).length).toBe(3);
  await clickMove(page, 'h7h6');
  await expect.poll(async () => (await moves(page)).length).toBe(4);

  // A parallel game can be split again, and reload keeps all of them.
  await page.getByRole('button', { name: 'New parallel game from this position' }).click();
  await clickMove(page, 'g1f3');
  await expect.poll(async () => (await moves(page)).length).toBe(5);
  await page.reload();
  await expect(page.getByRole('tab')).toHaveCount(3);

  await page.getByRole('tab', { name: 'Original' }).click();
  await expectMoves(page, original);
  await clickMove(page, 'd2d4');
  await expect.poll(async () => (await moves(page)).length).toBe(4);
  await page.getByRole('tab', { name: 'Parallel 1' }).click();
  await expect.poll(async () => (await moves(page)).slice(2)).toEqual(['Nc3', 'h6']);
  await page.getByRole('button', { name: 'Delete Parallel 1' }).click();
  await expect(page.getByRole('tab')).toHaveCount(2);
});

test('warns before a blunder and lets the user decide', async ({ page }) => {
  await openPosition(page, 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', { alarm: true });
  await dragMove(page, 'f1a6');
  await expect(page.getByText('Wait. Look at Ba6 again.')).toBeVisible();
  await page.getByRole('button', { name: 'What did I miss?' }).click();
  await expect(page.locator('.card.bad')).toContainText('Wins the bishop on a6.');
  await page.getByRole('button', { name: 'Take it back' }).click();
  await expectMoves(page, []);
  await dragMove(page, 'f1a6');
  await page.getByRole('button', { name: 'Keep it' }).click();
  await expect.poll(async () => (await moves(page)).length).toBe(2);
});

test('promotes to the chosen piece', async ({ page }) => {
  await openPosition(page, '8/P6k/8/8/8/8/8/K7 w - - 0 1');
  await clickMove(page, 'a7a8');
  await page.getByRole('button', { name: 'knight' }).click();
  await expect.poll(async () => (await moves(page))[0]).toBe('a8=N');
});

test('queues a move while the opponent thinks', async ({ page }) => {
  await openPosition(page, '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', { clock: { initial: 300, increment: 0 } });
  await clickMove(page, 'e2e4');
  await clickMove(page, 'e4e5');
  await expect.poll(async () => (await moves(page))[2]).toBe('e5');
  await expect(page.locator('.clock').first()).toHaveText(/4:5\d/);
});

test('wins, reviews the game and exports it', async ({ page }) => {
  await openPosition(page, '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  await dragMove(page, 'a1a8');
  await expect(page.getByRole('heading', { name: 'You won' })).toBeVisible();
  await page.getByRole('button', { name: 'Copy PGN' }).click();
  const pgn = await page.evaluate(() => navigator.clipboard.readText());
  expect(pgn).toContain('1. Ra8#');
  expect(pgn).toContain('[Result "1-0"]');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Save PGN file' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pgn$/);
  await page.getByRole('button', { name: 'Review game' }).click();
  await expect(page).toHaveURL(/\/review\/.+/);
  await expect(page.locator('.graph')).toBeVisible({ timeout: 30_000 });
});

test('asks before resigning', async ({ page }) => {
  await openPosition(page, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  await clickMove(page, 'e2e4');
  await expect.poll(async () => (await moves(page)).length).toBe(2);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Resign' }).click();
  await page.getByRole('button', { name: 'Play on' }).click();
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Resign' }).click();
  await page.getByRole('button', { name: 'Resign', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'You lost' })).toBeVisible();
});
