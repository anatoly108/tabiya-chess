import { devices, type Browser, type BrowserContext } from '@playwright/test';
import type { DoneExercise, PhoneStatus } from '../../shared/types.ts';
import { lessonById } from '../../src/data/repertoire.ts';
import { lineOf } from '../../src/practice/heart.ts';
import { MISTAKES } from '../reviewed.ts';
import { expect, test, type Page } from './app.ts';
import { expectReadable, fenOnBoard, squareAt } from './board.ts';
import { addReviewed } from './library.ts';

// The app and the page to begin with are at the two ports after the Mac's own. Nobody trusts the certificate here.
test.use({ launchOptions: { args: ['--ignore-certificate-errors'] } });

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13'];
const at = (app: string, next: number) => `${next === 1 ? 'https' : 'http'}://localhost:${Number(new URL(app).port) + next}`;

const ask = async (app: string, method: string, path: string, body?: unknown) =>
  (await fetch(app + path, { method, headers: { origin: app, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })).json();
const door = (app: string, on: boolean) => ask(app, 'PUT', '/api/phone', { on }) as Promise<PhoneStatus>;

test.beforeEach(async ({ app }) => {
  const { phones } = await door(app, false);
  for (const { id } of phones) await ask(app, 'DELETE', `/api/phone/${id}`);
});

const phones: BrowserContext[] = [];
test.afterEach(async () => {
  for (const phone of phones.splice(0)) await phone.close();
});

async function newPhone(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ ...iPhone, ignoreHTTPSErrors: true });
  phones.push(context);
  await context.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4 }));
  return context.newPage();
}

/** A phone that has its copy already. */
async function connected(app: string, browser: Browser): Promise<Page> {
  await door(app, true);
  const { start } = (await ask(app, 'GET', '/api/phone?setup')) as PhoneStatus;
  const phone = await newPhone(browser);
  await phone.goto(`${at(app, 1)}/?c=${start!.code}`);
  await phone.getByRole('button', { name: 'Or use it here in the browser' }).tap();
  await phone.getByRole('button', { name: 'Start' }).tap({ timeout: 30_000 });
  await expect(phone.getByRole('heading', { name: 'Practice', exact: true })).toBeVisible();
  return phone;
}

async function tapSquare(phone: Page, square: string) {
  const { x, y } = await squareAt(phone, square);
  await phone.touchscreen.tap(x, y);
}
async function tapMove(phone: Page, uci: string) {
  await tapSquare(phone, uci.slice(0, 2));
  await tapSquare(phone, uci.slice(2, 4));
}

/** Brings phone and Mac together, and waits until they are. */
async function sync(phone: Page) {
  const line = phone.locator('.sync-line');
  await expect(line.getByRole('button')).toBeEnabled();
  await line.getByRole('button', { name: 'Sync now' }).tap();
  await expect(line).toContainText('Everything is synced');
}

