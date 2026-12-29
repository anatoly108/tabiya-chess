import { fenAfter, legalMoves, positionFromFen } from '../../src/chess/core.ts';
import { ENDINGS, adviceFor, finishAfter } from '../../src/learn/endgames.ts';
import { expect, test, type Page } from './app.ts';
import { clickMove, dragMove, moves, pieceOn } from './board.ts';
import { lichess } from './lichess.ts';

const card = (page: Page) => page.locator('.card').first();
/** The move of the other side is shown first, and then it is the user's turn. */
const myTurn = (page: Page) => expect(page.getByRole('button', { name: 'Hint' })).toBeEnabled();

test('goes through a famous game, by itself and by hand', async ({ page }) => {
  await lichess(page);
  await page.goto('/learn');
  const tile = page.locator('.tile', { hasText: 'Légal’s mate' });
  // Pointing at a board plays its famous move.
  await tile.hover();
  await expect(tile).toContainText('5.Nxe5');
  await tile.click();
  await expect(page).toHaveURL(/\/learn\/games\/legal$/);
  await expect(card(page)).toContainText('best player in the Paris cafés');

  await card(page).getByRole('button', { name: 'Watch' }).click();
  await expect.poll(() => pieceOn(page, 'e4')).toBe('white pawn');
  // Every move stays for as long as it takes to read what is said about it.
  await expect.poll(() => pieceOn(page, 'f3'), { timeout: 20_000 }).toBe('white knight');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Watch' })).toBeVisible();

  // The famous move is marked, and the moves in its note show themselves on the board.
  expect(await moves(page)).toContain('Nxe5');
  await page.locator('.moves').getByRole('button', { name: /^Nxe5/ }).click();
  await expect(card(page)).toContainText('The famous move');
  await card(page).getByText('Qxg4', { exact: true }).hover();
  await expect.poll(() => pieceOn(page, 'g4')).toBe('white queen');
  await page.mouse.move(5, 5);
  await expect.poll(() => pieceOn(page, 'g4')).toBe('black bishop');

  // Any other move can be tried, and the game stays as it was.
  await dragMove(page, 'g4h5');
  await expect(card(page)).toContainText('Bh5');
  await page.keyboard.press('Escape');
  await expect(card(page)).toContainText('The famous move');

  await page.keyboard.press('End');
  await expect(card(page)).toContainText('Checkmate with two knights and a bishop');
  await page.getByRole('button', { name: 'Why is it checkmate?' }).click();
  await expect(page.locator('.why-mate')).toBeVisible();
  await page.getByRole('link', { name: 'Next game' }).click();
  await expect(page).toHaveURL(/\/learn\/games\/reti$/);
});

test('keeps the move on the board in sight in a long game', async ({ page }) => {
  await page.goto('/learn/games');
  await page.locator('.tile', { hasText: 'Topalov' }).first().click();
  await expect(card(page)).toBeVisible();
  const now = page.locator('.moves [aria-current]');
  await page.keyboard.press('End');
  await expect(now).toBeInViewport({ ratio: 0.99 });
  for (const key of ['ArrowLeft', 'ArrowRight']) {
    for (let i = 0; i < 24; i++) await page.keyboard.press(key);
    await expect(now).toBeInViewport({ ratio: 0.99 });
  }
});

