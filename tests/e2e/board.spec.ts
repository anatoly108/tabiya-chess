import { expect, test, type Page } from './app.ts';
import { clickMove, clickSquare, dragMove, pieceOn, squareAt } from './board.ts';

const card = (page: Page) => page.locator('.told .card');
/** Why nobody could play on from what is on the board. */
const problem = (page: Page) => page.locator('.panel-foot [role=status]');
const paste = (page: Page, text: string) =>
  page.evaluate((clip) => {
    const data = new DataTransfer();
    data.setData('text/plain', clip);
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);

test('tries moves for both sides, and keeps every line', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Board' }).click();
  for (const move of ['e2e4', 'e7e5', 'g1f3']) await clickMove(page, move);
  await expect(card(page)).toContainText('2.Nf3');
  await expect(card(page)).toContainText('Develops a knight and attacks the e5 pawn.');
  await expect(card(page)).toContainText('Stockfish would go on with');
  // A bad move is called one, once Stockfish has seen the position before it.
  await page.waitForTimeout(2500);
  await dragMove(page, 'g7g5');
  await expect(card(page)).toContainText(/Mistake|Blunder/, { timeout: 20_000 });

  // Back a move, and another try. The first line stays, and one click brings it back.
  await page.keyboard.press('ArrowLeft');
  await clickMove(page, 'b8c6');
  const others = page.locator('.other-lines');
  await expect(others).toContainText('2...g5');
  await expect(page.locator('.review-head')).toContainText("King's Knight Opening: Normal Variation");
  await page.reload();
  await expect.poll(() => pieceOn(page, 'c6')).toBe('black knight');
  await others.getByRole('button', { name: '2...g5' }).click();
  await expect.poll(() => pieceOn(page, 'g5')).toBe('black pawn');
  await expect(others).toContainText('2...Nc6');
  await others.getByRole('button', { name: 'Forget this line' }).click();
  await expect(others).toHaveCount(0);

  // Starting over can be taken back, even later, and what came after it is not lost either.
  await page.getByRole('button', { name: 'Start over' }).click();
  await expect.poll(() => pieceOn(page, 'e2')).toBe('white pawn');
  const before = page.locator('.boards-before button');
  await expect(before).toHaveCount(1);
  await clickMove(page, 'd2d4');
  await expect.poll(() => pieceOn(page, 'd4')).toBe('white pawn');
  await page.reload();
  await expect.poll(() => pieceOn(page, 'd4')).toBe('white pawn');
  await page.keyboard.press('Home');
  await expect(before).toHaveCount(1);
  await before.filter({ hasText: '1.e4 e5 2.Nf3' }).click();
  await expect.poll(() => pieceOn(page, 'g5')).toBe('black pawn');
  await page.keyboard.press('Home');
  await before.filter({ hasText: '1.d4' }).click();
  await expect.poll(() => pieceOn(page, 'g5')).toBeNull();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => pieceOn(page, 'd4')).toBe('white pawn');
});

test('holds a square that was clicked, and plays the trade on it', async ({ page }) => {
  // The knight on d5 is attacked by a knight and a rook, and protected by a pawn.
  await page.goto('/practice');
  await paste(page, '4k3/8/4p3/3n4/8/2N5/8/3RK3 w - - 0 1');
  await expect.poll(() => pieceOn(page, 'd5')).toBe('black knight');
  await page.locator('.panel').getByText('Look', { exact: true }).click();
  const look = page.locator('.card.look');
  await clickSquare(page, 'd5');
  await expect(look).toContainText('knight on d5');
  // On the way to the words the pointer leaves the board, and the card stays.
  const trade = look.locator('.play-link');
  await trade.hover();
  // Each of them stands there for less than a second.
  const soon = { timeout: 3000, intervals: [50] };
  await expect.poll(() => pieceOn(page, 'd5'), soon).toBe('white knight');
  await expect.poll(() => pieceOn(page, 'd5'), soon).toBe('black pawn');
  await expect.poll(() => pieceOn(page, 'd5'), soon).toBe('white rook');
  await expect(page.locator('.board .cg-custom-svgs')).toContainText('+1');
  await expect(look).toContainText('knight on d5');
  // Whoever points elsewhere has the position back.
  await page.locator('.panel h1, .panel h2, .panel h3').first().hover();
  await expect.poll(() => pieceOn(page, 'd5')).toBe('black knight');
  expect(await pieceOn(page, 'c3')).toBe('white knight');
});

