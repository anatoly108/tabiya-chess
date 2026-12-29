import type { Page } from '@playwright/test';
import { expect, test } from './app.ts';
import { clickMove, dragMove, expectMoves, expectReadable, moves, openPosition, squareAt } from './board.ts';

test('sets up a game against a chosen opening and learns the line', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: 'White' }).check();
  await page.locator('button.choice').click();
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

test('warns before a piece is given away even when that hardly matters', async ({ page }) => {
  await openPosition(page, '6k1/pp3pp1/7p/8/8/2N2N2/PPPQ1PPP/3R1RK1 w - - 0 20', { alarm: true });
  await dragMove(page, 'd2h6');
  await expect(page.getByText('Wait. Look at Qxh6 again.')).toBeVisible();
  await page.getByRole('button', { name: 'What did I miss?' }).click();
  await expect(page.locator('.card.bad')).toContainText('comes out ahead: the queen for a pawn.');
  await page.getByRole('button', { name: 'Take it back' }).click();
  await expectMoves(page, []);
});

test('keeps its buttons in sight at the end of a game, whatever is opened', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 700 });
  await openPosition(page, '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  await dragMove(page, 'a1a8');
  await page.getByRole('button', { name: 'Look', exact: true }).click();
  await page.getByRole('button', { name: 'Why is it checkmate?' }).click();
  await expect(page.locator('.why-mate')).toContainText('Check from the rook on a8.');
  await expect(page.locator('.tools')).toBeInViewport({ ratio: 1 });
  // What does not fit scrolls above them.
  await page.getByRole('button', { name: 'Review game' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Review game' })).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.tools')).toBeInViewport({ ratio: 1 });
});