test('finds the moves of a famous game', async ({ page }) => {
  await page.goto('/learn/games/legal');
  await page.getByRole('button', { name: 'Find Légal’s moves' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(card(page)).toContainText('You are Légal now. Find the move.');
  await myTurn(page);
  await clickMove(page, 'b1c3');
  await expect(page.getByRole('heading', { name: /Yes, that is what Légal played|That works too/ })).toBeVisible();
  await page.getByRole('button', { name: 'Next move' }).click();

  // The first thought is a quiet move. The game has something better.
  await expect(card(page)).toContainText('What did Légal play?');
  await myTurn(page);
  await clickMove(page, 'a2a3');
  await expect(card(page)).toContainText('a3 is not it.');
  await expect.poll(() => pieceOn(page, 'a2')).toBe('white pawn');
  await clickMove(page, 'f3e5');
  await expect(card(page)).toContainText('leaves the queen to the bishop');
  await page.getByRole('button', { name: 'Next move' }).click();
  await myTurn(page);
  await clickMove(page, 'c4f7');
  await expect(card(page)).toContainText('so the king has only one square: e7');
  await page.keyboard.press('Enter');
  await myTurn(page);
  await clickMove(page, 'c3d5');
  await expect(card(page)).toContainText('Checkmate with two knights and a bishop');
  await page.getByRole('button', { name: 'Finish' }).click();

  await expect(page.getByRole('heading', { name: '3 of 4' })).toBeVisible();
  const again = page.locator('.moments button');
  await expect(again).toHaveCount(1);
  await again.hover();
  await expect.poll(() => pieceOn(page, 'e5')).toBe('white knight');
  await again.click();
  await expect(card(page)).toContainText('The famous move');
  await page.goto('/learn/games');
  await expect(page.locator('.tile', { hasText: 'Légal’s mate' })).toContainText('3 of 4 moves found');
});

test('finds one beautiful move after the other, and tries what else there was', async ({ page, app }) => {
  await fetch(`${app}/api/memory/lessons`, { method: 'PUT', headers: { origin: app }, body: '{}' });
  await page.goto('/learn');
  await page.getByRole('link', { name: 'The most beautiful moves' }).click();
  // A board does not give its move away before it was found.
  const tile = page.locator('.tile', { hasText: 'Légal’s mate' });
  await tile.hover();
  await expect(tile).toContainText('The queen is the bait.');
  await expect(tile.locator('.played')).toHaveCount(0);
  await page.getByRole('link', { name: 'Start' }).click();
  await myTurn(page);
  await clickMove(page, 'f3e5');
  await expect(card(page)).toContainText('Yes, that is what Légal played.');

  // Once it is over, any piece can be moved. How the game went on stays in the list.
  await page.getByRole('button', { name: 'Try other moves' }).click();
  await page.keyboard.press('ArrowRight');
  await clickMove(page, 'd6e5');
  await expect(card(page)).toContainText('5...dxe5');
  await expect(card(page)).toContainText('It leaves the bishop on g4 to be taken.');
  await expect(page.locator('.other-lines')).toContainText(/5\.\.\.Bxd1\s*6\.Bxf7\+\s*Ke7\s*7\.Nd5#/);
  await page.keyboard.press('Escape');
  await expect(card(page)).toContainText('Yes, that is what Légal played.');
  await dragMove(page, 'g4d1');
  await expect(card(page)).toContainText('5...Bxd1');
  await page.getByRole('button', { name: 'Back to the exercise' }).first().click();
  await expect.poll(() => pieceOn(page, 'd1')).toBe('white queen');

  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/learn\/moves\/reti$/);
  await expect(page.getByLabel('1 of 30 found')).toBeVisible();
  await myTurn(page);
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(card(page)).toContainText('Réti played Qd8+.');
  await page.getByRole('link', { name: 'All of them' }).click();
  await expect(page.locator('.tile', { hasText: 'Eleven moves in Vienna' })).toContainText('Seen');
  await tile.hover();
  await expect(tile).toContainText('5.Nxe5');
});

test('learns a checkmate by sight and finds it in real games', async ({ page }) => {
  await page.goto('/learn/mates');
  await page.locator('.tile', { hasText: 'Opera mate' }).click();
  await clickMove(page, 'd1d8');
  await expect(card(page)).toHaveClass(/good/);
  // Why it is mate is told right away.
  await expect(page.locator('.why-mate')).toBeVisible();
  await page.getByRole('link', { name: 'Find it in real games' }).click();
  await expect(page).toHaveURL(/\/practice\/operaMate$/);
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(card(page)).toContainText('#');
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/learn\/mates\/operaMate$/);
  await page.goto('/learn/mates');
  await expect(page.locator('.tile', { hasText: 'Opera mate' }).locator('.tile-done')).toBeVisible();
});

/** The position on the board, read from its pieces. */
const position = (page: Page, turn: 'w' | 'b') =>
  page.locator('.board cg-board').evaluate((board, side) => {
    const letters: Record<string, string> = { king: 'k', queen: 'q', rook: 'r', bishop: 'b', knight: 'n', pawn: 'p' };
    const at: Record<string, string> = {};
    for (const piece of board.querySelectorAll('piece:not(.ghost):not(.fading)')) {
      const [color, role] = piece.className.split(' ');
      const letter = letters[role!]!;
      at[(piece as unknown as { cgKey: string }).cgKey] = color === 'white' ? letter.toUpperCase() : letter;
    }
    const rows = [...'87654321'].map((rank) => [...'abcdefgh'].map((file) => at[file + rank] ?? '1').join('').replace(/1+/g, (gap) => String(gap.length)));
    return `${rows.join('/')} ${side} - - 0 1`;
  }, turn);

test('wins an endgame by hand, then has one shown', async ({ page }) => {
  const ladder = ENDINGS[0]!;
  await page.goto('/learn/endgames');
  await page.locator('.tile', { hasText: ladder.name }).click();
  await expect(card(page)).toContainText('The black king’s box has');
  await expect.poll(() => page.locator('.board square.look-theirs1:visible').count()).toBeGreaterThan(3);
  const before: string[] = [];
  const mated = () => card(page).getByText('Checkmate in').isVisible();
  const king = (fen: string) => fen.replace(/\d/g, (gap) => '.'.repeat(Number(gap))).indexOf('k');
  for (let i = 0; i < 14 && !(await mated()); i++) {
    const fen = await position(page, 'w');
    await clickMove(page, adviceFor(ladder, fen, before)!.uci);
    before.push(fen);
    // The king is all Black has, so it has moved as soon as there is an answer.
    await expect.poll(async () => (await mated()) || king(await position(page, 'w')) !== king(fen)).toBe(true);
  }
  await expect(page.getByRole('heading', { name: 'Well done.' })).toBeVisible();
  await expect(card(page)).toContainText('1 of 5 in a row.');

  // With help it does not count.
  await page.clock.install();
  await page.getByRole('button', { name: 'Next position' }).click();
  await page.getByRole('button', { name: 'Hint' }).click();
  await expect(card(page).locator('.verdict')).toBeVisible();
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(async () => {
    await page.clock.runFor(1500);
    await expect(page.getByRole('heading', { name: 'That is how it goes.' })).toBeVisible({ timeout: 20 });
  }).toPass({ intervals: [20], timeout: 20_000 });
  await page.getByRole('link', { name: 'All endgames' }).click();
  await expect(page.locator('.tile', { hasText: ladder.name }).getByRole('img', { name: '1 of 5 in a row' })).toBeVisible();
});

test('takes back a slip in an endgame', async ({ page }) => {
  let fen = '';
  let slip: string | undefined;
  // Every visit deals another position, and not in all of them the queen can be lost at once.
  await expect(async () => {
    await page.goto('/learn/endgames/queen');
    await expect(card(page)).toContainText('Give checkmate with king and queen.');
    fen = await position(page, 'w');
    // Right next to the king, with nobody to protect her, the queen is lost.
    slip = legalMoves(positionFromFen(fen)).find(({ uci }) => finishAfter(ENDINGS[1]!, fenAfter(fen, [uci]), 1)?.text.startsWith('The king takes the queen'))?.uci;
    expect(slip).toBeDefined();
  }).toPass();
  await clickMove(page, slip!);
  await expect(page.getByRole('heading', { name: 'Not this time.' })).toBeVisible();
  await page.getByRole('button', { name: 'Take it back' }).click();
  await expect(page.getByRole('heading', { name: 'Give checkmate with king and queen.' })).toBeVisible();
  await expect.poll(() => position(page, 'w')).toBe(fen);
});

test('opens a video on YouTube, and says where to practise it', async ({ page, context }) => {
  await context.route('https://www.youtube.com/**', (route) => route.fulfill({ contentType: 'text/html', body: 'A video' }));
  await page.goto('/learn');
  await page.getByRole('link', { name: 'All 16' }).click();
  await expect(page.getByRole('heading', { name: 'Worth watching' })).toBeVisible();
  const tile = page.locator('.video', { hasText: 'Undefended Pieces' });
  const [video] = await Promise.all([context.waitForEvent('page'), tile.getByRole('link', { name: /Undefended Pieces/ }).click()]);
  expect(video.url()).toBe('https://www.youtube.com/watch?v=Ao9iOeK_jvU');
  await video.close();
  await expect(tile).toContainText('Opened today');
  await tile.getByRole('link', { name: 'What can I take?' }).click();
  await expect(page).toHaveURL(/\/practice\/see\/free$/);
});
