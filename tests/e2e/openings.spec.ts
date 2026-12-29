// Openings by heart: a line is shown with its reasons, asked from memory, and comes back later.
import { reviewedGame } from '../reviewed.ts';
import { expect, test, type Page } from './app.ts';
import { chessComGame, clickMove, moves, pieceOn } from './board.ts';

/** The user's moves in the Slav, as Black. */
const SLAV = ['d7d5', 'c7c6', 'g8f6', 'd5c4', 'c8f5', 'e7e6'];
const card = (page: Page) => page.locator('.card.lesson');
const known = (app: string, openings: unknown) => fetch(`${app}/api/memory/openings`, { method: 'PUT', headers: { origin: app }, body: JSON.stringify(openings) });
const DAY = 86_400_000;

/** A wrong move stays on the board for a moment before it goes back. */
async function takenBack(page: Page, square: string) {
  await page.waitForTimeout(700);
  await expect.poll(() => pieceOn(page, square)).toMatch(/^black/);
}

/** Each move as soon as it is asked for. The other side answers by itself, and takes about half a second for it. */
async function answer(page: Page, line: string[], timeout = 10_000) {
  const made = page.locator('.so-far > span');
  for (const uci of line) {
    await expect(card(page).locator('.your-move')).toBeVisible({ timeout });
    const before = await made.count();
    await clickMove(page, uci);
    await expect.poll(() => made.count()).toBeGreaterThan(before);
  }
}

test('learns a line, slips once, and has it by heart in the end', async ({ page, app }) => {
  await known(app, {});
  await page.goto('/practice/openings');
  await expect(page.getByRole('heading', { name: 'Worth learning next' })).toBeVisible();
  await page.getByRole('link', { name: 'All openings' }).click();
  await page.getByRole('radio', { name: 'You play Black' }).check({ force: true });
  await page.getByRole('button', { name: 'Slav Defense' }).first().click();
  await page.getByRole('link', { name: 'Learn it by heart' }).click();

  // First with an arrow and a reason for every move.
  await expect(card(page)).toContainText('Your idea');
  await expect(card(page).locator('.your-move')).toContainText('d5');
  await clickMove(page, 'g7g5');
  await expect(card(page).locator('.verdict')).toContainText('g5 belongs to another opening: Borg Defense: Borg Gambit. White can answer Bxg5.');
  await takenBack(page, 'g7');
  await answer(page, SLAV);
  await expect(page.getByRole('heading', { name: 'That is the whole line.' })).toBeVisible();
  await page.keyboard.press('Enter');

  // Then from memory. A move that was not remembered brings the line up once more.
  await expect(card(page)).toContainText('You play Black. What is your first move?');
  await answer(page, SLAV.slice(0, 1));
  await expect(card(page).locator('.your-move')).toHaveText('Your move. What comes next?');
  await clickMove(page, 'd8d6');
  await expect(card(page).locator('.verdict')).toContainText('Qd6 is not the move of this line.');
  await takenBack(page, 'd8');
  await page.getByRole('button', { name: 'Hint' }).click();
  await expect(card(page).locator('.your-move')).toHaveText('Look at the piece on c7.');
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(card(page).locator('.your-move')).toContainText('c6');
  await answer(page, SLAV.slice(1));
  await expect(page.getByRole('heading', { name: 'Done. Once more a little later.' })).toBeVisible();
  // Every move of the line can be pointed at.
  await page.locator('.so-far').getByRole('button', { name: 'dxc4' }).hover();
  await expect.poll(() => pieceOn(page, 'e2')).toBe('white pawn');
  await page.mouse.move(5, 5);
  // Whoever wants to know what happens after another move can try it, and comes back to the line.
  await page.getByRole('button', { name: 'Try other moves' }).click();
  await page.keyboard.press('ArrowLeft');
  await clickMove(page, 'f3e5');
  await expect(page.locator('.told .card')).toContainText('7.Ne5');
  await expect(page.locator('.other-lines')).toContainText('7.Bxc4');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Once more' }).click();
  await answer(page, SLAV);
  await expect(card(page)).toContainText('It comes back tomorrow.');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Not quite by heart yet' })).toBeVisible();
  await expect(page.locator('.learned')).toContainText('With a slip. Comes back tomorrow');
  await page.getByRole('link', { name: 'All lines' }).click();
  await expect(page.locator('.line-tile', { hasText: 'Slav Defense' }).first()).toContainText('Comes back tomorrow');
});

test('answers just as fast while games are being analysed', async ({ page, app }) => {
  await known(app, {});
  await page.goto('/games');
  await page.getByLabel('PGN', { exact: true }).fill(Array.from({ length: 12 }, (_, i) => chessComGame(`learner_${i}`, `rival_${i}`)).join('\n\n'));
  await page.getByRole('button', { name: 'Add and analyse' }).click();
  await expect(page.locator('.game-row')).toHaveCount(12);
  await page.goto('/practice/openings/play-slav');
  await answer(page, SLAV, 3_000);
  await expect(page.getByRole('heading', { name: 'That is the whole line.' })).toBeVisible();
  // Otherwise it would prove nothing.
  const games = (await page.request.get('/api/games').then((r) => r.json())) as { reviewed: boolean }[];
  expect(games.some(({ reviewed }) => !reviewed)).toBe(true);
});