test('closes the look at the board when the game is over', async ({ page }) => {
  await openPosition(page, '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  await page.getByRole('button', { name: 'Look', exact: true }).click();
  await expect(page.locator('.card.look')).toBeVisible();
  await dragMove(page, 'a1a8');
  await expect(page.getByRole('button', { name: 'Review game' })).toBeVisible();
  await expect(page.locator('.card.look')).toHaveCount(0);
  // It can be opened again.
  await page.getByRole('button', { name: 'Look', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Why is it checkmate?' })).toBeVisible();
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
  await expect(page.locator('.graph')).toBeVisible({ timeout: 60_000 });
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

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('forgets a queued move when the user takes back or changes games', async ({ page }) => {
  const queued = page.locator('cg-board square.current-premove:visible');
  const count = async () => (await moves(page)).length;
  const moveAndQueue = async () => {
    // The strongest bot takes its time outside the opening book, which leaves room for a queued move.
    await openPosition(page, 'rnbqkbnr/1ppppppp/8/8/8/8/1PPPPPPP/RNBQKBNR w KQkq - 0 1', { elo: 3200 });
    // Finds the squares first, so that nothing comes between the clicks.
    const squares: { x: number; y: number }[] = [];
    for (const square of ['e2', 'e4', 'd2', 'd4']) squares.push(await squareAt(page, square));
    for (const { x, y } of squares) await page.mouse.click(x, y);
    await expect(queued).toHaveCount(2, { timeout: 500 });
  };
  // On a busy computer the bot may still be quicker than these clicks. Then it begins once more.
  await expect(async () => {
    await moveAndQueue();
    await page.getByRole('button', { name: 'Take back' }).click();
    await expect(queued).toHaveCount(0);
    await page.waitForTimeout(1200);
    expect(await count()).toBe(0);
  }).toPass();
  await expect(async () => {
    await moveAndQueue();
    await page.getByRole('button', { name: 'Parallel', exact: true }).click();
    await expect.poll(count, { timeout: 3000 }).toBe(2);
    await page.waitForTimeout(800);
    expect(await count()).toBe(2);
  }).toPass();
});

test('keeps a warning through a reload and a look at another game', async ({ page }) => {
  // At full strength the bot does not give a check that would forbid the queen moves below.
  await openPosition(page, 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', { alarm: true, elo: 3200 });
  await clickMove(page, 'a2a3');
  await expect.poll(async () => (await moves(page)).length).toBe(2);
  await page.getByRole('button', { name: 'Parallel', exact: true }).click();
  await page.getByRole('tab', { name: 'Original' }).click();
  // Giving the queen away rings the alarm: on h5 if a knight on f6 guards it, otherwise on h6.
  const card = page.getByRole('heading', { name: /^Wait\. Look at/ });
  await clickMove(page, 'd1h5');
  await expect.poll(async () => (await card.isVisible()) || (await moves(page)).length === 4).toBe(true);
  if (!(await card.isVisible())) await clickMove(page, 'h5h6');
  await expect(card).toBeVisible();
  const count = (await moves(page)).length;
  await page.reload();
  await expect(card).toBeVisible();
  await page.getByRole('tab', { name: 'Parallel 1' }).click();
  await expect(card).toHaveCount(0);
  await page.getByRole('tab', { name: 'Original' }).click();
  await expect(card).toBeVisible();
  await page.waitForTimeout(900);
  expect(await moves(page)).toHaveLength(count);
});

test('saves a game lost on time, and gives the time back with a take back', async ({ page }) => {
  await openPosition(page, START, { clock: { initial: 2, increment: 0 } });
  await clickMove(page, 'e2e4');
  await expect.poll(async () => (await moves(page)).length).toBe(2);
  await expect(page.getByText('on time')).toBeVisible();
  const saved = await page.request.get('/api/games').then((r) => r.json() as Promise<{ source: string; plies: number }[]>);
  expect(saved.some((g) => g.source === 'played' && g.plies === 2)).toBe(true);
  await page.getByRole('button', { name: 'Take back' }).click();
  await expect(page.getByText('on time')).toHaveCount(0);
  expect(await moves(page)).toHaveLength(2);
  await expect(page.locator('.clock.running')).not.toHaveText('0:00.0');
});

test('puts a game with its parallel games away, and goes on with it later', async ({ page }) => {
  await openPosition(page, START, { clock: { initial: 300, increment: 0 } });
  await clickMove(page, 'e2e4');
  await expect.poll(async () => (await moves(page)).length).toBe(2);
  const original = await moves(page);
  await page.getByRole('button', { name: 'Parallel', exact: true }).click();
  await clickMove(page, 'b1c3');
  await expect.poll(async () => (await moves(page)).length).toBe(4);
  const parallel = await moves(page);

  // A new game needs no question, because nothing is lost.
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.getByRole('heading', { name: 'New game' })).toBeVisible();
  await expect(page.locator('.continue')).toContainText('1 parallel game');
  await page.getByRole('button', { name: 'Start game' }).click();
  await clickMove(page, 'e2e4');
  await expect.poll(async () => (await moves(page)).length).toBe(2);
  const second = await moves(page);

  // From one game straight to the other.
  await page.getByRole('button', { name: 'Your games' }).click();
  await expect(page.locator('.saved-game').first()).toContainText('On the board now');
  await page.locator('.saved-game', { hasText: '1 parallel game' }).first().click();
  await expectMoves(page, parallel);
  await page.getByRole('tab', { name: 'Original' }).click();
  await expectMoves(page, original);
  await expect(page.locator('.clock').first()).toHaveText(/4:5\d/);
  await clickMove(page, 'g1f3');
  await expect.poll(async () => (await moves(page)).length).toBe(4);
  const later = await moves(page);

  // The browser forgets everything, and the games are still there.
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('tabiya-game')!).games)).toBeTruthy();
  const stored = () => page.request.get('/api/sessions').then((r) => r.json() as Promise<{ id: string; about: { plies: number; parallels: number } }[]>);
  await expect.poll(async () => (await stored()).find((g) => g.about.parallels === 1)?.about.plies).toBe(4);
  await page.goto('/settings');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/games');
  await page.locator('.saved-game', { hasText: '1 parallel game' }).first().click();
  await expect(page).toHaveURL(/\/$/);
  await expectMoves(page, later);

  await page.getByRole('button', { name: 'Your games' }).click();
  const other = page.locator('.saved-games li').filter({ hasNotText: 'parallel game' }).first();
  const all = await stored();
  const gone = all.find((g) => g.about.parallels === 0)!;
  expect(gone.about.plies).toBe(second.length);
  await other.getByRole('button', { name: /^Delete/ }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect.poll(async () => (await stored()).map((g) => g.id)).toEqual(all.filter((g) => g !== gone).map((g) => g.id));
  await page.getByRole('button', { name: 'Back to this game' }).click();
  await expectMoves(page, later);
});

test('goes on in every window where the last one has left a game', async ({ page, context }) => {
  const plies = () => page.request.get('/api/sessions').then(async (r) => ((await r.json()) as { about: { plies: number } }[])[0]?.about.plies);
  /** What a browser does when another window comes to the front, or this one again. */
  const seen = (one: Page, state: 'visible' | 'hidden') =>
    one.evaluate((now) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => now });
      document.dispatchEvent(new Event('visibilitychange'));
      dispatchEvent(new Event(now === 'visible' ? 'focus' : 'blur'));
    }, state);
  const goOn = async (one: Page, uci: string, then: number) => {
    await clickMove(one, uci);
    await expect.poll(async () => (await moves(one)).length).toBe(then);
    await expect.poll(plies).toBe(then);
  };
  await openPosition(page, START, { clock: { initial: 300, increment: 0 } });
  await goOn(page, 'e2e4', 2);
  const second = await context.newPage();
  await second.goto('/');
  await expect.poll(async () => (await moves(second)).length).toBe(2);
  await second.waitForTimeout(1200);
  await seen(second, 'hidden');
  await goOn(page, 'g1f3', 4);

  // The one that was behind is closed last, and does not bring back how the game was then.
  const newest = await moves(page);
  const third = await context.newPage();
  await third.goto('/learn');
  await page.goto('about:blank');
  await second.goto('about:blank');
  await second.goto('/');
  await expectMoves(second, newest);

  // It catches up when somebody looks at it, with the clocks as well.
  await goOn(second, 'h2h3', 6);
  await second.waitForTimeout(3000);
  await seen(second, 'hidden');
  const left = async (one: Page) => (await one.locator('.clock').last().innerText()).split(':').reduce((minutes, seconds) => minutes * 60 + Number(seconds), 0);
  const then = await left(second);
  await second.waitForTimeout(600);
  await third.getByRole('link', { name: 'Play', exact: true }).click();
  await seen(third, 'visible');
  await expectMoves(third, await moves(second));
  expect(Math.abs((await left(third)) - then)).toBeLessThan(2);
});

