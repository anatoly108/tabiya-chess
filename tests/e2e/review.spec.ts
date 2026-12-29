import type { CoachRequest } from '../../shared/types.ts';
import type { Review } from '../../src/review/analyse.ts';
import { MISTAKES, reviewedGame } from '../reviewed.ts';
import { expect, test, type Page } from './app.ts';
import { chessComGame, clickMove, dragMove, expectReadable, fenOnBoard, pieceOn, watchBoard } from './board.ts';
import { connect } from './chatgpt.ts';
import { addReviewed } from './library.ts';

/** With `more`, there are games already, and the box for others is behind a button. */
const add = async (page: Page, pgn: string, more = false) => {
  await page.goto('/games');
  if (more) await page.getByRole('button', { name: 'Add a game' }).click();
  await page.getByLabel('PGN', { exact: true }).fill(pgn);
  await page.getByRole('button', { name: 'Add and analyse' }).click();
};

test('finds a missed checkmate in a pasted game, and brings it back in practice', async ({ page }) => {
  await page.goto('/games');
  await page.evaluate((pgn) => navigator.clipboard.writeText(pgn), chessComGame('learner_one', 'rival_one'));
  await page.getByRole('button', { name: 'Paste from clipboard' }).click();
  await expect(page).toHaveURL(/\/review\/.+/);
  await page.getByRole('button', { name: 'learner_one' }).click();
  await expect(page.locator('.graph')).toBeVisible({ timeout: 60_000 });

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
  await expect(page.getByText('Find something better.')).toBeVisible();
  const walked = page.getByText('You played dxe5, the pawn from d4 taking the pawn on e5. Find something better.');
  if (!(await walked.isVisible())) {
    // The knight on g5 is lost for two pawns or for one, so it comes up in some analyses only.
    await expect(page.getByText('You played Ng5, the knight from f3 to g5.')).toBeVisible();
    await page.getByRole('button', { name: 'Show me' }).click();
    await page.getByRole('button', { name: 'Next moment' }).click();
  }
  await expect(walked).toBeVisible();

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

/** The bishop had taken the queen, and White took the bishop instead of giving checkmate in two. */
const LEGAL = () => reviewedGame('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Kxd1 dxe5', 'white', { 10: { mate: 2, line: 'Bxf7+ Ke7 Nd5#' }, 11: { cp: -700, line: 'dxe5 Bxf7+' } });

test('plays a missed checkmate to the end, also one that is too long for practice', async ({ page, app }) => {
  const settings = { type: 'settings', values: { mateLimit: 1 }, at: Date.now() };
  await fetch(`${app}/api/memory`, { method: 'PATCH', headers: { origin: app, 'content-type': 'application/json' }, body: JSON.stringify(settings) });
  const [id] = await addReviewed(app, [LEGAL()]);
  await page.goto(`/review/${id}`);
  await page.locator('.moments button', { hasText: 'Kxd1' }).click();
  const card = page.locator('.exercise');
  await expect(card).toContainText('But there was checkmate in 2. Find it, and play it to the end.');
  await expect(async () => {
    await clickMove(page, 'c4f7');
    await expect(card).toContainText('Right. Checkmate in 1 more move. Black answered Ke7. What now?', { timeout: 1500 });
  }).toPass({ timeout: 10_000 });
  await expect.poll(() => pieceOn(page, 'e7')).toBe('black king');
  await clickMove(page, 'c3d5');
  await expect(card.getByRole('heading', { name: 'Yes, that is it.' })).toBeVisible();
  await expect(card).toContainText('Bxf7+ Ke7 Nd5#');
});

test('goes from move to move of a line without jumping back in between', async ({ page, app }) => {
  const [id] = await addReviewed(app, [LEGAL()]);
  await page.goto(`/review/${id}?ply=11`);
  const line = page.locator('.sequence', { hasText: 'Ke7' });
  const name = (san: string) => line.getByRole('button', { name: san, exact: true });
  await expect(name('Nd5#')).toBeVisible();
  const before = await fenOnBoard(page);
  const shown = await watchBoard(page);
  await name('Bxf7+').hover();
  await expect.poll(() => pieceOn(page, 'f7')).toBe('white bishop');
  // Between the two there is nothing to point at, and the mouse takes its time.
  const [first, second] = [(await name('Bxf7+').boundingBox())!, (await name('Ke7').boundingBox())!];
  expect(second.y).toBe(first.y);
  await page.mouse.move((first.x + first.width + second.x) / 2, first.y + first.height / 2);
  await page.waitForTimeout(600);
  await expect(line.locator('.on')).toHaveText('Bxf7+');
  await name('Ke7').hover();
  await expect.poll(() => pieceOn(page, 'e7')).toBe('black king');
  await name('Nd5#').hover();
  await expect.poll(() => pieceOn(page, 'd5')).toBe('white knight');
  expect(await shown()).toEqual(['d1 e1', 'c4 f7', 'e7 e8', 'c3 d5']);
  // It has left them all.
  await page.getByRole('heading', { level: 1 }).hover();
  await expect.poll(() => fenOnBoard(page)).toBe(before);
  // Played by itself, each move lights up when it comes.
  await line.getByRole('button', { name: 'Play it' }).hover();
  for (const san of ['Bxf7+', 'Ke7', 'Nd5#']) await expect(line.locator('.on')).toHaveText(san);
});

test('ends a review with pictures of its moments, and opens one again', async ({ page }) => {
  await add(page, chessComGame('learner_end', 'rival_end'));
  await page.getByRole('button', { name: 'learner_end' }).click();
  await expect(page.locator('.graph')).toBeVisible({ timeout: 60_000 });
  await page.locator('.moments button').first().click();
  const last = page.getByRole('button', { name: 'Finish' });
  let seen = 0;
  for (; seen < 12; seen++) {
    await page.getByRole('button', { name: 'Show me' }).click();
    if (await last.isVisible()) break;
    await page.getByRole('button', { name: 'Next moment' }).click();
  }
  await last.click();
  const closing = page.locator('.closing');
  await expect(closing).toContainText('The game in pictures');
  await expect(closing).toContainText('Next time, before you move:');
  const pictures = closing.locator('.small-boards button');
  await expect(pictures).not.toHaveCount(0);
  // Pointed at, a picture plays the better move on the large board as well.
  await closing.getByRole('button', { name: 'Qxf7# instead of Nf3' }).hover();
  await expect.poll(() => pieceOn(page, 'f7')).toBe('white queen');
  await closing.getByRole('button', { name: 'Qxf7# instead of Nf3' }).click();
  await expect(page.getByText('there was checkmate in 1')).toBeVisible();
  await expect(closing).toHaveCount(0);
});

/** White misses the same checkmate twice and leaves a bishop in between. */
const PICTURES = () =>
  reviewedGame('e4 e5 Qh5 Nc6 Bc4 Nf6 d3 b5 a3 bxc4 a4 Nxh5', 'white', {
    6: { mate: 1, line: 'Qxf7#' }, 7: { cp: 200, line: 'Nxh5' }, 8: { mate: 1, line: 'Qxf7#' }, 9: { cp: -350, line: 'Nxh5' }, 10: { cp: 100, line: 'Qe2 Bc5' }, 11: { cp: -900, line: 'Nxh5' },
  });

test('leads back to the pictures from each of them', async ({ page, app }) => {
  const [id] = await addReviewed(app, [PICTURES()]);
  await page.goto(`/review/${id}`);
  await page.getByRole('button', { name: 'See them as pictures' }).click();
  const closing = page.locator('.closing');
  const pictures = closing.locator('.small-boards button');
  // The same checkmate was there twice in a row, so there is one picture of it.
  await expect(pictures).toHaveCount(2);
  const mate = closing.getByRole('button', { name: /^Qxf7# instead of/ });
  const asked = page.getByText('there was checkmate in 1');

  await mate.click();
  await expect(asked).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pictures).toHaveCount(2);
  await mate.click();
  await expect(asked).toBeVisible();
  await page.goBack();
  await expect(pictures).toHaveCount(2);
  await mate.click();
  await page.waitForTimeout(800); // the opponent's move plays first
  await clickMove(page, 'h5f7');
  await page.getByRole('button', { name: 'Back to the pictures' }).click();
  await expect(pictures).toHaveCount(2);
  // They are still there after a reload, and the moves of the game are one step away.
  await expect(page).toHaveURL(/[?&]pictures$/);
  await page.reload();
  await expect(pictures).toHaveCount(2);
  await closing.getByRole('button', { name: 'Back to the moves' }).click();
  await expect(closing).toHaveCount(0);
  await expect(page).not.toHaveURL(/pictures/);
});

test('names the opening in full, and says how to play against it', async ({ page, app }) => {
  const wade = reviewedGame('e4 d6 Nf3 Bg4 Bc4 c6 O-O d5', 'white', { 4: { cp: 110, line: 'd4 e6 h3 Bxf3' }, 5: { cp: 40, line: 'e6 h3' } });
  const philidor = reviewedGame('e4 e5 Nf3 d6 d4 exd4', 'white');
  const [id, other] = await addReviewed(app, [wade, philidor]);
  const asked: CoachRequest[] = [];
  await connect(page, 'Take the centre with d4.\nRemember: a pinned knight can wait.', asked);
  await page.goto(`/review/${id}`);
  await page.getByRole('button', { name: 'Zukertort Opening: Wade Defense' }).click();
  // The board goes to where it got its name.
  await expect.poll(() => pieceOn(page, 'g4')).toBe('black bishop');
  const card = page.locator('.opening-card');
  await expect(card).toContainText('How to play against it');
  await expect(card).toContainText('The best move is d4.');
  await expect(card).toContainText('You played Bc4.');
  await card.getByRole('button', { name: 'd4', exact: true }).hover();
  await expect.poll(() => pieceOn(page, 'd4')).toBe('white pawn');
  await card.getByRole('button', { name: 'Ask the coach' }).click();
  await expect(page.locator('.asked')).toHaveText('How do I play against the Zukertort Opening: Wade Defense?');
  await expect(page.locator('.remember')).toContainText('A pinned knight can wait.');
  expect(asked[0]!.messages[0]!.text).toContain('Best move: d4');
  // "Why?" at the same position is another question.
  await page.keyboard.press('ArrowRight');
  await page.getByRole('button', { name: 'Why?' }).click();
  await expect(page.locator('.asked')).toContainText('Why is d4 the best move');

  // Where there is a lesson, it says what both sides want, and leads to its line.
  await page.goto(`/review/${other}`);
  await page.getByRole('button', { name: 'Philidor Defense' }).click();
  await expect(card).toContainText('Their idea');
  await expect(card).toContainText('Your idea');
  await card.getByRole('link', { name: 'Learn it by heart' }).click();
  await expect(page).toHaveURL(/\/practice\/openings\/philidor$/);
});

test('counts what a line wins and loses for the side at the bottom', async ({ page, app }) => {
  // Black allowed the knight to take on f7, where it wins a pawn and a rook.
  const [id] = await addReviewed(app, [MISTAKES.trick()]);
  await page.goto(`/review/${id}?ply=8`);
  await expect(page.locator('.board .cg-wrap')).toHaveClass(/orientation-black/);
  const line = page.locator('.card').getByRole('button', { name: 'Play it' }).first();
  const count = page.locator('.board .cg-custom-svgs');
  await line.hover();
  await expect(count).toContainText('−1');
  await expect(count).toContainText('−6');
  await page.locator('h1, h2, h3').first().hover();
  // Seen from the other side it is good news.
  await page.keyboard.press('f');
  await expect(page.locator('.board .cg-wrap')).toHaveClass(/orientation-white/);
  await line.hover();
  await expect(count).toContainText('+6');
});

test('has room for everything in the window of a small laptop', async ({ page, app }) => {
  await page.setViewportSize({ width: 1366, height: 625 });
  const [id] = await addReviewed(app, [PICTURES()]);
  await page.goto(`/review/${id}?ply=7`);
  const card = page.locator('.panel > .card');
  const buttons = page.locator('.panel-foot button');
  const allInSight = async () => {
    for (const button of await buttons.all()) await expect(button).toBeInViewport({ ratio: 1 });
  };
  await expect(buttons).toHaveCount(6);
  await allInSight();
  await expectReadable(card);
  await card.getByRole('button', { name: 'Try it yourself' }).click();
  await card.getByRole('button', { name: 'Show me' }).click();
  await expect(card).toContainText('The answer is');
  await expectReadable(card);
  await expect(page.locator('.moments button').first()).toBeInViewport({ ratio: 1 });
  await allInSight();

  // The card of a moment from further down in the list is not left out of sight.
  await page.locator('.moments button').last().click();
  await expectReadable(card);
  await page.locator('.panel > .segmented').getByText('Moves', { exact: true }).click();
  await expect(page.locator('.moves [aria-current]')).toBeInViewport({ ratio: 1 });
  await allInSight();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('taps from move to move of a line, and on the board to go back', async ({ page, app }) => {
    const [id] = await addReviewed(app, [LEGAL()]);
    await page.goto(`/review/${id}?ply=11`);
    const line = page.locator('.sequence', { hasText: 'Ke7' });
    await expect(line).toBeVisible();
    const shown = await watchBoard(page);
    for (const san of ['Bxf7+', 'Ke7', 'Nd5#']) {
      await line.getByRole('button', { name: san, exact: true }).tap();
      await expect(line.locator('.on')).toHaveText(san);
    }
    await page.locator('.board').tap();
    await expect(line.locator('.on')).toHaveCount(0);
    await expect.poll(shown).toEqual(['d1 e1', 'c4 f7', 'e7 e8', 'c3 d5', 'd1 e1']);
  });

  test('shows the better move of a picture with one tap, and opens it with the next', async ({ page, app }) => {
    const [id] = await addReviewed(app, [PICTURES()]);
    await page.goto(`/review/${id}?ply=7&pictures`);
    const closing = page.locator('.closing');
    await expect(closing).toContainText('Tap one to see the better move, and once more to try it yourself.');
    const mate = closing.getByRole('button', { name: /^Qxf7# instead of/ });
    await expect(mate).toBeInViewport({ ratio: 1 });
    await expect(mate.locator('.mini-board')).not.toHaveClass(/played/);
    await mate.tap();
    // The picture plays it itself, so nothing has to move under the finger.
    await expect(mate.locator('.mini-board')).toHaveClass(/played/);
    await expect.poll(() => pieceOn(page, 'f7')).toBe('white queen');
    await expect(closing).toBeVisible();
    await mate.tap();
    await expect(page.getByText('there was checkmate in 1')).toBeVisible();
    await expect(closing).toHaveCount(0);
  });
});

type Stored = { review: { moves: { label: string; missedMate: number | null }[] }; strength: number };

test('gives stored games their verdicts again when the rules have changed', async ({ page, app }) => {
  await add(page, chessComGame('learner_rules', 'rival_rules'));
  await page.getByRole('button', { name: 'learner_rules' }).click();
  await expect(page.locator('.graph')).toBeVisible({ timeout: 60_000 });
  const headers = { origin: app };
  const [{ id }] = (await page.request.get('/api/games').then((r) => r.json())) as [{ id: string }];
  const stored = () => page.request.get(`/api/games/${id}`).then((r) => r.json()) as Promise<Stored>;
  const { review, strength } = await stored();
  expect(review.moves[6]!.label).toBe('missed-mate');
  // As an older version might have left them.
  const old = { ...review, moves: review.moves.map((move) => ({ ...move, label: 'good', missedMate: null })) };
  await page.request.put(`/api/games/${id}/review`, { headers, data: { review: old, strength, accuracy: { white: 99, black: 99 }, counts: { missedMates: 0, blunders: 0, misses: 0 }, mistakes: [] } });
  await page.request.put('/api/memory/rules', { headers, data: 1 });
  await page.goto('/games');
  await expect(page.locator('.game-row').first()).toContainText('#1');
  expect((await stored()).review.moves[6]!.label).toBe('missed-mate');
});

test('goes on with a longer look at a game after a reload, in one tab at a time', async ({ page, app, context }) => {
  const settings = (depth: string) => fetch(`${app}/api/memory/settings`, { method: 'PUT', headers: { origin: app }, body: JSON.stringify({ depth }) });
  const game = reviewedGame('e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7 h3 h6 Nbd2 Re8 Nf1 Be6 Bc2 d5', 'white');
  await addReviewed(app, [{ ...game, review: { ...(game.review as Review), strength: 150 } }]);
  /** How far the ring at the bottom left has come. */
  const share = async (tab: Page) => parseFloat((await tab.locator('.analysis-chip circle').last().getAttribute('stroke-dasharray')) ?? '0');
  await settings('normal');
  try {
    await page.goto('/games');
    await expect.poll(() => share(page), { timeout: 60_000 }).toBeGreaterThan(0.12);
    // Kept every two seconds.
    await page.waitForTimeout(2500);
    await page.reload();
    let first = 0;
    await expect.poll(async () => (first = await share(page)), { intervals: [30] }).toBeGreaterThan(0);
    expect(first).toBeGreaterThan(0.1);
    // A second tab leaves the work to the first, and takes it over when that one is closed.
    const second = await context.newPage();
    await second.goto('/games');
    await expect(second.locator('.analysis-chip')).toContainText('Second look, 1 left');
    await second.waitForTimeout(3000);
    expect(await share(second)).toBe(0);
    await page.close();
    await expect.poll(() => share(second)).toBeGreaterThan(0.1);
  } finally {
    await settings('quick');
  }
});

test('has one tab for all games, and for the review of each of them', async ({ page, app }) => {
  const [id] = await addReviewed(app, [PICTURES()]);
  const tab = (name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
  // Reviews had a tab of their own once, and somebody may have kept its address.
  await page.goto('/review');
  await expect(page).toHaveURL(/\/games$/);
  await expect(tab('Games')).toHaveAttribute('aria-current', 'page');
  await expect(tab('Review')).toHaveCount(0);
  await page.locator('.game-row').getByRole('link').first().click();
  await expect(page).toHaveURL(`${app}/review/${id}`);
  await expect(tab('Games')).toHaveAttribute('aria-current', 'page');
  await tab('Games').click();
  await expect(page.locator('.game-row')).toHaveCount(1);
});

test('imports many games at once and recognises ones it already has', async ({ page }) => {
  // Somebody who has said who they are may still look at the games of others.
  await add(page, chessComGame('learner_known', 'rival_known'));
  await page.getByRole('button', { name: 'learner_known' }).click();
  await expect(page.locator('.side-note')).toBeVisible({ timeout: 60_000 });
  const two = `${chessComGame('learner_two', 'rival_a')}\n\n${chessComGame('rival_b', 'learner_two')}`;
  await add(page, two, true);
  await expect(page.getByText('2 games added')).toBeVisible();
  await expect(page.getByLabel('PGN', { exact: true })).toHaveCount(0);
  const outcome = (rival: string) => page.locator('.game-row', { hasText: rival }).locator('.outcome');
  await expect(outcome('rival_a')).toHaveText('Black won');
  // One answer is enough for both games.
  await page.locator('.game-row', { hasText: 'rival_a' }).getByRole('link').first().click();
  await page.getByRole('button', { name: 'learner_two' }).click();
  await expect(page.getByText('Found you in 1 more game')).toBeVisible();
  await page.goto('/games');
  await expect(outcome('rival_a')).toHaveText('Lost');
  await expect(outcome('rival_b')).toHaveText('Won');

  await page.getByRole('button', { name: 'Add a game' }).click();
  await expect(page.getByLabel('PGN', { exact: true })).toBeFocused();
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
  await expect(page.locator('.graph')).toBeVisible({ timeout: 60_000 });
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
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await page.getByRole('button', { name: 'Another hint' }).click();
  const arrows = page.locator('.cg-shapes line');
  await expect(arrows).toHaveCount(1);
  await page.getByRole('button', { name: 'Show me' }).click();
  // The arrow of the hint does not stay behind while the answer is played.
  await expect(arrows).toHaveCount(0);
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
  await expect(page.locator('.graph')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.side-note')).toContainText('You had White, as wrong_way.');
  await page.getByRole('button', { name: 'I had Black' }).click();
  await expect(page.locator('.side-note')).toContainText('You had Black, as rival_c.');
  await expect(page.getByRole('button', { name: 'I am always rival_c, never wrong_way' })).toBeVisible();
  await expect(page.locator('.moments button').first()).toContainText('Missed checkmate in 1');

  await page.getByText('Moves', { exact: true }).click();
  await page.locator('.moves button', { hasText: 'g4' }).click();
  await clickMove(page, 'd8h4');
  await expect(page.locator('.variation')).toContainText('Black won. The game would end here.');
  await expect(page.getByRole('button', { name: 'Play it out' })).toBeDisabled();
});