test('says that it is over when a finished position is put on the board', async ({ page }) => {
  await page.goto('/practice');
  await paste(page, 'R5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1');
  await expect(card(page)).toContainText('checkmate');
  await expect(page.getByRole('button', { name: 'Play on' })).toBeDisabled();
});

test('sets up a position by hand and plays it out', async ({ page }) => {
  await page.goto('/board');
  await clickMove(page, 'e2e4');
  await page.getByRole('button', { name: 'Set up', exact: true }).click();
  // It was Black's move, but that has nothing to do with a new position.
  await expect(page.getByRole('radio', { name: 'Black', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Empty board' }).click();
  await expect(page.getByRole('radio', { name: 'White', exact: true })).toBeChecked();
  await expect(problem(page)).toHaveText('The board is empty.');
  await expect(page.getByRole('button', { name: 'Use this position' })).toBeDisabled();

  // A chosen piece goes on every square that is clicked, and comes off with a second click.
  await page.getByRole('radio', { name: 'white king' }).click();
  await clickSquare(page, 'g6');
  await page.getByRole('radio', { name: 'white rook' }).click();
  await clickSquare(page, 'a1');
  await clickSquare(page, 'c1');
  await clickSquare(page, 'c1');
  await expect(problem(page)).toHaveText('Black has no king.');
  // Or it is dragged onto the board.
  const from = (await page.getByRole('radio', { name: 'black king' }).boundingBox())!;
  const to = await squareAt(page, 'h7');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 60, to.y, { steps: 5 });
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => pieceOn(page, 'h7')).toBe('black king');
  expect(await pieceOn(page, 'c1')).toBeNull();
  // Two kings next to each other cannot be.
  await expect(problem(page)).toHaveText('Black is in check, so it cannot be White’s move.');
  await page.getByRole('radio', { name: 'Move', exact: true }).click();
  await dragMove(page, 'h7h8');
  await page.getByRole('button', { name: 'Use this position' }).click();

  await clickMove(page, 'a1a8');
  await expect(card(page)).toContainText('1.Ra8#');
  await page.getByRole('button', { name: 'Why is it checkmate?' }).click();
  await expect(page.locator('.why-mate')).toContainText('squares next to the king are covered.');
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('button', { name: 'Play on' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Stockfish/ }).click();
  await clickMove(page, 'a1a8');
  await expect(page.getByRole('heading', { name: 'You won' })).toBeVisible();
});

test('puts what was pasted on the board', async ({ page }) => {
  await page.goto('/practice');
  // A position is shown wherever it is pasted.
  await paste(page, '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
  await expect(page).toHaveURL(/\/board$/);
  await expect.poll(() => pieceOn(page, 'd1')).toBe('white rook');
  // Moves go on the free board when it is open.
  await paste(page, '1. e4 e5 2. Nf3 Nc6 3. Bb5');
  await expect.poll(() => pieceOn(page, 'b5')).toBe('white bishop');
  await expect(page.locator('.review-head')).toContainText('Ruy Lopez');
  await page.goBack();
  // One that cannot be played is opened for repair.
  await paste(page, '8/8/8/8/8/8/5PPP/3R2K1 w - - 0 1');
  await expect(page.getByRole('heading', { name: 'Set up a position' })).toBeVisible();
  await expect(problem(page)).toHaveText('Black has no king.');
  // And one that is pasted while the pieces are being set up takes their place.
  await paste(page, '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  await expect.poll(() => pieceOn(page, 'a1')).toBe('white rook');
  await expect.poll(() => pieceOn(page, 'g8')).toBe('black king');
  // Anything else is not passed over in silence there.
  await paste(page, 'Milk, eggs and bread');
  await expect(page.getByText('There are no chess moves in that text, and no position.')).toBeVisible();
});