test('keeps a finished game too, and never an empty one', async ({ page }) => {
  await openPosition(page, '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.getByRole('heading', { name: 'New game' })).toBeVisible();
  const mates = () => page.request.get('/api/sessions').then(async (r) => ((await r.json()) as { about: { end: { reason: string } | null } }[]).filter((g) => g.about.end?.reason === 'checkmate').length);
  const before = await mates();
  await openPosition(page, '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  await dragMove(page, 'a1a8');
  await expect(page.getByRole('heading', { name: 'You won' })).toBeVisible();
  await expect.poll(mates).toBe(before + 1);
  // Only games that are still going on are offered at once. The finished ones are behind the button.
  await page.locator('.game-bar').getByRole('button', { name: 'New game' }).click();
  await expect(page.getByRole('heading', { name: 'New game' })).toBeVisible();
  await expect(page.locator('.continue', { hasText: 'You won' })).toHaveCount(0);
  await page.getByRole('button', { name: /^(All \d+ games|Your games)$/ }).click();
  await page.locator('.saved-game').first().click();
  await expect(page.getByRole('heading', { name: 'You won' })).toBeVisible();
});

test('says when an earlier position is on the board', async ({ page }) => {
  await openPosition(page, START);
  await clickMove(page, 'e2e4');
  await expect.poll(async () => (await moves(page)).length).toBe(2);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.past')).toContainText('1.e4');
  await page.getByRole('button', { name: 'Back to now' }).click();
  await expect(page.locator('.past')).toHaveCount(0);
});

test('closes the promotion choice with Escape and keeps the pawn', async ({ page }) => {
  await openPosition(page, '8/P6k/8/8/8/8/8/K7 w - - 0 1');
  await clickMove(page, 'a7a8');
  await expect(page.getByRole('dialog', { name: 'Choose a piece' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Choose a piece' })).toHaveCount(0);
  await expect(page.locator('piece.pawn.white:not(.ghost)')).toHaveCount(1);
  await expectMoves(page, []);
});

test('finds openings however their names are typed', async ({ page }) => {
  await page.goto('/');
  await page.locator('button.choice').click();
  for (const [typed, name] of [['queens gambit', 'Queen'], ['caro kann', 'Caro-Kann'], ['petroff', 'Petrov'], ['sicilian dragon', 'Dragon'], ['grunfeld', 'Grünfeld']] as const) {
    await page.getByLabel('Search openings').fill(typed);
    await expect(page.locator('.opening', { hasText: name }).first()).toBeVisible();
  }
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('keeps the board in view and everything inside the screen', async ({ page }) => {
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    await page.goto('/');
    expect(await fits()).toBe(true);
    await page.getByRole('button', { name: 'Start game' }).scrollIntoViewIfNeeded();
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.locator('.tools')).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);

    await openPosition(page, 'rnb1kbnr/pppp1ppp/8/4p3/4P2q/2N5/PPPP1PPP/R1BQKBNR w KQkq - 2 3');
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Parallel', exact: true }).click();
    expect(await fits()).toBe(true);
    const tab = await page.getByRole('tab', { selected: true }).boundingBox();
    expect(tab!.x).toBeGreaterThanOrEqual(0);
    expect(tab!.x + tab!.width).toBeLessThanOrEqual(390);

    // What a button is asked for comes to where it can be read.
    await page.getByRole('button', { name: 'Look', exact: true }).click();
    await expectReadable(page.locator('.card.look'));
    // One is right under the other: the board, the games, the buttons, and that.
    const places = await page.evaluate((parts) => {
      scrollTo({ top: 0, behavior: 'instant' });
      return parts.map((part) => document.querySelector(part)!.getBoundingClientRect());
    }, ['.table', '.game-tabs', '.tool-row', '.card.look']);
    for (const [i, { top }] of places.slice(1).entries()) {
      expect(top - places[i]!.bottom).toBeGreaterThanOrEqual(-1);
      expect(top - places[i]!.bottom).toBeLessThan(20);
    }
    // What it says about a piece can be read while looking at the board.
    const queen = await squareAt(page, 'h4');
    await page.touchscreen.tap(queen.x, queen.y);
    await expectReadable(page.locator('.card.look h3, .card.look h4').filter({ hasText: 'queen on h4' }).first());
    await expectReadable(page.locator('.board'));

    await page.getByRole('tab', { name: 'Original' }).click();
    // The page may still be on its way back up to the board.
    await expect(async () => {
      const [from, to] = [await squareAt(page, 'g1'), await squareAt(page, 'f3')];
      await page.touchscreen.tap(from.x, from.y);
      await page.touchscreen.tap(to.x, to.y);
      await expect.poll(async () => (await moves(page))[0], { timeout: 1500 }).toBe('Nf3');
    }).toPass();

    // Near the end almost everything has been taken, and still nothing is pushed out.
    await openPosition(page, '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', { clock: { initial: 600, increment: 5 } });
    expect(await fits()).toBe(true);
  });

  test('has the whole question before a bad move in sight, also on a small one', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await openPosition(page, 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', { alarm: true, clock: { initial: 600, increment: 5 } });
    for (const square of ['f1', 'a6']) {
      const { x, y } = await squareAt(page, square);
      await page.touchscreen.tap(x, y);
    }
    const card = page.locator('.card.bad');
    await expect(card).toContainText('Wait. Look at Ba6 again.');
    for (const button of await card.getByRole('button').all()) await expectReadable(button);
    await expectReadable(page.locator('.board'));
  });
});

test('fetches an engine anew when the browser refuses the one it has kept, and the clock waits while there is none', async ({ page }) => {
  let none = false;
  // What happens with a file from before the page was cut off from other websites.
  await page.route(/\/engine\/stockfish-19-lite-single\.js/, (route) => (none || route.request().url().endsWith('?cut-off') ? route.abort() : route.continue()));
  await openPosition(page, '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', { clock: { initial: 300, increment: 0 } });
  await clickMove(page, 'e2e4');
  await expect.poll(async () => (await moves(page)).length).toBe(2);
  await expect(page.getByText('The chess engine stopped.')).toBeHidden();

  none = true;
  await page.reload();
  await clickMove(page, 'e4e5');
  await expect(page.getByText('The chess engine stopped.')).toBeVisible();
  const clocks = () => page.locator('.clock').allInnerTexts();
  await page.waitForTimeout(200);
  const before = await clocks();
  await page.waitForTimeout(1600);
  expect(await clocks()).toEqual(before);

  none = false;
  await page.getByRole('button', { name: 'Start it again' }).click();
  await expect.poll(async () => (await moves(page)).length).toBe(4);
});
