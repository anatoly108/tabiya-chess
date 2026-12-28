import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { clickMove, expectReadable, moves, pieceOn } from './board.ts';
import { servePages } from './pages.ts';

/** The demo as it is on the web. Whatever goes wrong on its pages fails the test, and so does asking for a server that is not there. */
const test = base.extend<{ quiet: void }, { site: string }>({
  site: [
    async ({}, use) => {
      const { url, stop } = await servePages('dist-demo', '/tabiya-chess/');
      await use(url);
      stop();
    },
    { scope: 'worker' },
  ],
  baseURL: async ({ site }, use) => use(site),
  quiet: [
    async ({ page, site }, use) => {
      const wrong: string[] = [];
      page.on('pageerror', (error) => wrong.push(error.message));
      page.on('request', (request) => {
        const url = request.url();
        if (/^https?:/.test(url) && !url.startsWith(site)) wrong.push(`asked for ${url}`);
      });
      // Which games are on somewhere is nothing for a test to depend on.
      await page.route('https://lichess.org/**', (route) => route.fulfill({ status: 404 }));
      await use();
      expect(wrong.filter((one) => !one.startsWith('asked for https://lichess.org/'))).toEqual([]);
    },
    { auto: true },
  ],
});

const welcome = (page: Page) => page.getByRole('dialog', { name: 'Learn chess from your own games' });
/** Somebody who has been here before. */
const known = (page: Page) => page.addInitScript(() => localStorage.setItem('tabiya-demo-seen', '1'));
const forget = async (page: Page) => {
  await page.getByRole('button', { name: 'Demo', exact: true }).click();
  await welcome(page).getByRole('button', { name: 'Forget what I did here' }).click();
};
const blunders = (page: Page) => page.locator('.deck', { hasText: 'Blunders' });
/** Plays the answer to an exercise. The move that led to it is shown first. */
const solve = (page: Page, uci: string) =>
  expect(async () => {
    await clickMove(page, uci);
    await expect(page.getByRole('heading', { name: 'Yes, that is it.' })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });

test('says what it is, and every way in leads to something', async ({ page }) => {
  await page.goto('./');
  await expect(page).toHaveTitle(/^Tabiya, /);
  await expect(welcome(page)).toBeVisible();
  // All ways in are equally good, so none of them is marked at first.
  expect(await welcome(page).locator('.choice:focus').count()).toBe(0);
  const enter = async (name: string) => {
    if (!(await welcome(page).isVisible())) await page.getByRole('button', { name: 'Demo', exact: true }).click();
    await welcome(page).getByRole('button', { name }).click();
    await expect(welcome(page)).toBeHidden();
  };

  await enter('See where a game was lost');
  await expect(page.getByRole('heading', { name: 'Sam (demo) vs Jonas W.' })).toBeVisible();
  // Point at a move in the text, and the board plays it.
  await page.locator('.explained').getByText('Nxc2', { exact: true }).hover();
  await expect.poll(() => pieceOn(page, 'c2')).toBe('black knight');

  await enter('Turn mistakes into exercises');
  await expect(page.getByRole('heading', { name: 'Today’s ten' })).toBeVisible();

  await enter('Watch an opening play itself');
  await expect(page.getByRole('heading', { name: 'Openings', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Philidor Defense/ }).first()).toBeVisible();

  await enter('Try an idea in a parallel game');
  await expect(page.getByRole('tab', { name: 'Parallel 1' })).toHaveAttribute('aria-selected', 'true');
  await expect.poll(async () => (await moves(page)).length).toBe(16);
  await page.getByRole('tab', { name: 'Original' }).click();
  await expect.poll(async () => (await moves(page)).length).toBe(14);

  await enter('Ask the coach why');
  await expect(page.locator('.answer')).toContainText('checks along the first rank', { timeout: 15_000 });
  await expect(page.getByText('Recorded in the app with GPT-')).toBeVisible();
  // While it is written, the words move away from under the mouse.
  await expect(page.locator('.remember')).toBeVisible();
  await page.locator('.answer').getByText('Rd1#', { exact: true }).hover();
  await expect.poll(() => pieceOn(page, 'd1')).toBe('black rook');
  await page.getByRole('button', { name: 'How could I have spotted this?' }).click();
  await expect(page.locator('.answer')).toHaveCount(2);

  await enter('Play Stockfish at your level');
  await expect(page.getByRole('heading', { name: 'New game' })).toBeVisible();
});

test('an exercise is counted in the browser, and forgotten on request', async ({ page }) => {
  await known(page);
  await page.goto('./practice');
  await expect(blunders(page)).toContainText('37 to practise');

  await page.goto('./practice/today');
  await expect(page.getByText('You played h4, the pawn from h3 to h4.')).toBeVisible();
  await solve(page, 'h5d1');
  await page.goto('./practice');
  await expect(blunders(page)).toContainText('36 to practise');

  // Another page of the same website keeps what it has.
  await page.evaluate(() => localStorage.setItem('another-page', 'kept'));
  await forget(page);
  await expect(blunders(page)).toContainText('37 to practise');
  expect(await page.evaluate(() => localStorage.getItem('another-page'))).toBe('kept');
});

test('two tabs do not undo what happened in the other one', async ({ page, context }) => {
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await known(tab);
    await tab.goto('./practice/blunder');
    await expect(tab.getByRole('button', { name: 'Hint' })).toBeEnabled();
  }
  await solve(page, 'd1d2');
  await other.getByRole('button', { name: 'Skip' }).click();
  await solve(other, 'h5d1');
  await page.goto('./practice');
  await expect(blunders(page)).toContainText('35 to practise');
});