test('a phone is set up with what the Mac shows, works without it, and brings its results home once', async ({ app, page, browser }) => {
  await addReviewed(app, [MISTAKES.mate({ opponent: 'on_the_train' }), MISTAKES.hang()]);
  await page.goto('/settings');
  const section = page.locator('section', { has: page.getByRole('heading', { name: 'On your iPhone' }) });
  await section.getByRole('button', { name: 'Set it up' }).click();
  await expect(section.getByRole('img', { name: 'A code for the camera of your iPhone' })).toBeVisible();
  const steps = section.locator('.method li');
  await expect(steps.nth(0)).not.toHaveClass('done');

  // The camera opens what the code says. As soon as the phone trusts the Mac, it goes on to the app by itself.
  const { start } = (await ask(app, 'GET', '/api/phone?setup')) as PhoneStatus;
  expect(start!.url).toBe(`${at(app, 2)}/?c=${start!.code}`);
  await expect(section).toContainText(`${start!.code.slice(0, 4)} ${start!.code.slice(4)}`);
  const phone = await newPhone(browser);
  await phone.goto(start!.url);
  await expect(phone.getByRole('link', { name: 'Download it from your Mac' })).toBeVisible();
  await phone.waitForURL(/^https:/);
  await expect(phone.getByRole('heading', { name: 'Put Tabiya on your Home Screen' })).toBeVisible();
  await expect(phone.locator('link[rel="manifest"]')).toHaveAttribute('href', `/manifest.webmanifest?c=${start!.code}`);
  const manifest = (await phone.evaluate(() => fetch(document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href).then((r) => r.json()))) as { start_url: string };
  expect(manifest.start_url).toBe(`/?c=${start!.code}`);
  await expect(steps.nth(1)).toHaveClass('done');
  await phone.getByRole('button', { name: 'Or use it here in the browser' }).tap();
  await expect(phone.getByRole('heading', { name: 'Ready for the road' })).toBeVisible({ timeout: 30_000 });
  await expect(phone.locator('.door-list')).toContainText('2 exercises from your own games');
  await phone.getByRole('button', { name: 'Start' }).tap();
  await expect(phone.locator('.sync-line')).toContainText('Everything is syncedToday at');
  await expect(page.getByText('Your iPhone is connected')).toBeVisible();
  await expect(section.locator('.learned li')).toContainText('Synced today at');
  await expect(section.locator('.learned li')).toContainText('Everything is synced');

  // On the train.
  await section.getByRole('button', { name: 'Turn off' }).click();
  await expect(section.getByRole('button', { name: 'Turn it on' })).toBeVisible();
  await expect(fetch(at(app, 2))).rejects.toThrow();
  await phone.goto(at(app, 1));
  await phone.getByRole('button', { name: 'Sync now' }).tap();
  await expect(phone.locator('.sync-line')).toContainText('Your Mac was not foundTap here for help');
  await phone.locator('.sync-line a').tap();
  await expect(phone.locator('.needs')).toContainText('on the hotspot of this iPhone');
  await phone.getByRole('link', { name: 'Practice' }).tap();
  await phone.locator('.deck', { hasText: 'Missed checkmates' }).tap();
  await expect(phone.locator('.exercise')).toContainText('me vs on_the_train');
  // First the move before it is played.
  await expect(phone.getByRole('button', { name: 'Hint' })).toBeEnabled();
  await tapMove(phone, 'h5f7');
  await expect(phone.locator('.exercise h3')).toHaveText('Yes, that is it.');
  await phone.getByRole('button', { name: 'Finish' }).tap();
  await phone.getByRole('link', { name: 'All practice' }).tap();
  await expect(phone.locator('.sync-line')).toContainText('1 result waits for your Mac');
  await expect(phone.locator('.deck', { hasText: 'Missed checkmates' })).toContainText('All done for now');

  // At home again.
  const before = ((await ask(app, 'GET', '/api/done')) as DoneExercise[]).reduce((sum, { times }) => sum + times, 0);
  await section.getByRole('button', { name: 'Turn it on' }).click();
  await expect(section.getByRole('button', { name: 'Connect another phone' })).toBeVisible();
  await sync(phone);
  await sync(phone);
  await page.goto('/practice/done');
  await expect(page.locator('.done-tile', { hasText: 'me vs on_the_train' })).toContainText('First try');
  const after = ((await ask(app, 'GET', '/api/done')) as DoneExercise[]).reduce((sum, { times }) => sum + times, 0);
  expect(after - before).toBe(1);
  await page.goto('/practice');
  await expect(page.locator('.deck', { hasText: 'Missed checkmates' })).toContainText('All done for now');
});

test('the page to begin with has a way on when it does not go on by itself', async ({ app, browser }) => {
  await door(app, true);
  const { start } = (await ask(app, 'GET', '/api/phone?setup')) as PhoneStatus;
  const phone = await newPhone(browser);
  await phone.clock.install();
  // As long as the phone does not trust the Mac, nothing comes back.
  await phone.route('**/api/hello*', (route) => route.abort());
  await phone.goto(start!.url);
  const byHand = phone.getByRole('link', { name: 'go on by hand' });
  await phone.clock.runFor(20_000);
  await expect(byHand).toBeHidden();
  // Back from the settings of the iPhone.
  await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await phone.clock.runFor(9000);
  await byHand.tap();
  await expect(phone.getByRole('heading', { name: 'Put Tabiya on your Home Screen' })).toBeVisible();
});

