import { expect, test, type Page } from './app.ts';
import { chessComGame, clickMove, openPosition, squareAt } from './board.ts';

const look = (page: Page) => page.locator('.look-text');
const lens = (page: Page, name: string) => page.locator('.lenses label', { hasText: name }).click();
const point = async (page: Page, square: string) => {
  const { x, y } = await squareAt(page, square);
  await page.mouse.move(x, y);
};
/** How many squares are marked in a way. The board keeps marks it no longer needs, hidden. */
const marks = (page: Page, mark: string) => page.locator(`.board square.look-${mark}:visible`).count();

test('shows the board in different ways while going through a game', async ({ page }) => {
  await page.goto('/games');
  await page.getByLabel('PGN', { exact: true }).fill(chessComGame('learner_look', 'rival_look'));
  await page.getByRole('button', { name: 'Add and analyse' }).click();
  await expect(page).toHaveURL(/\/review\/.+/);
  await page.getByRole('button', { name: 'learner_look' }).click();
  await page.getByText('Look', { exact: true }).click();
  // The arrow keys go on stepping through the game: 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6.
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');

  await lens(page, 'Checks first');
  await page.getByRole('group', { name: 'Your options' }).getByRole('button', { name: 'checks' }).click();
  await expect(page.locator('.look-moves')).toContainText(/Qxf7#\s*is checkmate/);
  await expect.poll(() => page.locator('.cg-shapes line').count()).toBeGreaterThanOrEqual(2);

  await lens(page, 'Loose');
  await expect(look(page)).toContainText('can lose the queen on h5');
  // Pointing at a piece says more about it, and the overview comes back afterwards.
  await point(page, 'f6');
  await expect(look(page)).toContainText('knight on f6');
  await expect(look(page)).toContainText('Protected by the pawn on g7 and the queen on d8');
  await point(page, 'd4');
  await expect(look(page)).toContainText('D4, an empty square');
  await page.mouse.move(5, 5);
  await expect(look(page)).toContainText('can lose the queen on h5');

  await lens(page, 'Control');
  await expect.poll(() => marks(page, 'mine1')).toBeGreaterThan(3);
  await lens(page, 'Last move');
  await expect(look(page)).toContainText('Now attacks');
  await lens(page, 'Threat');
  await expect(look(page)).toContainText('If they could move now: Nxh5. Wins the queen on h5.', { timeout: 20_000 });

  // A piece named in the text lights up on the board.
  await lens(page, 'Loose');
  await look(page).getByRole('button', { name: 'the queen on h5' }).hover();
  await expect.poll(() => marks(page, 'spot')).toBe(1);

  // Nothing of it stays when another tab is opened, and the choice is remembered.
  await page.getByText('Moves', { exact: true }).click();
  await expect(page.locator('.board square.look:visible')).toHaveCount(0);
  await page.reload();
  await page.getByText('Look', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Loose' })).toBeChecked();
});

test('marks a piece that is looked at with a ring around it', async ({ page }) => {
  // The queen on b6 looks at the pawn on b2, which nothing protects, and at the one on d4.
  await openPosition(page, 'rnb1kbnr/pp2pppp/1q1p4/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 1 4');
  await page.getByRole('button', { name: 'Look', exact: true }).click();
  await point(page, 'b6');
  await expect.poll(() => marks(page, 'risk')).toBeGreaterThan(0);
  // A spot of colour in the middle of the square would be hidden by the piece.
  const under = page.locator('.board square.look-risk.oc:visible');
  await expect(under).toHaveCount(1);
  expect(await under.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('radial-gradient');
});

test('explains a checkmate on the board', async ({ page }) => {
  await openPosition(page, 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4');
  await page.getByRole('button', { name: 'Look', exact: true }).click();
  await point(page, 'h5');
  await expect(look(page)).toContainText('Can give checkmate on f7.');
  await page.getByRole('button', { name: 'Look', exact: true }).click();
  await clickMove(page, 'h5f7');
  await page.getByRole('button', { name: 'Why is it checkmate?' }).click();
  await expect(page.locator('.why-mate')).toContainText('The king cannot take it: the bishop on c4 protects it.');
  await expect.poll(() => marks(page, 'covered')).toBeGreaterThan(0);
});
