import { MORE_MOVES } from '../round.ts';
import { expect, test, type Page } from './app.ts';
import { clickMove, moves, pieceOn } from './board.ts';
import { lichess } from './lichess.ts';

const card = (page: Page) => page.locator('.card').first();
const ROUND = '/learn/tournaments/village1?round=round003';

test('finds a tournament, a player and a game', async ({ page }) => {
  await lichess(page);
  await page.goto('/learn');
  // The front page of Learn has games from the strongest event, and says what comes next.
  await expect(page.getByText('From Village Open 2026, round 3.')).toBeVisible();
  await expect(page.locator('.tile', { hasText: 'Berg vs Holm' })).toBeVisible();
  await page.getByRole('link', { name: 'All tournaments' }).click();

  // A chosen event plays its move when it is pointed at.
  const candidates = page.locator('.tile', { hasText: 'Women’s Candidates 2026' });
  await candidates.hover();
  await expect(candidates).toContainText('34...Qh3');
  await expect(page.locator('.event', { hasText: 'Village Open 2026' })).toContainText('Live, Round 3');
  await expect(page.locator('.event', { hasText: 'Winter Cup' })).toContainText('Starts tomorrow at');

  await page.getByRole('searchbox', { name: 'Find a player or a tournament' }).fill('nobody');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Nothing found for “nobody”.')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Find a player or a tournament' }).fill('Berg');
  await page.keyboard.press('Enter');
  await page.locator('.event', { hasText: 'Village Open 2026' }).click();

  await expect(page.getByRole('heading', { name: 'Village Open 2026' })).toBeVisible();
  const boards = page.locator('.tile');
  await expect(boards).toHaveCount(4);
  await expect(boards.filter({ hasText: 'Kaya vs Wood' })).toContainText('Live, move 2. Wood to move');
  await expect(boards.filter({ hasText: 'Berg vs Holm' })).toContainText('1 move to find');
  await boards.filter({ hasText: 'Berg vs Holm' }).hover();
  await expect(boards.filter({ hasText: 'Berg vs Holm' })).toContainText('6.Bxf7+ Takes the pawn on f7 with check.');
  // A round that has not begun says when it does.
  await page.getByRole('navigation', { name: 'Rounds' }).getByText('4', { exact: true }).click();
  await expect(page.getByText(/Round 4 starts tomorrow at/)).toBeVisible();
});

test('goes through a game somebody gave up', async ({ page }) => {
  await lichess(page);
  await page.goto(ROUND);
  await page.locator('.tile', { hasText: 'Novak vs Silva' }).click();
  await expect(card(page)).toContainText('It was close until Novak played 2.g4.');
  await expect(page.locator('.player', { hasText: 'Rui Silva' })).toContainText('GM 2602');
  // There is nothing to find in it.
  await expect(page.getByRole('button', { name: /Find/ })).toHaveCount(0);
  // The move in the story leads to the place where it was played.
  await card(page).getByText('2.g4').click();
  await expect(card(page)).toContainText('A big mistake. e4 was better.');
  await expect(card(page)).toContainText('Novak gave up here. There is a forced checkmate in 1.');
  await expect(page.locator('.player', { hasText: 'Jan Novak' })).toContainText('14:01');

  await page.getByRole('button', { name: 'Why give up here?' }).click();
  await expect(page.getByRole('button', { name: 'Continue with ChatGPT' })).toBeVisible();
  await page.getByRole('button', { name: 'Win it yourself' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Stockfish/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await clickMove(page, 'd8h4');
  await expect(page.getByRole('button', { name: 'Why is it checkmate?' })).toBeVisible();
});

test('follows a game that is still being played', async ({ page }) => {
  await page.clock.install();
  const served = await lichess(page);
  await page.goto(`${ROUND}&game=gameLive`);
  // It opens where the game stands.
  await expect.poll(() => pieceOn(page, 'c4')).toBe('white pawn');
  await expect(card(page)).toContainText('This is where the game stands now.');
  served.moves = MORE_MOVES;
  await page.clock.fastForward(21_000);
  await expect.poll(() => pieceOn(page, 'c3')).toBe('white knight');
  expect(await moves(page)).toEqual(['d4', 'd5', 'c4', 'e6', 'Nc3']);

  // Somebody who is looking at an earlier move stays there.
  await page.keyboard.press('Home');
  served.moves = `${MORE_MOVES} 3... Nf6 { [%eval 0.2] }`;
  await page.clock.fastForward(21_000);
  await expect.poll(async () => (await moves(page)).length).toBe(6);
  expect(await pieceOn(page, 'c3')).toBeNull();
});

test('finds the winning moves of a round, and plays them again later', async ({ page }) => {
  const served = await lichess(page);
  await page.goto(ROUND);
  await page.getByRole('link', { name: 'Find the winning move' }).click();
  await expect(card(page)).toContainText('Holm just played');
  await expect(card(page)).toContainText('What did Berg answer?');
  await expect(page.getByRole('button', { name: 'Hint' })).toBeEnabled();
  await clickMove(page, 'c4f7');
  await expect(card(page)).toHaveClass(/good/);
  await expect(page.getByRole('link', { name: 'See it in the game' })).toBeVisible();
  await page.getByRole('button', { name: /^(Next|Finish)/ }).click();
  await expect(page.getByRole('heading', { name: '1 of 1 solved' })).toBeVisible();
  await expect(page.locator('.finished')).toContainText('At the first try. They are kept in Practice');

  await page.goto('/practice/done');
  await page.locator('.done-tile', { hasText: 'Berg vs Holm' }).click();
  await expect(page.getByRole('button', { name: 'Hint' })).toBeEnabled();
  await clickMove(page, 'c4f7');
  await expect(card(page)).toHaveClass(/good/);

  // Without a connection it says so, and tries again when asked to.
  served.down = true;
  await page.goto('/learn/tournaments');
  await expect(page.getByRole('alert')).toContainText('Lichess could not be reached.');
  served.down = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.event', { hasText: 'Village Open 2026' })).toBeVisible();
});

test('a new page starts at the top, and going back leads to where one was', async ({ page }) => {
  await lichess(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/learn/games');
  const tile = page.locator('.tile', { hasText: 'Morphy' }).first();
  const down = () => page.evaluate(() => Math.round(scrollY));
  // Goes there without clicking yet.
  await tile.click({ trial: true });
  const before = await down();
  expect(before).toBeGreaterThan(300);
  await tile.click();
  await expect(page.locator('.board')).toBeVisible();
  expect(await down()).toBe(0);
  await page.getByRole('link', { name: 'Back' }).click();
  await expect.poll(down).toBe(before);
  // The browser's own buttons do the same.
  await page.goBack();
  await expect(page.locator('.board')).toBeVisible();
  expect(await down()).toBe(0);
  await page.goForward();
  await expect.poll(down).toBe(before);
});