test('what is done with the ten of the day on one of them goes on on the other', async ({ app, page, browser }) => {
  await addReviewed(app, [MISTAKES.left({ opponent: 'of_the_day' })]);
  const phone = await connected(app, browser);
  await page.goto('/practice/today');
  const dots = page.locator('.session-dots');
  await page.getByRole('button', { name: 'Show me' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(dots).toHaveAttribute('aria-label', 'Exercise 2 of 10');

  await sync(phone);
  await expect(phone.locator('.today')).toContainText('9 are left');
  await phone.locator('.today').tap();
  await expect(phone.locator('.session-dots')).toHaveAttribute('aria-label', 'Exercise 2 of 10');
  for (const next of [3, 4]) {
    await phone.getByRole('button', { name: 'Show me' }).tap();
    await phone.getByRole('button', { name: 'Next' }).tap();
    await expect(phone.locator('.session-dots')).toHaveAttribute('aria-label', `Exercise ${next} of 10`);
  }
  // An iPhone closes what is not looked at. Opened again soon, it is where it was.
  await phone.goto('about:blank');
  await phone.goto(at(app, 1));
  await expect(phone.locator('.session-dots')).toHaveAttribute('aria-label', 'Exercise 4 of 10');
  // The page on the Mac was open all the time, and goes along by itself.
  await expect(dots).toHaveAttribute('aria-label', 'Exercise 2 of 10');
  const practice = phone.getByRole('navigation').getByRole('link', { name: 'Practice' });
  await practice.tap();
  await sync(phone);
  await expect(dots).toHaveAttribute('aria-label', 'Exercise 4 of 10', { timeout: 15_000 });
  await expect(dots.locator('.wrong')).toHaveCount(3);
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click();
  await expect(page.locator('.today')).toContainText('7 are left');

  // Both work on the same one. Whoever is second does not have to do it again, and is not interrupted either.
  await phone.locator('.today').tap();
  await phone.getByRole('button', { name: 'Hint' }).tap();
  await page.locator('.today').click();
  for (const next of [5, 6]) {
    await page.getByRole('button', { name: 'Show me' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(dots).toHaveAttribute('aria-label', `Exercise ${next} of 10`);
  }
  await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await phone.waitForTimeout(1500);
  await expect(phone.locator('.session-dots')).toHaveAttribute('aria-label', 'Exercise 4 of 10');
  await phone.getByRole('button', { name: 'Skip' }).tap();
  await expect(phone.locator('.session-dots')).toHaveAttribute('aria-label', 'Exercise 6 of 10');

  // Hardcore is switched on for both, wherever that is done.
  await practice.tap();
  await phone.locator('.hardcore label').tap();
  await sync(phone);
  await page.getByRole('navigation').getByRole('link', { name: 'Practice' }).click();
  await expect(page.getByRole('switch', { name: 'Hardcore' })).toBeChecked({ timeout: 15_000 });
});

/** An iPhone closes an app that is not looked at when it needs the room. */
async function closeAndOpen(phone: Page, app: string) {
  await phone.goto('about:blank');
  await phone.goto(at(app, 1));
}

test('whatever was left in the middle goes on after the phone has closed the app', async ({ app, browser }) => {
  await addReviewed(app, [MISTAKES.mate({ opponent: 'first' }), MISTAKES.free({ opponent: 'second' })]);
  const phone = await connected(app, browser);
  await door(app, false);
  const dots = phone.locator('.session-dots');

  // A drill, with the same positions as before.
  await phone.locator('a[href="/practice/see/bait"]').tap();
  for (const next of [2, 3]) {
    await phone.getByRole('button', { name: 'Leave it' }).tap();
    await phone.getByRole('button', { name: 'Next' }).tap();
    await expect(dots).toHaveAttribute('aria-label', `Round ${next} of 10`);
  }
  const about = await phone.locator('.task').innerText();
  const marks = await dots.locator('i').evaluateAll((all) => all.map((one) => one.className));
  await closeAndOpen(phone, app);
  await expect(dots).toHaveAttribute('aria-label', 'Round 3 of 10');
  expect(await phone.locator('.task').innerText()).toBe(about);
  expect(await dots.locator('i').evaluateAll((all) => all.map((one) => one.className))).toEqual(marks);

  // A wrong move is not forgotten with it.
  await phone.getByRole('navigation').getByRole('link', { name: 'Practice' }).tap();
  await phone.locator('.deck', { hasText: 'Missed checkmates' }).tap();
  await expect(phone.getByRole('button', { name: 'Hint' })).toBeEnabled();
  await tapMove(phone, 'h5h7');
  await expect(phone.locator('.exercise .verdict')).toBeVisible({ timeout: 20_000 });
  await closeAndOpen(phone, app);
  await expect(phone.getByRole('button', { name: 'Hint' })).toBeEnabled();
  await tapMove(phone, 'h5f7');
  await expect(phone.locator('.exercise h3')).toHaveText('Found it.');
  await phone.getByRole('button', { name: 'Finish' }).tap();
  await expect(phone.getByRole('heading', { level: 1 })).toHaveText('1 of 1 solved');
  await expect(phone.locator('.finished')).not.toContainText('at the first try');

  // The exercises that were done before, one after the other.
  await phone.getByRole('link', { name: 'All practice' }).tap();
  await phone.locator('.deck', { hasText: 'Blunders' }).tap();
  await phone.getByRole('button', { name: 'Show me' }).tap();
  await phone.getByRole('button', { name: 'Finish' }).tap();
  await phone.getByRole('link', { name: 'All practice' }).tap();
  await phone.locator('a[href="/practice/done"]').first().tap();
  await phone.getByRole('link', { name: /^Go through all/ }).tap();
  await phone.getByRole('button', { name: 'Skip' }).tap();
  const place = phone.locator('.place');
  await expect(place).toHaveText(/^2 of/);
  await closeAndOpen(phone, app);
  await expect(place).toHaveText(/^2 of/);
});

test('an opening, a famous game and the way back go on as well after the phone has closed the app', async ({ app, browser }) => {
  await addReviewed(app, [MISTAKES.mate()]);
  await ask(app, 'PUT', '/api/memory/openings', { 'giuoco-piano': { runs: 1, clean: 0, last: 1 } });
  const phone = await connected(app, browser);
  await door(app, false);
  const go = (to: string) =>
    phone.evaluate((path) => {
      history.pushState(null, '', path);
      dispatchEvent(new PopStateEvent('popstate'));
    }, to);

  // A slip in an opening is not forgotten either.
  const line = lineOf(lessonById('giuoco-piano')!).plies.map(({ uci }) => uci);
  const opening = phone.locator('.card.lesson');
  const made = phone.locator('.so-far > span');
  await go('/practice/openings/giuoco-piano');
  await expect(opening.locator('.your-move')).toBeVisible();
  await tapMove(phone, line[0]!);
  await expect(made).toHaveCount(2);
  await tapMove(phone, 'a2a4');
  await expect(opening.locator('.verdict')).toContainText('a4 is not the move of this line.');
  await closeAndOpen(phone, app);
  await expect(made).toHaveCount(2);
  for (let ply = 2; ply < line.length; ply += 2) {
    await expect(opening.locator('.your-move')).toBeVisible();
    await tapMove(phone, line[ply]!);
    await expect(made).toHaveCount(Math.min(ply + 2, line.length));
  }
  await expect(phone.getByRole('heading', { name: 'Done. Once more a little later.' })).toBeVisible();
  // Whoever leaves it begins anew.
  await phone.locator('.panel-head').getByRole('link', { name: 'Back' }).tap();
  await go('/practice/openings/giuoco-piano');
  await expect(opening).toContainText('What is your first move?');

  // The moves of a famous game, with those that were not found.
  await go('/learn/games/legal?find');
  const dots = phone.locator('.session-dots');
  const reveal = async (last = false) => {
    await phone.getByRole('button', { name: 'Skip' }).tap({ timeout: 3000 }).catch(() => undefined);
    await phone.getByRole('button', { name: 'Show me' }).tap();
    await phone.getByRole('button', { name: last ? 'Finish' : 'Next move' }).tap();
  };
  await reveal();
  await phone.getByRole('button', { name: 'Show me' }).tap();
  await expect(phone.getByRole('button', { name: 'Next move' })).toBeVisible();
  await closeAndOpen(phone, app);
  // It was over already, and is still.
  await expect(dots).toHaveAttribute('aria-label', 'Move 2 of 4');
  await phone.getByRole('button', { name: 'Next move' }).tap();
  await expect(dots.locator('.wrong')).toHaveCount(2);
  await reveal();
  await reveal(true);
  const result = phone.locator('.card.result h2');
  await expect(result).toHaveText('0 of 4');
  await closeAndOpen(phone, app);
  await expect(result).toHaveText('0 of 4');

  // From the game an exercise comes from the arrow leads back to it.
  await go('/practice');
  await phone.locator('.deck', { hasText: 'Missed checkmates' }).tap();
  await expect(phone.getByRole('button', { name: 'Hint' })).toBeEnabled();
  await tapMove(phone, 'h5f7');
  await phone.getByRole('link', { name: 'See it in the game' }).tap();
  await expect(phone.locator('.review-head')).toBeVisible();
  await closeAndOpen(phone, app);
  await phone.locator('.review-head').getByRole('button', { name: 'Back' }).tap();
  await expect(phone.locator('.exercise h3')).toHaveText('Yes, that is it.');
});

test('with Look open in an exercise a tap only tells something, and what was asked for stays in sight', async ({ app, browser }) => {
  await addReviewed(app, [MISTAKES.mate(), MISTAKES.hang()]);
  const phone = await connected(app, browser);
  const hint = phone.getByRole('button', { name: 'Hint' });
  const board = phone.locator('.table .board').first();
  const text = phone.locator('.look-text');
  const marks = (mark: string) => phone.locator(`.board square.look-${mark}:visible`);
  await phone.locator('.deck', { hasText: 'Missed checkmates' }).tap();
  await expect(hint).toBeEnabled();
  await phone.getByRole('button', { name: 'Look', exact: true }).tap();
  await tapSquare(phone, 'h5');
  await expect(text).toContainText('Your queen on h5');
  await expect(marks('take')).toHaveCount(3);
  // One that the queen could take, and it would be checkmate.
  const before = await fenOnBoard(phone);
  await tapSquare(phone, 'f7');
  await expect(text).toContainText('Their pawn on f7');
  expect(await fenOnBoard(phone)).toBe(before);
  await tapSquare(phone, 'f7');
  await expect(text).not.toContainText('f7');
  // Another view is about the whole board again, and what it says comes back into sight.
  await tapSquare(phone, 'h5');
  await phone.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expectReadable(text, false);
  await phone.locator('.lenses label', { hasText: 'Control' }).tap();
  await expectReadable(text);
  await expect.poll(() => marks('mine1').count()).toBeGreaterThan(3);
  await phone.evaluate(() => scrollTo(0, 150));
  await phone.getByRole('button', { name: 'Make my move' }).tap();
  await expect(text).toBeHidden();
  await expectReadable(phone.locator('.exercise .task'));
  await expectReadable(board);
  await tapMove(phone, 'h5f7');
  await expect(phone.locator('.exercise h3')).toHaveText('Yes, that is it.');
  await phone.getByRole('button', { name: 'Finish' }).tap();
  await expect(phone.getByRole('heading', { level: 1 })).toHaveText('1 of 1 solved');
  await expect(phone.locator('.finished')).toContainText('At the first try.');

  // On its side the panel moves up by itself, so that the way on is not behind the buttons at its foot.
  await phone.setViewportSize({ width: 844, height: 390 });
  await phone.getByRole('link', { name: 'All practice' }).tap();
  await phone.locator('.deck', { hasText: 'Blunders' }).tap();
  await expect(hint).toBeEnabled();
  await tapMove(phone, 'f3e5');
  await expect(phone.locator('.exercise .verdict')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => hint.evaluate((button) => document.querySelector('.panel-foot')!.getBoundingClientRect().top - button.getBoundingClientRect().bottom)).toBeGreaterThan(0);
});

test('says when there is no room left for a result, and opens whatever it finds', async ({ app, browser }) => {
  await addReviewed(app, [MISTAKES.mate()]);
  const phone = await connected(app, browser);
  await phone.evaluate(() => {
    localStorage.setItem('tabiya-decks', '{}');
    localStorage.setItem('tabiya-lines', '5');
  });
  await closeAndOpen(phone, app);
  await phone.locator('.deck', { hasText: 'Missed checkmates' }).tap();
  await expect(phone.getByRole('button', { name: 'Hint' })).toBeEnabled();
  await phone.evaluate(() => {
    IDBObjectStore.prototype.add = () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
  });
  await tapMove(phone, 'h5f7');
  await expect(phone.locator('.toasts .bad')).toHaveText('This result was not kept. There is not enough room left on this phone.');
});

test('a tap shows what it is about, and the way back leads there', async ({ app, browser }) => {
  const [id] = await addReviewed(app, [MISTAKES.mate(), MISTAKES.hang()]);
  const phone = await connected(app, browser);
  const go = (to: string) =>
    phone.evaluate((path) => {
      history.pushState(null, '', path);
      dispatchEvent(new PopStateEvent('popstate'));
    }, to);
  const board = phone.locator('.table .board').first();
  /** On this phone the click after a tap says that it came from a mouse, as in Safari. */
  const tapLikeSafari = (what: string) =>
    phone.locator(what).first().evaluate((part) => {
      const { x, y } = part.getBoundingClientRect();
      const about = { bubbles: true, cancelable: true, composed: true, clientX: x + 4, clientY: y + 4 };
      for (const type of ['pointerdown', 'pointerup']) part.dispatchEvent(new PointerEvent(type, { ...about, pointerType: 'touch' }));
      part.dispatchEvent(new PointerEvent('click', { ...about, pointerType: 'mouse' }));
    });

  // A move in a text is shown on the board, and makes way again with the next tap.
  await go('/learn/endgames/queen');
  await phone.getByRole('button', { name: 'Hint' }).tap();
  const before = await fenOnBoard(phone);
  await tapLikeSafari('.verdict .move-link');
  await expect.poll(() => fenOnBoard(phone)).not.toBe(before);
  await tapLikeSafari('.verdict .move-link');
  await expect.poll(() => fenOnBoard(phone)).toBe(before);

  // Wherever the page has been scrolled to, the board stays in sight, and what is said about it comes back.
  await go(`/review/${id}`);
  const list = phone.locator('.panel .segmented');
  await list.getByText('Moves', { exact: true }).tap();
  await phone.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expectReadable(board);
  await phone.locator('.moves button').nth(3).tap();
  await expectReadable(phone.locator('.verdict-card'));
  await phone.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expectReadable(phone.locator('.verdict-card'), false);
  await list.getByText('Look', { exact: true }).tap();
  await expectReadable(phone.locator('.look-text'));
  await expectReadable(board);

  // From one of the pictures at the end the arrow leads back to all of them.
  await list.getByText('Moments', { exact: true }).tap();
  await phone.getByRole('button', { name: 'See them as pictures' }).tap();
  const picture = phone.locator('.closing .small-boards button').first();
  await picture.tap();
  await picture.tap();
  await expect(phone.locator('.exercise')).toBeVisible();
  await phone.locator('.review-head').getByRole('button', { name: 'Back' }).tap();
  await expect(phone.locator('.closing')).toBeVisible();

  // Turned on its side, nothing can be swiped out of sight, and a new task is where it can be read.
  await phone.setViewportSize({ width: 844, height: 390 });
  for (const path of [`/review/${id}?ply=6`, '/learn/games/opera', '/learn/words', '/board', '/practice/see/free']) {
    await go(path);
    await expect(board).toBeVisible();
    await expect.poll(() => phone.evaluate(() => document.documentElement.scrollHeight - innerHeight), path).toBe(0);
  }
  await go(`/review/${id}`);
  await phone.getByRole('button', { name: 'Try it' }).last().tap();
  await expect(phone.locator('.panel .exercise .task')).toBeInViewport({ ratio: 0.99 });
});

test('only a phone with the right code gets in, and one that was removed gets nothing more', async ({ app, page, browser }) => {
  await door(app, true);
  const { start } = (await ask(app, 'GET', '/api/phone?setup')) as PhoneStatus;
  const phone = await newPhone(browser);
  await phone.goto(at(app, 1));
  await phone.getByRole('button', { name: 'Or use it here in the browser' }).tap();
  const code = phone.getByLabel('Code');
  await code.fill('ABCD EFGH');
  await phone.getByRole('button', { name: 'Connect' }).tap();
  await expect(phone.getByRole('alert')).toHaveText('This code is not the one on your Mac.');
  await expect(code).toHaveValue('ABCD EFGH');
  await code.fill(`${start!.code.slice(0, 4)} ${start!.code.slice(4)}`.toLowerCase());
  // It gets in, but then something goes wrong with the copy.
  await phone.evaluate(() => {
    const { register } = ServiceWorkerContainer.prototype;
    ServiceWorkerContainer.prototype.register = function () {
      ServiceWorkerContainer.prototype.register = register;
      return Promise.reject(new TypeError('Load failed'));
    };
  });
  await phone.getByRole('button', { name: 'Connect' }).tap();
  await expect(phone.getByRole('alert')).toHaveText('Something went wrong. Close Tabiya, open it again and try once more.');
  await phone.getByRole('button', { name: 'Try again' }).tap();
  await phone.getByRole('button', { name: 'Start' }).tap({ timeout: 30_000 });
  // Without games there is nothing in the deck, so it leads nowhere.
  const deck = phone.getByRole('link', { name: 'Missed checkmates' });
  await expect(phone.locator('.deck.empty', { hasText: 'Missed checkmates' })).toBeVisible();
  await expect(deck).toHaveCount(0);

  // It is one phone still.
  await page.goto('/settings');
  await expect(page.locator('.learned li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove this iPhone' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.locator('.learned li')).toHaveCount(0);
  await phone.getByRole('button', { name: 'Sync now' }).tap();
  await expect(phone.locator('.sync-line')).toContainText('Not connected any more');
  // Nothing is lost there, and the code that the Mac shows brings it back.
  await expect(phone.locator('.today')).toBeVisible();
  await phone.getByRole('link', { name: 'Settings' }).tap();
  await expect(phone.getByText('Not connected any more')).toBeVisible();
  await addReviewed(app, [MISTAKES.mate()]);
  await code.fill(start!.code);
  await phone.getByRole('button', { name: 'Connect' }).tap();
  await expect(phone.locator('.sync-state').first()).toContainText('Everything is synced', { timeout: 30_000 });
  // What is new on the Mac is there at once.
  await phone.getByRole('navigation').getByRole('link', { name: 'Practice' }).tap();
  await expect(deck).toBeVisible();
  await expect(page.locator('.learned li')).toContainText('Synced today at', { timeout: 20_000 });
});

test('no page on the phone leads to something that only the Mac can do', async ({ app, browser }) => {
  const [id] = await addReviewed(app, [MISTAKES.mate(), MISTAKES.trick(), MISTAKES.hang()]);
  const phone = await connected(app, browser);
  const problems: string[] = [];
  phone.on('pageerror', (error) => problems.push(error.message));
  await door(app, false);
  const pages = [
    '/', '/practice/done', '/practice/openings', '/practice/blunder', '/practice/missed-mate', '/practice/fork', '/practice/see/free', '/practice/see/square',
    '/learn', '/learn/games', '/learn/games/opera', '/learn/moves', '/learn/moves/opera', '/learn/openings', '/learn/openings/caro-kann', '/learn/openings/book:bishops-opening?side=black', '/learn/mates', '/learn/endgames', '/learn/endgames/queen', '/learn/videos',
    '/learn/words', '/games', `/review/${id}`, `/review/${id}?ply=7`, '/you', '/board', '/settings',
    // Not on the phone, so there is something else instead.
    '/play', '/rivals', '/learn/tournaments',
  ];
  for (const path of pages) {
    await phone.evaluate((to) => {
      history.pushState(null, '', to);
      dispatchEvent(new PopStateEvent('popstate'));
    }, path);
    await phone.waitForTimeout(250);
    const main = phone.locator('main');
    await expect(main.getByRole('heading').first(), path).toBeVisible();
    await expect(main.getByRole('alert'), path).toHaveCount(0);
    const { links, words, wide } = await phone.evaluate(() => ({
      links: [...document.querySelectorAll('main a[href]')].map((link) => link.getAttribute('href')!),
      words: document.querySelector<HTMLElement>('main')!.innerText,
      wide: document.documentElement.scrollWidth > innerWidth,
    }));
    expect(wide, `${path} is too wide`).toBe(false);
    for (const link of links) expect(link, path).toMatch(/^(\/$|\/(practice|games|you|board|settings|review\/)|\/learn($|\?|\/(openings|games|moves|mates|endgames|videos|words))|https:\/\/www\.youtube\.com\/)/);
    expect(words, path).not.toMatch(/\b(click|coach|import|rematch|play on)\b/i);
  }
  expect(problems).toEqual([]);
});

test('both sides show what was synced, and that everything is the same', async ({ app, page, browser }) => {
  await addReviewed(app, [MISTAKES.mate({ opponent: 'before_the_trip' })]);
  const phone = await connected(app, browser);
  await page.goto('/settings');
  const section = page.locator('section', { has: page.getByRole('heading', { name: 'On your iPhone' }) });
  await expect(section).toContainText('Everything is synced');

  // Something new on either side.
  await phone.locator('.deck', { hasText: 'Missed checkmates' }).tap();
  await expect(phone.getByRole('button', { name: 'Hint' })).toBeEnabled();
  await tapMove(phone, 'h5f7');
  await expect(phone.locator('.exercise h3')).toHaveText('Yes, that is it.');
  await expect.poll(async () => ((await ask(app, 'GET', '/api/done')) as DoneExercise[]).length, { timeout: 15_000 }).toBeGreaterThan(0);
  await addReviewed(app, [MISTAKES.hang({ opponent: 'after_the_trip' })]);
  await page.reload();
  await expect(section).toContainText('1 new game waits for it here');
  await phone.getByRole('button', { name: 'Finish' }).tap();
  await phone.getByRole('link', { name: 'All practice' }).tap();
  await sync(phone);
  await phone.locator('.sync-line a').tap();

  const lists = [phone.locator('main'), section];
  for (const list of lists) {
    await expect(list.locator('.meetings')).toContainText('1 finished exercise', { timeout: 20_000 });
    await expect(list.locator('.meetings')).toContainText('Checkmate in 1');
    await expect(list.locator('.meetings')).toContainText('after_the_trip');
    await expect(list.getByLabel('The same on both')).toHaveCount(6, { timeout: 20_000 });
  }
  await expect(phone.locator('.went', { hasText: 'To your Mac' }).first()).toContainText('1 finished exercise');
  await expect(section.locator('.went', { hasText: 'From your iPhone' }).first()).toContainText('1 finished exercise');
  expect(await phone.locator('.held dd').allInnerTexts()).toEqual(await section.locator('.held dd').allInnerTexts());

  await expect(phone.getByText('Tabiya is up to date')).toBeVisible();

  // Asking once more says so as well, even when there is nothing to do.
  await phone.getByRole('button', { name: 'Sync now' }).tap();
  await expect(phone.getByText('Everything is synced. Nothing was new.')).toBeVisible();
});

test('the Mac says whether Tabiya is kept running', async ({ page }) => {
  let kept = false;
  await page.route('**/api/server', async (route) => {
    if (route.request().method() === 'PUT') ({ kept } = route.request().postDataJSON() as { kept: boolean });
    await route.fulfill({ json: { since: 1, kept } });
  });
  await page.goto('/settings');
  const choice = page.getByRole('switch', { name: 'Keep Tabiya running' });
  await expect(choice).not.toBeChecked();
  await choice.click();
  await expect(choice).toBeChecked();
  expect(kept).toBe(true);
  // Chrome may offer to install it.
  await expect(page.getByText('Would you like Tabiya in the Dock?')).toBeVisible();
  await page.evaluate(() => dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: () => Promise.resolve(document.body.setAttribute('data-asked', '')) })));
  await page.getByRole('button', { name: 'Give it a window of its own' }).click();
  await expect(page.locator('body[data-asked]')).toBeAttached();
  expect(((await (await page.request.get('/manifest.webmanifest')).json()) as { start_url: string }).start_url).toBe('/');
});