test('a game whose clock is running is forgotten as well', async ({ page }) => {
  await known(page);
  await page.goto('./');
  await page.getByRole('button', { name: 'Start game' }).click();
  await clickMove(page, 'e2e4');
  await expect.poll(async () => (await moves(page)).length, { timeout: 30_000 }).toBe(2);
  await forget(page);
  const fresh = page.getByRole('heading', { name: 'New game' });
  await expect(fresh).toBeVisible();
  await page.reload();
  await expect(fresh).toBeVisible();
  // The one that waited for the visitor from the beginning is the only one again.
  await page.goto('./games');
  await expect(page.locator('.saved-games > li')).toHaveCount(1);
});

test('says so where there is nothing, and offers the coach only where it has an answer', async ({ page }) => {
  await known(page);
  await page.goto('./nothing');
  await expect(page.getByRole('heading', { name: 'There is nothing here' })).toBeVisible();
  await page.goto('./learn/openings/nothing');
  await expect(page.getByText('There is no opening with this address.')).toBeVisible();
  await expect(page).toHaveURL(/learn\/openings$/);

  const why = page.getByRole('button', { name: 'Why?' });
  await page.goto('./review/game-08?ply=47');
  await expect(why).toBeVisible();
  await page.goto('./review/game-08?ply=45');
  await expect(page.locator('.verdict-card')).toBeVisible();
  await expect(why).toHaveCount(0);
});

test('Stockfish answers without a server', async ({ page }) => {
  await known(page);
  await page.goto('./');
  await page.getByRole('button', { name: 'Start game' }).click();
  await clickMove(page, 'e2e4');
  await expect.poll(async () => (await moves(page)).length, { timeout: 30_000 }).toBe(2);
});

test('every address opens by itself', async ({ page, site }) => {
  await known(page);
  for (const [path, status, name] of [['practice', 200, 'Practice'], ['learn', 200, 'Learn'], ['games', 200, 'Games'], ['settings', 200, 'Settings'], ['you', 200, 'Your chess'], ['review/game-03?ply=15', 404, 'Sam (demo) vs Jonas W.'], ['learn/games/opera', 404, 'The Opera Game']] as const) {
    // GitHub sends the app along with a 404 for what is no file.
    expect((await page.goto(site + path))!.status()).toBe(status);
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  }
});

test('a game can be pasted, and is analysed right there', async ({ page }) => {
  await known(page);
  await page.goto('./games');
  await page.getByRole('button', { name: 'Add a game' }).click();
  await page.getByRole('textbox', { name: 'PGN' }).fill('[White "Ann"]\n[Black "Bob"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0');
  await page.getByRole('button', { name: 'Add and analyse' }).click();
  await expect(page.getByRole('heading', { name: 'Ann vs Bob' })).toBeVisible();
  await expect(page.locator('.verdict-card, .moments')).not.toHaveCount(0);
  await expect(page.getByText('Nf6').first()).toBeVisible({ timeout: 60_000 });
});

