import { expect, test, type Page } from './app.ts';
import { chessComGame, clickMove, dragMove, pieceOn } from './board.ts';

const add = async (page: Page, pgn: string) => {
  await page.goto('/games');
  await page.getByLabel('PGN', { exact: true }).fill(pgn);
  await page.getByRole('button', { name: 'Add and analyse' }).click();
};

test('finds a missed checkmate in a pasted game, and brings it back in practice', async ({ page }) => {
  await page.goto('/review');
  await page.evaluate((pgn) => navigator.clipboard.writeText(pgn), chessComGame('learner_one', 'rival_one'));
  await page.getByRole('button', { name: 'Paste from clipboard' }).click();
  await expect(page).toHaveURL(/\/review\/.+/);
  await page.getByRole('button', { name: 'learner_one' }).click();
  await expect(page.locator('.graph')).toBeVisible({ timeout: 30_000 });

  const moment = page.locator('.moments button').first();
  await expect(moment).toContainText('Missed checkmate in 1');
  await moment.click();
  await expect(page.getByText('there was checkmate in 1')).toBeVisible();
  await page.waitForTimeout(800); // the opponent's move plays first
  await clickMove(page, 'g1f3');
  await expect(page.getByText('Nf3 is what you played in the game.')).toBeVisible();
  await page.waitForTimeout(700); // the wrong move goes back
  await clickMove(page, 'h5f7');
  await expect(page.getByText('Found it.')).toBeVisible();
  // White also walked into a checkmate later on.
  await page.getByRole('button', { name: 'Next moment' }).click();
  await expect(page.getByText('You played dxe5, the pawn from d4 taking the pawn on e5. Find something better.')).toBeVisible();

  // Pointing at a move plays it on the board, and leaving takes it back.
  await page.getByRole('button', { name: 'dxe5', exact: true }).hover();
  await expect.poll(() => pieceOn(page, 'e5')).toBe('white pawn');
  expect(await pieceOn(page, 'd4')).toBeNull();
  await expect(page.locator('.cg-shapes line')).toHaveCount(1);
  await page.getByRole('heading', { name: 'White to move' }).hover();
  await expect.poll(() => pieceOn(page, 'e5')).toBe('black pawn');
  await expect(page.locator('.cg-shapes line')).toHaveCount(0);
  await moment.hover();
  await expect.poll(() => pieceOn(page, 'f3')).toBe('white knight');
  await page.getByRole('heading', { name: 'Habits' }).hover();
  await expect.poll(() => pieceOn(page, 'f3')).toBeNull();

  // Any other move can be tried on the board, and the game itself stays as it was.
  await page.getByText('Moves', { exact: true }).click();
  await page.locator('.moves button', { hasText: 'Qh5' }).click();
  await dragMove(page, 'g7g6');
  await expect(page.locator('.variation')).toContainText('3...g6');
  await page.getByRole('button', { name: 'Back to the game' }).click();
  await expect(page.locator('.variation')).toHaveCount(0);

  await page.goto('/practice/missed-mate');
  await expect(page.getByText('You had checkmate in 1 and played Nf3, the knight from g1 to f3.')).toBeVisible();
  await page.waitForTimeout(800);
  await dragMove(page, 'h5f7');
  await expect(page.getByText('Yes, that is it.')).toBeVisible();
});