test('shows the moves of a plan, and plays the mistake that it warns of', async ({ page, app }) => {
  await known(app, {});
  await page.goto('/practice/openings/play-petrov');
  // The board is still at the start, and a move that comes later can be seen already.
  await card(page).locator('.lesson-about').getByRole('button', { name: 'd5', exact: true }).hover();
  await expect.poll(() => pieceOn(page, 'd5')).toBe('black pawn');
  await expect.poll(() => pieceOn(page, 'e4')).toBe('black knight');
  // The first move of the line waits until the user looks at the board again.
  await page.waitForTimeout(1000);
  await expect(card(page).locator('.your-move')).toBeHidden();
  await page.mouse.move(5, 5);
  await expect.poll(() => pieceOn(page, 'd5')).toBeNull();
  await expect.poll(() => pieceOn(page, 'e4')).toBe('white pawn');
  await answer(page, ['e7e5', 'g8f6']);
  // Whoever makes that very mistake reads the warning at once, and not only at the end.
  await expect(card(page).locator('.your-move')).toBeVisible();
  await clickMove(page, 'f6e4');
  await expect(card(page).locator('.verdict')).toContainText('Nxe4 leads to another variation of this opening: Petrov\'s Defense: Damiano Variation. Never take on e4 at once.');
  await takenBack(page, 'f6');
  await answer(page, ['d7d6', 'f6e4', 'd6d5', 'b8c6']);
  await expect(card(page)).toContainText('Never take on e4 at once.');
  await card(page).getByRole('button', { name: 'Play it' }).hover();
  // Knight takes, queen attacks it, it moves away, and the queen is lost for it. Only the end of the line stays on the board.
  await expect.poll(() => pieceOn(page, 'e2'), { timeout: 5000 }).toBe('white queen');
  await expect.poll(() => pieceOn(page, 'd8'), { timeout: 10_000 }).toBe('black king');
  await expect(page.locator('.board .cg-custom-svgs')).toContainText('−5');
  await page.mouse.move(5, 5);
  await expect.poll(() => pieceOn(page, 'd8')).toBe('black queen');
});

test('brings a line back when it is due, and shows where it was left in a game', async ({ page, app }) => {
  const { id: _, addedAt: __, ...game } = reviewedGame('d4 d5 c4 c6 Nf3 e6 Nc3 Nf6', 'black', {}, { opponent: 'fourth', opening: 'Slav Defense' });
  const headers = { origin: app };
  const { id } = (await fetch(`${app}/api/games`, { method: 'POST', headers, body: JSON.stringify({ ...game, identity: 'slav-left' }) }).then((r) => r.json())) as { id: string };
  await fetch(`${app}/api/games/${id}/review`, {
    method: 'PUT', headers,
    body: JSON.stringify({ review: game.review, strength: 9000, accuracy: game.accuracy, counts: { missedMates: 0, blunders: 0, misses: 0 }, mistakes: [] }),
  });
  const yesterday = Date.now() - 1.5 * DAY;
  await known(app, { 'play-slav': { runs: 2, clean: 1, last: yesterday }, 'play-scandinavian': { runs: 5, clean: 3, last: yesterday } });

  await page.goto('/practice');
  await page.getByRole('link', { name: 'Go through it' }).click();
  await expect(page.locator('.session-dots i')).toHaveCount(1);
  await expect(card(page)).toContainText('You play Black. What is your first move?');
  // Another good opening is not a mistake.
  await clickMove(page, 'g8f6');
  await expect(card(page).locator('.verdict')).toContainText("Nf6 is fine too: it begins another opening, King's Indian Defense");
  await takenBack(page, 'g8');
  await answer(page, SLAV);
  await expect(page.getByRole('heading', { name: 'By heart, without a slip.' })).toBeVisible();
  await expect(card(page)).toContainText('It comes back in 3 days.');

  const left = page.getByRole('button', { name: '3...e6 instead of Nf6' });
  await expect(left).toContainText('Against fourth');
  await expect(left).toContainText('It was no mistake, only another way to play.');
  await left.click();
  await expect(page).toHaveURL(new RegExp(`/review/${id}`));
  await expect(page.locator('.review-head, .panel')).toContainText(['fourth']);
});

test('a line that was skipped is still due, and one at its end can be played on', async ({ page, app }) => {
  const yesterday = Date.now() - 1.5 * DAY;
  await known(app, { 'play-slav': { runs: 2, clean: 1, last: yesterday } });
  await page.goto('/practice/openings/now');
  await answer(page, SLAV.slice(0, 1));
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('heading', { name: 'Slav Defense', exact: true })).toBeVisible();
  await expect(page.locator('.learned')).toContainText('Skipped');
  await page.getByRole('link', { name: 'All lines' }).click();
  await page.getByRole('link', { name: 'Go through it' }).click();
  await answer(page, SLAV);
  await expect(card(page)).toContainText('How to go on');
  await page.getByRole('button', { name: 'Play on from here' }).click();
  await expect(page.getByRole('dialog')).toContainText('You have Black.');
  await page.getByRole('dialog').getByRole('button', { name: /^Stockfish/ }).click();
  await expect(page.locator('.tools')).toBeVisible();
  await expect.poll(async () => (await moves(page)).slice(0, 12)).toEqual(['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'dxc4', 'a4', 'Bf5', 'e3', 'e6']);
});