test('it fits a phone', async ({ browser, site }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL: site });
  const page = await context.newPage();
  await known(page);
  for (const path of ['', 'practice', 'learn', 'learn/openings', 'board', 'games', 'settings', 'you', 'rivals', 'review/game-03?ply=15', 'practice/today']) {
    await page.goto(site + path);
    await expect(page.getByRole('button', { name: 'Demo', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
  }

  // Also on a small one a task can be read between the board and its buttons.
  await page.setViewportSize({ width: 360, height: 640 });
  for (const path of ['practice/today', 'practice/see/free', 'practice/openings/italian', 'learn/endgames/ladder']) {
    await page.goto(site + path);
    const card = page.locator('.panel .card').first();
    await expectReadable(card);
    await expectReadable(page.locator('.table .board'));
    const buttons = card.locator('> .row button');
    expect(new Set(await buttons.evaluateAll((all) => all.map((one) => one.getBoundingClientRect().top))).size, path).toBe(1);
  }
  await context.close();
});

test('a review can be read on a small phone, and the page stays where it is', async ({ browser, site }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, baseURL: site });
  const page = await context.newPage();
  await known(page);
  const card = page.locator('.verdict-card');
  const at = () => page.evaluate(() => Math.round(scrollY));
  const topOf = (part: Locator) => part.evaluate((el) => Math.round(el.getBoundingClientRect().top));
  /** Moves the page until something is right under the board, and says where it is. Playwright takes what is behind the board for something that can be seen. */
  const bring = async (part: Locator) => {
    await part.evaluate((el) => scrollBy(0, el.getBoundingClientRect().top - document.querySelector('.table')!.getBoundingClientRect().bottom - 12));
    const { x, y, width, height } = (await part.boundingBox())!;
    return { x: x + width / 2, y: y + height / 2 };
  };

  await page.goto(site + 'review/game-03?ply=15');
  await expectReadable(card.locator('.explained'));
  // A swipe that begins on the graph moves the page, and a tap on it the game.
  const graph = page.locator('.graph svg');
  const { x, y } = await bring(graph);
  const from = await at();
  const finger = await context.newCDPSession(page);
  await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let up = 8; up <= 72; up += 8) await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - up }] });
  await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(at).toBeGreaterThan(from + 20);
  await expect(card).toContainText('8.Qe3');
  const there = await bring(graph);
  await page.touchscreen.tap(there.x, there.y);
  await expect(card).not.toContainText('8.Qe3');

  await page.locator('.panel > .segmented').getByText('Look', { exact: true }).tap();
  for (const lens of ['Control', 'Kings']) {
    await page.locator('.lenses label', { hasText: lens }).tap();
    await expectReadable(page.locator('.look-text'));
  }

  // The card above the coach's answer is another one after each move, and the words that were tapped stay where they are.
  await page.goto(site + 'review/game-08?ply=47&ask');
  await expect(page.locator('.remember')).toBeVisible();
  const move = page.locator('.answer').getByText('Rd1#', { exact: true });
  const word = await bring(move);
  const before = await topOf(move);
  await page.touchscreen.tap(word.x, word.y);
  await expect(card).toContainText('24...Rd1#');
  await expect.poll(async () => Math.abs((await topOf(move)) - before)).toBeLessThan(3);
  // Nobody is led away from the arrows to what the coach has to say, as nobody asked.
  const arrow = await bring(page.getByRole('button', { name: 'Previous move' }));
  const page0 = await at();
  for (const san of ['24.Nf5', '23...']) {
    await page.touchscreen.tap(arrow.x, arrow.y);
    await expect(card).toContainText(san);
  }
  expect(await at()).toBe(page0);
  await context.close();
});

test('the app itself has nothing of the demo in it', () => {
  const texts = readdirSync('dist/assets').filter((name) => name.endsWith('.js')).map((name) => readFileSync(join('dist/assets', name), 'utf8'));
  const { answers } = JSON.parse(readFileSync('src/demo/answers.json', 'utf8')) as { answers: { answer: string }[] };
  for (const word of ['Sam (demo)', 'tabiya-demo', 'Recorded in the app', answers[0]!.answer.slice(0, 40)]) expect(texts.some((text) => text.includes(word)), word).toBe(false);
});