test('imports many games at once and recognises ones it already has', async ({ page }) => {
  // Somebody who has said who they are may still look at the games of others.
  await add(page, chessComGame('learner_known', 'rival_known'));
  await page.getByRole('button', { name: 'learner_known' }).click();
  await expect(page.locator('.side-note')).toBeVisible({ timeout: 30_000 });
  const two = `${chessComGame('learner_two', 'rival_a')}\n\n${chessComGame('rival_b', 'learner_two')}`;
  await add(page, two);
  await expect(page.getByText('2 games added')).toBeVisible();
  const outcome = (rival: string) => page.locator('.game-row', { hasText: rival }).locator('.outcome');
  await expect(outcome('rival_a')).toHaveText('0-1');
  // One answer is enough for both games.
  await page.locator('.game-row', { hasText: 'rival_a' }).getByRole('link').first().click();
  await page.getByRole('button', { name: 'learner_two' }).click();
  await expect(page.getByText('Found you in 1 more game')).toBeVisible();
  await page.goto('/games');
  await expect(outcome('rival_a')).toHaveText('Lost');
  await expect(outcome('rival_b')).toHaveText('Won');

  await page.setInputFiles('input[type=file]', { name: 'games.pgn', mimeType: 'text/plain', buffer: Buffer.from(two) });
  await expect(page.getByText('2 you already had')).toBeVisible();
  await page.getByRole('button', { name: 'Delete learner_two vs rival_a' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.game-row', { hasText: 'rival_a' })).toHaveCount(0);
});

test('says which games in a file were left out', async ({ page }) => {
  await page.goto('/games');
  const variant = '[White "x"]\n[Black "y"]\n[Variant "Chess960"]\n\n1. e4 e5 *';
  await page.getByLabel('PGN', { exact: true }).fill(`${chessComGame('kept', 'other')}\n\n${variant}`);
  await page.getByRole('button', { name: 'Add and analyse' }).click();
  await expect(page.getByText('One game was left out. x vs y: Chess960 is not supported')).toBeVisible();
});

test('explains text that is not a game', async ({ page }) => {
  await page.goto('/games');
  const box = page.getByLabel('PGN', { exact: true });
  const press = page.getByRole('button', { name: 'Add and analyse' });
  await box.fill('The best first move is 1. e4, my teacher says.');
  await press.click();
  await expect(page.getByRole('alert')).toContainText('No chess moves found in that text. On chess.com, open the game');
  await box.fill('https://www.chess.com/game/live/123456789');
  await press.click();
  await expect(page.getByRole('alert')).toContainText('A link does not have the moves in it.');
});

test('keeps the place in a game through a reload, and the search through a visit', async ({ page }) => {
  await add(page, chessComGame('learner_place', 'rival_place'));
  await expect(page).toHaveURL(/\/review\/.+/);
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect.poll(() => pieceOn(page, 'h5')).toBe('white queen');
  await expect(page).toHaveURL(/ply=5/);
  await page.reload();
  await expect.poll(() => pieceOn(page, 'h5')).toBe('white queen');

  await page.goto('/games');
  await page.getByRole('searchbox', { name: 'Search games' }).fill('rival_place');
  await expect(page.locator('.game-row')).toHaveCount(1);
  await page.locator('.game-row').getByRole('link').first().click();
  await expect(page).toHaveURL(/\/review\/.+/);
  await page.goBack();
  await expect(page.locator('.game-row')).toHaveCount(1);
  await expect(page.getByRole('searchbox', { name: 'Search games' })).toHaveValue('rival_place');
});

test('plays on, and tries moves, from the position the better move belongs to', async ({ page }) => {
  await add(page, chessComGame('learner_best', 'rival_best'));
  await page.getByRole('button', { name: 'learner_best' }).click();
  await expect(page.locator('.graph')).toBeVisible({ timeout: 30_000 });
  await page.getByText('Moves', { exact: true }).click();
  await page.locator('.moves button', { hasText: 'Nf3' }).first().click();
  await page.getByRole('button', { name: 'Show best' }).click();
  // The board steps back to before 4.Nf3, and the checkmate can be played there.
  await expect.poll(() => pieceOn(page, 'f3')).toBeNull();
  await clickMove(page, 'h5f7');
  await expect(page.locator('.variation')).toContainText('4.Qxf7#');
  await page.getByRole('button', { name: 'Back to the game' }).click();
  await page.locator('.moves button', { hasText: 'Nf3' }).first().click();
  await page.getByRole('button', { name: 'Show best' }).click();
  await page.getByRole('button', { name: 'Play on' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Stockfish/ }).click();
  await expect.poll(() => pieceOn(page, 'h5')).toBe('white queen');
  expect(await pieceOn(page, 'f3')).toBeNull();
});

test('goes through pattern puzzles', async ({ page }) => {
  await page.goto('/practice/mateIn1');
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: 'Hint' }).click();
  await page.getByRole('button', { name: 'Another hint' }).click();
  await expect(page.getByText(/The move is/)).toBeVisible();
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(page.getByText(/The answer is/)).toBeVisible();
  await page.getByRole('button', { name: /Next/ }).click();
  await expect(page.locator('.session-dots .wrong')).toHaveCount(1);
});

test('lets the user take over from the shown answer', async ({ page }) => {
  await page.goto('/practice/mateIn3');
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: 'Show me' }).click();
  await page.getByRole('button', { name: 'Play it myself' }).click();
  const pieces = () => page.locator('cg-board piece:not(.ghost)').evaluateAll((all) => all.map((e) => `${e.className} ${(e as HTMLElement).style.transform}`).sort());
  await page.waitForTimeout(400);
  const before = await pieces();
  await page.waitForTimeout(1800);
  expect(await pieces()).toEqual(before);
});

test('corrects the side, and shows the result of a tried checkmate', async ({ page }) => {
  await page.goto('/games');
  await page.getByLabel('PGN', { exact: true }).fill('[White "wrong_way"]\n[Black "rival_c"]\n[Result "*"]\n\n1. f3 e5 2. g4 Nc6 3. h3 d6 *');
  await page.getByRole('button', { name: 'Add and analyse' }).click();
  await expect(page).toHaveURL(/\/review\/.+/);
  await page.getByRole('button', { name: 'wrong_way' }).click();
  await expect(page.locator('.graph')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.side-note')).toContainText('You are wrong_way, playing white.');
  await page.getByRole('button', { name: 'I was black' }).click();
  await expect(page.locator('.side-note')).toContainText('You are rival_c, playing black.');
  await expect(page.getByRole('button', { name: 'I am always rival_c, never wrong_way' })).toBeVisible();
  await expect(page.locator('.moments button').first()).toContainText('Missed checkmate in 1');

  await page.getByText('Moves', { exact: true }).click();
  await page.locator('.moves button', { hasText: 'g4' }).click();
  await clickMove(page, 'd8h4');
  await expect(page.locator('.variation')).toContainText('Black won. The game would end here.');
  await expect(page.getByRole('button', { name: 'Play it out' })).toBeDisabled();
});
