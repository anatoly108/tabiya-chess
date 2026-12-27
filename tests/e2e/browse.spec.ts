// All openings: what came up in the user's games, a search, and a board that plays the one being looked at.
import { reviewedGame } from '../reviewed.ts';
import { expect, test, type Page } from './app.ts';
import { clickMove, expectMoves, pieceOn } from './board.ts';
import { addReviewed } from './library.ts';

const title = (page: Page) => page.locator('.preview-title');
/** The first one by this name. Further down the same may come once more, as a lesson or in the book. */
const row = (page: Page, name: string) => page.locator('.opening', { hasText: name }).first();
const last = (page: Page, name: string) => page.locator('.opening', { hasText: name }).last();
const names = (page: Page) => page.locator('.openings section', { hasText: 'In your games' }).locator('.opening strong').allInnerTexts();
/** How many moves of the line have been made on the board. */
const made = (page: Page) => page.locator('.preview-line .done').count();
const replay = (page: Page) => page.getByRole('button', { name: 'Replay' });
const pause = (page: Page) => page.getByRole('button', { name: 'Pause' });

/** Seven games: the Italian three times with White, and four other openings. */
const addGames = (app: string) =>
  addReviewed(app, [
    reviewedGame('e4 c6 d4 d5', 'white', {}, { opening: 'Caro-Kann Defense', opponent: 'first', day: '2026-12-01' }),
    reviewedGame('e4 e5 Nf3 Nc6 Bc4 Nf6', 'white', {}, { opening: 'Italian Game: Two Knights Defense', opponent: 'second', day: '2026-12-02', result: '0-1' }),
    reviewedGame('e4 e5 Nf3 Nc6 Bc4 Bc5', 'white', {}, { opening: 'Italian Game: Giuoco Piano', opponent: 'third', day: '2026-12-03' }),
    reviewedGame('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O', 'white', {}, { opening: 'Italian Game: Giuoco Piano', opponent: 'fourth', day: '2026-12-04', result: '1/2-1/2' }),
    reviewedGame('e4 d6 Nf3 Bg4', 'white', {}, { opening: 'Zukertort Opening: Wade Defense', opponent: 'fifth', day: '2026-12-05' }),
    reviewedGame('d4 d5 c4 c6', 'black', {}, { opening: 'Slav Defense', opponent: 'sixth', day: '2026-12-06', result: '0-1' }),
    reviewedGame('b4 d5', 'black', {}, { opening: 'Polish Opening, with d5', opponent: 'seventh', day: '2026-12-07' }),
  ]);

test('lists every opening from the user’s games, and plays each of them once', async ({ page, app }) => {
  await addGames(app);
  await page.goto('/learn');
  await expect(page.locator('.tile', { hasText: 'Italian Game' })).toContainText('In 3 games of yours');
  await page.getByRole('link', { name: 'All openings' }).click();

  // The most frequent first, and what it was exactly under it.
  await expect.poll(() => names(page)).toEqual(['Italian Game', 'Giuoco Piano', 'Two Knights Defense', 'Zukertort Opening: Wade Defense', 'Caro-Kann Defense']);
  await expect(row(page, 'Italian Game')).toContainText('1 won, 1 drawn, 1 lost');
  await expect(row(page, 'Italian Game')).toContainText('3×');

  // The first one plays by itself, stops where it ends, and stays there.
  await expect(title(page)).toHaveText('Italian Game');
  await expect(pause(page)).toBeVisible();
  await expect(replay(page)).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => pieceOn(page, 'c4')).toBe('white bishop');
  await page.waitForTimeout(2000);
  expect(await made(page)).toBe(5);
  expect(await pieceOn(page, 'c4')).toBe('white bishop');
  await replay(page).click();
  await expect.poll(() => made(page)).toBeLessThan(2);
  await expect.poll(() => pieceOn(page, 'f1')).toBe('white bishop');
  await expect.poll(() => made(page), { timeout: 10_000 }).toBe(5);

  // Pointing at another one shows that. It stays when the mouse goes to the board, and a second look plays it again.
  await row(page, 'Wade Defense').hover();
  await expect(title(page)).toHaveText('Zukertort Opening: Wade Defense');
  await page.keyboard.press('End');
  await expect.poll(() => pieceOn(page, 'g4')).toBe('black bishop');
  await replay(page).hover();
  await page.waitForTimeout(300);
  await expect(title(page)).toHaveText('Zukertort Opening: Wade Defense');
  expect(await made(page)).toBe(4);
  await row(page, 'Wade Defense').hover();
  await expect(pause(page)).toBeVisible();
  expect(await made(page)).toBeLessThan(3);

  // Each move can be clicked on, and the keys go through them too.
  await page.locator('.preview-line button', { hasText: 'd6' }).click();
  await expect(replay(page)).toHaveCount(0);
  await expect.poll(() => pieceOn(page, 'd6')).toBe('black pawn');
  await page.waitForTimeout(1000);
  expect(await made(page)).toBe(2);
  await page.keyboard.press('ArrowRight');
  expect(await made(page)).toBe(3);
  await page.keyboard.press('ArrowDown');
  await expect(title(page)).toHaveText('Caro-Kann Defense');

  // The other side of the board. From far down as well, the list for it begins at its top.
  await last(page, 'Dutch Defense').scrollIntoViewIfNeeded();
  await expect(page.locator('.opening').first()).not.toBeInViewport();
  await page.getByRole('radio', { name: 'You play Black' }).check({ force: true });
  await expect.poll(() => names(page)).toEqual(['Polish Opening, with d5', 'Slav Defense']);
  await expect(page.locator('.opening').first()).toBeInViewport();
  await expect(page.locator('.board .cg-wrap.orientation-black')).toBeVisible();
});

