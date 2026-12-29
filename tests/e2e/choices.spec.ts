import { existsSync } from 'node:fs';
import { EngineFile } from '../../server/engines.ts';
import { MAIA } from '../../shared/maia.ts';
import { expect, test, type Page } from './app.ts';
import { chessComGame, clickMove, dragMove, pieceOn } from './board.ts';

test.skip(!existsSync(new EngineFile(MAIA).path), 'Maia has not been downloaded on this computer.');

const options = (page: Page) => page.locator('.options li');
const arrows = (page: Page) => page.locator('.cg-shapes line');

/** 1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Nf3, where Qxf7 was checkmate, and White loses in the end. */
async function review(page: Page, me: string, them: string) {
  await page.goto('/games');
  await page.getByLabel('PGN', { exact: true }).fill(chessComGame(me, them));
  await page.getByRole('button', { name: 'Add and analyse' }).click();
  await expect(page).toHaveURL(/\/review\/.+/);
  await page.getByRole('button', { name: me }).click();
  await expect(page.locator('.graph')).toBeVisible({ timeout: 60_000 });
}

test('shows what people at any level play, on the board and in a list', async ({ page }) => {
  await review(page, 'learner_choice', 'rival_choice');
  await page.getByText('Moves', { exact: true }).click();
  await page.locator('.moves button', { hasText: 'Nf6' }).click();
  await page.getByText('Choices', { exact: true }).click();

  // The checkmate comes first, and the move that was played is marked.
  await expect(options(page).first()).toContainText('Qxf7#', { timeout: 60_000 });
  await expect(options(page).first()).toContainText('It is checkmate.');
  await expect(page.locator('.options li.played')).toContainText('Nf3');
  await expect(page.locator('.options li.played')).toContainText('you');
  await expect(page.locator('.choices-story')).toContainText('Of 100 players rated');
  await expect.poll(() => arrows(page).count()).toBeGreaterThan(1);

  // Stronger players find it more often.
  const found = async () => Number((await options(page).first().locator('.percent').innerText()).replace('%', ''));
  const slider = page.getByLabel(/^Players rated/);
  await slider.fill('400');
  const low = await found();
  await slider.fill('2200');
  await expect.poll(found).toBeGreaterThan(low);
  await expect(page.getByText('Players rated 2200', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to my level' }).click();
  await expect(page.getByText('Players rated 2200', { exact: true })).toHaveCount(0);

  // Pointing at a move plays it on the board, and a click keeps it there.
  await options(page).first().getByRole('button', { name: /Qxf7#/ }).hover();
  await expect.poll(() => pieceOn(page, 'f7')).toBe('white queen');
  await page.getByRole('heading', { name: 'White to move' }).hover();
  await expect.poll(() => pieceOn(page, 'f7')).toBe('black pawn');
  await options(page).first().getByRole('button', { name: /Qxf7#/ }).click();
  await expect(page.locator('.variation')).toContainText('4.Qxf7#');
  await expect(page.getByText('The game is over here.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to the game' }).click();
  await expect(options(page).first()).toContainText('Qxf7#', { timeout: 60_000 });

  // The move before is one step away, and any move can be tried on the board.
  await page.getByRole('button', { name: 'Instead of Nf6?' }).click();
  await expect(page.getByRole('heading', { name: 'Black to move' })).toBeVisible();
  await expect(page.locator('.options li.played')).toContainText('Nf6', { timeout: 60_000 });
  await clickMove(page, 'g7g6');
  await expect(page.locator('.variation')).toContainText('3...g6');
  await expect(options(page).first()).toBeVisible({ timeout: 60_000 });
});

test('keeps the choices back until an exercise is solved, and says how many find it', async ({ page }) => {
  await review(page, 'learner_d', 'rival_d');
  await page.locator('.moments button').first().click();
  await page.getByText('Choices', { exact: true }).click();
  await expect(page.getByText('Find it yourself first.')).toBeVisible();
  await expect(options(page)).toHaveCount(0);
  await page.waitForTimeout(800); // the opponent's move plays first
  await dragMove(page, 'h5f7');
  await expect(page.getByText('Yes, that is it.')).toBeVisible();
  await expect(page.locator('.finders')).toContainText(/(\d+ of 100 players|Hardly anybody) rated around 600 finds? Qxf7#\./);
  // The board goes back to the position the exercise was about.
  await expect(options(page).first()).toContainText('Qxf7#', { timeout: 60_000 });
  await expect.poll(() => pieceOn(page, 'h5')).toBe('white queen');
  await expect.poll(() => arrows(page).count()).toBeGreaterThan(1);
});

test('looks at a famous game through the eyes of others', async ({ page }) => {
  await page.goto('/learn/games/legal?ply=8');
  await page.getByText('Choices', { exact: true }).click();
  await expect(page.locator('.options li.played')).toContainText('Légal', { timeout: 40_000 });
  await expect(page.locator('.choices-story')).toContainText('as Légal did');
  await page.locator('.options li.played button').first().click();
  // Playing what was played goes on in the game.
  await expect(page.locator('.variation')).toHaveCount(0);
  await expect(page.locator('.verdict-card')).toContainText('5.Nxe5');
});

test('looking further never takes back how far it has looked, and every choice has a verdict', async ({ page }) => {
  await page.goto('/learn/games/legal?ply=6');
  await page.getByText('Choices', { exact: true }).click();
  const foot = page.locator('.choices-foot');
  const further = page.getByRole('button', { name: 'Look further' });
  await expect(further).toBeEnabled({ timeout: 60_000 });
  const seen = await page.evaluateHandle(() => {
    const all = { ahead: [] as number[], bare: 0 };
    const look = () => {
      const ahead = Number(/(\d+) moves ahead/.exec(document.querySelector('.choices-foot')?.textContent ?? '')?.[1]);
      if (ahead && ahead !== all.ahead.at(-1)) all.ahead.push(ahead);
      all.bare = Math.max(all.bare, document.querySelectorAll('.options li:not(:has(.glyph[role=img]))').length);
      requestAnimationFrame(look);
    };
    look();
    return all;
  });
  await further.click();
  await expect(foot).toContainText('Stockfish is looking further');
  await expect(foot).toContainText('Stockfish looked', { timeout: 60_000 });
  const { ahead, bare } = await seen.jsonValue();
  expect(ahead.length).toBeGreaterThan(1);
  expect(ahead).toEqual([...ahead].sort((a, b) => a - b));
  expect(bare).toBe(0);
});
