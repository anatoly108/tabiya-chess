import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test as base, type Browser, type Locator, type Page } from '@playwright/test';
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
/** A phone in the hands of somebody who has been here before. */
async function phone(browser: Browser, site: string, width: number, height: number) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, baseURL: site });
  const page = await context.newPage();
  await known(page);
  return page;
}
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
  await page.getByText('10 + 5', { exact: true }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await clickMove(page, 'e2e4');
  await expect(page.locator('.clock.running')).toBeVisible();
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

test('as many moves can be found in a famous game as its best result says', async ({ page }) => {
  await known(page);
  for (const [name, found, all, hero] of [['The Opera Game', 9, 11, 'Morphy'], ['Légal’s mate', 3, 4, 'Légal']] as const) {
    await page.goto('./learn/games');
    const tile = page.locator('.tile', { hasText: name });
    await expect(tile).toContainText(`${found} of ${all} moves found`);
    await tile.click();
    await page.getByRole('button', { name: `Find ${hero}’s moves` }).click();
    await expect(page.locator('.session-dots')).toHaveAttribute('aria-label', `Move 1 of ${all}`);
  }
});

test('a move out of a report is named under the board', async ({ page }) => {
  await known(page);
  await page.goto('./rivals/Theo%20B.');
  const line = page.locator('.preview-line');
  await expect(line).toContainText('1.');
  const opening = await line.innerText();
  await page.locator('.traits .move-link').first().hover();
  await expect(line).toHaveText(/^\d+\.(\.\.)?[A-Za-z0-9+#=-]+$/);
  await page.getByRole('heading', { name: 'Theo B.' }).hover();
  await expect.poll(() => line.innerText()).toBe(opening);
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
  const page = await phone(browser, site, 390, 844);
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
  // Every way in can be seen at once, and so can the pieces for a position.
  await page.getByRole('button', { name: 'Demo', exact: true }).tap();
  for (const door of await welcome(page).locator('.choice').all()) await expectReadable(door);
  await page.goto(site + 'board');
  await page.getByRole('button', { name: 'Set up', exact: true }).tap();
  for (const name of ['Move', 'Remove', 'white king', 'black pawn']) await expectReadable(page.getByRole('radio', { name, exact: true }));
  // A game that goes on by itself can be stopped, and followed on the board.
  await page.goto(site + 'learn/games/opera');
  await page.locator('.told').getByRole('button', { name: 'Watch' }).tap();
  await expectReadable(page.getByRole('button', { name: 'Pause' }));
  await expectReadable(page.locator('.table .board'));
  await page.context().close();
});

test('a phone on its side keeps in sight what there is to press and to read', async ({ browser, site }) => {
  const page = await phone(browser, site, 750, 340);
  // The last move stands above the buttons, and those are large enough for a finger.
  await page.goto(site);
  await page.locator('.saved-games button').first().tap();
  await expectReadable(page.locator('.moves [aria-current]'));
  for (const button of await page.locator('.tool-row button').all()) {
    await expectReadable(button);
    expect((await button.boundingBox())!.height).toBeGreaterThan(38);
  }

  // Beside everything that was taken there is still the whole clock.
  await page.goto(site + 'review/game-08?ply=60');
  await expect(page.locator('.player .clock')).toHaveCount(2);
  for (const strip of await page.locator('.player').all()) {
    const [whole, taken, clock] = await Promise.all([strip, strip.locator('.taken'), strip.locator('.clock')].map(async (part) => (await part.boundingBox())!));
    expect(clock!.x + clock!.width).toBeLessThanOrEqual(whole!.x + whole!.width + 1);
    expect(taken!.x + taken!.width).toBeLessThanOrEqual(clock!.x);
    await expectReadable(strip.locator('.clock'));
  }
  // What a tab leads to is there after the tap.
  await page.goto(site + 'review/game-08?ply=47');
  await page.locator('.panel > .segmented').getByText('Moves', { exact: true }).tap();
  await expectReadable(page.locator('.moves [aria-current]'));

  // The buttons of an exercise stay, also when there is much to say.
  await page.goto(site + 'practice/today');
  await page.getByRole('button', { name: 'Show me' }).tap();
  await expect(page.locator('.exercise h3')).toContainText('The answer is');
  for (const button of await page.locator('.exercise > .row button').all()) await expectReadable(button);
  await page.context().close();
});

test('what is being read is still there once the phone has been turned', async ({ browser, site }) => {
  const [upright, side] = [{ width: 390, height: 664 }, { width: 750, height: 340 }];
  const page = await phone(browser, site, upright.width, upright.height);
  await page.goto(site + 'rivals/Theo%20B.');
  const read = page.getByRole('heading', { name: 'What to do about it' });
  await read.evaluate((el) => scrollBy({ top: el.getBoundingClientRect().top - 12, behavior: 'instant' }));
  // It takes a moment without a finger on the page to know what is being read.
  await page.waitForTimeout(300);
  for (const turned of [side, upright]) {
    await page.setViewportSize(turned);
    await expectReadable(read);
    await page.waitForTimeout(300);
  }

  // Without the internet Maia cannot come, and that is said in words.
  await page.context().setOffline(true);
  await page.getByRole('button', { name: /^Get Maia, once/ }).tap();
  await expect(page.getByText('Maia could not be downloaded. It comes from the internet, which cannot be reached right now.')).toBeVisible();
  await page.context().close();
});

test('a warning keeps its buttons in sight, whichever way the phone is held', async ({ browser, site }) => {
  const page = await phone(browser, site, 390, 664);
  await page.goto(site);
  await page.locator('.sides label', { hasText: 'White' }).tap();
  await page.getByRole('button', { name: 'Start game' }).tap();
  for (const [i, uci] of ['e2e4', 'd1h5', 'h5h7'].entries()) {
    await clickMove(page, uci);
    if (i < 2) await expect.poll(async () => (await moves(page)).length, { timeout: 30_000 }).toBe(2 * i + 2);
  }
  const alarm = page.locator('.card.bad');
  await expect(alarm).toContainText('Wait. Look at Qxh7 again.', { timeout: 30_000 });
  for (const turned of [{ width: 390, height: 664 }, { width: 750, height: 340 }]) {
    await page.setViewportSize(turned);
    for (const name of ['What did I miss?', 'Take it back', 'Keep it']) await expectReadable(alarm.getByRole('button', { name }));
  }
  await page.context().close();
});

test('a review can be read on a small phone, and the page stays where it is', async ({ browser, site }) => {
  const page = await phone(browser, site, 360, 640);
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
  const finger = await page.context().newCDPSession(page);
  await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let up = 8; up <= 72; up += 8) await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - up }] });
  await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(at).toBeGreaterThan(from + 20);
  await expect(card).toContainText('8.Qe3');
  // While the page is gliding, a tap only stops it.
  let last = -1;
  await expect.poll(async () => last === (last = await at()), { intervals: [200] }).toBe(true);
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
  await page.context().close();
});

test('the app itself has nothing of the demo in it', () => {
  const texts = readdirSync('dist/assets').filter((name) => name.endsWith('.js')).map((name) => readFileSync(join('dist/assets', name), 'utf8'));
  const { answers } = JSON.parse(readFileSync('src/demo/answers.json', 'utf8')) as { answers: { answer: string }[] };
  for (const word of ['Sam (demo)', 'tabiya-demo', 'Recorded in the app', answers[0]!.answer.slice(0, 40)]) expect(texts.some((text) => text.includes(word)), word).toBe(false);
});