test('says everything about an opening, and leads on from there', async ({ page, app }) => {
  const ids = await addGames(app);
  await page.goto('/learn/openings');
  await row(page, 'Italian Game').click();
  await expect(page).toHaveURL(/\/learn\/openings\/book:italian-game\?side=white$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Italian Game' })).toBeVisible();
  // A reason for every move, and the board goes where one is clicked.
  await page.getByRole('button', { name: /^2\.\.\.\s*Nc6/ }).click();
  await expect.poll(() => pieceOn(page, 'c6')).toBe('black knight');
  await page.mouse.move(5, 5);
  expect(await made(page)).toBe(4);
  await expect(page.locator('.reasons [aria-current]')).toContainText('Defends e5 and develops a knight.');
  await expect(page.locator('.openings section', { hasText: 'In your games' })).toContainText('As White: 1 won, 1 drawn, 1 lost.');
  await expect(page.locator('.game-row')).toHaveCount(3);

  // A variation goes on from here.
  const variation = page.locator('section', { has: page.getByRole('heading', { name: 'Variations' }) }).locator('.opening', { hasText: 'Two Knights Defense' });
  await variation.hover();
  await expect(title(page)).toHaveText('Italian Game: Two Knights Defense');
  expect(await made(page)).toBeGreaterThanOrEqual(5);
  await expect(page.locator('.reasons [aria-current]')).toHaveCount(0);
  await variation.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Two Knights Defense' })).toBeVisible();
  await expect(page.locator('.lesson-about').first()).toContainText('Your idea');
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Italian Game' })).toBeVisible();
  await page.getByRole('link', { name: /second/ }).click();
  await expect(page).toHaveURL(new RegExp(`/review/${ids[1]}`));
  // From a game there is a way to its opening as well.
  await page.locator('.opening-name').click();
  await page.getByRole('link', { name: 'More about it' }).click();
  await expect(page).toHaveURL(/\/learn\/openings\/two-knights$/);

  // And from here to a game with it, explained move by move.
  await page.getByRole('button', { name: 'Play it' }).click();
  await expect(page.locator('.your-move')).toContainText('e4');
  await clickMove(page, 'e2e4');
  await expectMoves(page, ['e4', 'e5']);
});

test('finds an opening by its name or its moves, and shows what it found', async ({ page, app }) => {
  await addGames(app);
  await page.goto('/learn/openings');
  const field = page.getByLabel('Search openings');
  await field.fill('carokan');
  await expect(title(page)).toHaveText('Caro-Kann Defense');
  await expect(page.getByRole('heading', { name: 'In your games' })).toHaveCount(0);
  await expect(row(page, 'Caro-Kann Defense')).toContainText('1×');
  await expect.poll(() => pieceOn(page, 'c6'), { timeout: 5000 }).toBe('black pawn');

  await field.fill('1. e4 d6 2. Nf3 Bg4');
  await expect(title(page)).toHaveText('Zukertort Opening: Wade Defense');
  await field.fill('sicilian');
  await expect(page.getByText(/^And \d+ more/)).toBeVisible();
  await field.fill('nothing like this');
  await expect(page.getByText('Nothing by that name.')).toBeVisible();

  // Enter opens the first one. On the way back the list is as it was.
  await field.fill('dragon');
  await field.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Sicilian: Dragon' })).toBeVisible();
  await page.getByRole('link', { name: 'Back', exact: true }).click();
  await expect(field).toHaveValue('dragon');
  await expect(page.locator('.opening[aria-current]')).toContainText('Sicilian: Dragon');
  // One further down is in sight again as well.
  await field.fill('');
  await last(page, 'Dutch Defense').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dutch Defense' })).toBeVisible();
  await page.goBack();
  await expect(page.locator('.opening[aria-current]')).toBeInViewport();
  await expect(page.locator('.opening[aria-current]')).toContainText('Dutch Defense');
});

test('plays the opening of a new game once as well', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: 'White' }).check();
  await page.locator('button.choice').click();
  await row(page, 'Damiano Defense').hover();
  await expect(pause(page)).toBeVisible();
  // Leaving the list does not take it away, so there is a way to the button.
  await replay(page).hover({ timeout: 20_000 });
  const moves = await page.locator('.preview-line button').count();
  expect(await made(page)).toBe(moves);
  await replay(page).click();
  await expect.poll(() => made(page)).toBeLessThan(3);
  await row(page, 'Damiano Defense').click();
  await page.getByRole('button', { name: 'Use this opening' }).click();
  await expect(page.locator('button.choice')).toContainText('Damiano Defense');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });

  test('taps through the openings with the board in sight, and searches above the keyboard', async ({ page, app }) => {
    await addGames(app);
    await page.goto('/learn/openings');
    await expect(title(page)).toHaveText('Italian Game');
    const board = page.locator('.board');
    const chosen = page.locator('.opening-row.on');

    // The first tap shows it, the next one plays it again.
    await row(page, 'Caro-Kann Defense').tap();
    await expect(title(page)).toHaveText('Caro-Kann Defense');
    await expect(chosen).toBeInViewport({ ratio: 1 });
    await expect(board).toBeInViewport({ ratio: 1 });
    await expect(chosen.getByRole('link', { name: 'Learn it by heart' })).toBeVisible();
    await expect.poll(() => made(page), { timeout: 5000 }).toBeGreaterThan(2);
    await row(page, 'Caro-Kann Defense').tap();
    await expect.poll(() => made(page)).toBeLessThan(2);

    // Far down in the list the board is still there.
    await last(page, 'Dutch Defense').scrollIntoViewIfNeeded();
    await last(page, 'Dutch Defense').tap();
    await expect(title(page)).toHaveText('Dutch Defense');
    await expect(board).toBeInViewport({ ratio: 1 });
    await expect(chosen).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // The keyboard takes half of the screen, so what was found takes the place of the board.
    await page.evaluate(() => scrollTo(0, 0));
    const field = page.getByLabel('Search openings');
    await field.tap();
    await expect(board).toBeHidden();
    await field.fill('wade');
    const found = row(page, 'Wade Defense');
    expect((await found.boundingBox())!.y).toBeLessThan(300);
    await found.tap();
    await expect(board).toBeInViewport({ ratio: 1 });
    await expect(title(page)).toHaveText('Zukertort Opening: Wade Defense');
    expect(await made(page)).toBeLessThan(2);
    await expect(chosen).toBeInViewport({ ratio: 1 });
    await field.tap();
    await page.getByRole('button', { name: 'Cancel' }).tap();
    await expect(board).toBeVisible();
    await expect(page.getByRole('heading', { name: 'In your games' })).toBeVisible();

    // Everything about it, with a board that stays while the reasons are read.
    await row(page, 'Wade Defense').tap();
    await page.getByRole('button', { name: 'More about it' }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'Wade Defense' })).toBeVisible();
    await page.getByRole('button', { name: /^2\.\.\.\s*Bg4/ }).tap();
    await expect.poll(() => pieceOn(page, 'g4')).toBe('black bishop');
    await page.locator('.game-row').scrollIntoViewIfNeeded();
    await expect(board).toBeInViewport({ ratio: 1 });
    // Whatever goes by, goes by under the board.
    expect(await page.evaluate(() => {
      const above: string[] = [];
      for (let y = 0; y <= 480; y += 40) {
        scrollTo(0, y);
        const { left, top, width, height } = document.querySelector('.board')!.getBoundingClientRect();
        for (const across of [0.1, 0.3, 0.5, 0.7, 0.9])
          for (const down of [0.05, 0.2, 0.5, 0.8]) {
            const there = document.elementFromPoint(left + width * across, top + height * down);
            if (!there?.closest('.board')) above.push(`${y}: ${there?.textContent}`);
          }
      }
      return above;
    })).toEqual([]);
    await page.getByRole('link', { name: 'Back', exact: true }).scrollIntoViewIfNeeded();
    await page.getByRole('link', { name: 'Back', exact: true }).tap();
    await expect(chosen).toContainText('Wade Defense');

    // With the phone on its side the board stands beside the list, and another page begins at its top there too.
    await page.setViewportSize({ width: 750, height: 342 });
    await last(page, 'Dutch Defense').scrollIntoViewIfNeeded();
    await last(page, 'Dutch Defense').tap();
    await expect(board).toBeInViewport({ ratio: 1 });
    await expect(chosen).toBeInViewport({ ratio: 1 });
    await chosen.getByRole('button', { name: 'More about it' }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'Dutch Defense' })).toBeInViewport();
    await expect(board).toBeInViewport({ ratio: 1 });
    await page.getByRole('link', { name: 'Back', exact: true }).tap();
    await expect(chosen).toContainText('Dutch Defense');
    await expect(chosen).toBeInViewport();
  });
});
