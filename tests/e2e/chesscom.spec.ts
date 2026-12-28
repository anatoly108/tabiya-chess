import { expect, test, type Page } from './app.ts';
import { chessComGame } from './board.ts';
import type { FinishedGame } from '../../shared/types.ts';

const TIME = Date.UTC(2026, 11, 10) / 1000;

/**
 * Stands in for chess.com, with a player who finishes more games as the test goes on. There is a list for
 * each month and one for each time control, and `ages` says how old they are, in seconds.
 */
async function chessCom(page: Page, lists: Record<string, FinishedGame[]>, ages: Record<string, number> = {}) {
  const asked: string[] = [];
  await page.clock.install({ time: (TIME + 36_000) * 1000 });
  await page.route('**/api/chesscom/**', (route) => {
    const [name, ...path] = new URL(route.request().url()).pathname.split('/').slice(3);
    if (name !== 'learner_c') return route.fulfill({ status: 404, json: { error: `chess.com has no player called “${name}”.` } });
    if (!path.length) return route.fulfill({ json: Object.keys(lists).filter((list) => !list.startsWith('live')) });
    const list = path.join('/');
    asked.push(list);
    return route.fulfill({ json: lists[list] ?? [], headers: { Age: String(ages[list] ?? 0) } });
  });
  return asked;
}

const row = (page: Page, name: string) => page.locator('.game-row', { hasText: name });
/** A look that nobody asked for waits, so that a game which has just ended is in the list. */
async function tenSecondsLater(page: Page) {
  await expect(page.getByText('Looking for new games…')).toBeVisible();
  await page.clock.fastForward(10_000);
}
async function connect(page: Page) {
  await page.goto('/games');
  await page.getByLabel('Do you play on chess.com?').fill('learner_c');
  await page.getByRole('button', { name: 'Get my games' }).click();
  await expect(page.getByText('New games come in by themselves.')).toBeVisible();
}

// The tests of one worker share an app, and each starts without a player.
test.beforeEach(async ({ request, app }) => {
  const reset = await request.put('/api/memory/settings', { data: { depth: 'quick' }, headers: { origin: app } });
  expect(reset.ok()).toBe(true);
});

test('brings in every chess.com game, and later only the new ones', async ({ page }) => {
  const months: Record<string, FinishedGame[]> = {
    '2026/11': [{ ended: TIME - 20 * 86_400, pgn: chessComGame('learner_c', 'november') }],
    '2026/12': [
      { ended: TIME, pgn: chessComGame('early_bird', 'learner_c') },
      { ended: TIME + 60, pgn: null }, // a chess960 game
      { ended: TIME + 120, pgn: chessComGame('learner_c', 'latest') },
    ],
  };
  const asked = await chessCom(page, months);
  await page.goto('/games');

  const name = page.getByLabel('Do you play on chess.com?');
  await name.fill('no_such_player');
  await name.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('chess.com has no player called “no_such_player”.');

  await name.fill('learner_c');
  await page.getByRole('button', { name: 'Get my games' }).click();
  await expect(page.getByText('3 new games from chess.com')).toBeVisible();
  await expect(page.locator('.game-row')).toHaveCount(3);
  await expect(page.locator('.game-row').first()).toContainText('latest');
  await expect(row(page, 'early_bird').locator('.outcome')).toHaveText('Won');
  await expect(row(page, 'latest').locator('.outcome')).toHaveText('Lost');
  expect(asked).toEqual(['2026/11', '2026/12']);

  // A deleted game stays away, and only the month that can have grown is asked for again.
  await page.getByRole('button', { name: 'Delete early_bird vs learner_c' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row(page, 'early_bird')).toHaveCount(0);
  asked.length = 0;
  months['2026/12']!.push({ ended: TIME + 9000, pgn: chessComGame('after_lunch', 'learner_c') });
  await page.reload();
  await tenSecondsLater(page);
  await expect(page.getByText('1 new game from chess.com')).toBeVisible();
  await expect(page.locator('.game-row')).toHaveCount(3);
  await expect(page.locator('.game-row').first()).toContainText('after_lunch');
  await expect(row(page, 'early_bird')).toHaveCount(0);
  expect(asked).toEqual(['2026/12']);

  // Coming back to the window after a while is enough.
  const event = (name: string) => page.evaluate((type) => dispatchEvent(new Event(type)), name);
  months['2026/12']!.push({ ended: TIME + 9900, pgn: chessComGame('learner_c', 'evening') });
  await event('blur');
  await page.clock.fastForward(5000);
  await event('focus');
  await expect(page.getByRole('button', { name: 'Check now' })).toBeEnabled();
  await event('blur');
  await page.clock.fastForward(20 * 60_000);
  await event('focus');
  await tenSecondsLater(page);
  await expect(row(page, 'evening')).toHaveCount(1);
  expect(asked).toEqual(['2026/12', '2026/12']);

  // So is the first move of the mouse, when someone has played on a phone next to this window.
  months['2026/12']!.push({ ended: TIME + 9990, pgn: chessComGame('on_the_sofa', 'learner_c') });
  await page.clock.fastForward(20 * 60_000);
  await page.mouse.move(200, 200);
  await tenSecondsLater(page);
  await expect(row(page, 'on_the_sofa')).toHaveCount(1);

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(name).toBeVisible();
  // Settings are written a moment after they change. Leaving before that must not lose the change.
  await page.reload();
  await expect(name).toBeVisible();
});

test('finds a game that the list of the month does not have yet', async ({ page }) => {
  const known = { ended: TIME, pgn: chessComGame('early_bird', 'learner_c') };
  const latest = { ended: TIME + 9000, pgn: chessComGame('learner_c', 'just_now') };
  const lists: Record<string, FinishedGame[]> = { '2026/12': [known] };
  const ages: Record<string, number> = {};
  const asked = await chessCom(page, lists, ages);
  await connect(page);
  await expect(page.locator('.game-row')).toHaveCount(1);

  // It is a copy from ten minutes ago. The one for the time control of the last games is new.
  ages['2026/12'] = 600;
  lists['live/600/0'] = [known, latest];
  asked.length = 0;
  await page.getByRole('button', { name: 'Check now' }).click();
  await expect(row(page, 'just_now')).toHaveCount(1);
  await expect(page.locator('.game-row')).toHaveCount(2);
  expect(asked).toEqual(['2026/12', 'live/600/0']);

  // Deleted, it stays away, also once the month has it. A game that ended before it with another time control comes in.
  await page.getByRole('button', { name: 'Delete learner_c vs just_now' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row(page, 'just_now')).toHaveCount(0);
  ages['2026/12'] = 0;
  lists['2026/12'] = [known, { ended: TIME + 5000, pgn: chessComGame('learner_c', 'quick_one').replace('"600"', '"180+2"') }, latest];
  asked.length = 0;
  await page.getByRole('button', { name: 'Check now' }).click();
  await expect(row(page, 'quick_one')).toHaveCount(1);
  await expect(page.locator('.game-row')).toHaveCount(2);
  expect(asked).toEqual(['2026/12']);

  // From here on everything is known, and nothing comes a second time.
  await page.getByRole('button', { name: 'Check now' }).click();
  await expect(page.getByText('No new games')).toBeVisible();
  await expect(page.locator('.game-row')).toHaveCount(2);
});

test('says from when the list is, and looks again once there is a new one', async ({ page }) => {
  const lists: Record<string, FinishedGame[]> = { '2026/12': [{ ended: TIME, pgn: chessComGame('early_bird', 'learner_c') }] };
  const ages: Record<string, number> = {};
  const asked = await chessCom(page, lists, ages);
  await connect(page);
  ages['2026/12'] = ages['live/600/0'] = 20 * 60;
  await page.getByRole('button', { name: 'Check now' }).click();
  await expect(page.locator('.toasts')).toHaveText(/Nothing new in chess\.com’s list from \d+:\d+/);
  await expect(page.locator('.chesscom')).toContainText('Tabiya looks again at');

  // By then the lists are new, and the game that was missing is there.
  ages['2026/12'] = 0;
  lists['2026/12']!.push({ ended: TIME + 9000, pgn: chessComGame('learner_c', 'patience') });
  asked.length = 0;
  await page.clock.fastForward(10 * 60_000);
  expect(asked).toEqual([]);
  await page.clock.fastForward(60_000);
  await expect(row(page, 'patience')).toHaveCount(1);
  await expect(page.locator('.chesscom')).toContainText('New games come in by themselves.');
});

test('brings the games in even while the name is still being saved', async ({ page }) => {
  await chessCom(page, { '2026/12': [{ ended: TIME, pgn: chessComGame('learner_c', 'slow_disk') }] });
  await page.goto('/games');
  await expect(page.getByLabel('Do you play on chess.com?')).toBeVisible();
  // The settings are read back slowly, and the name is saved in the meantime.
  await page.route('**/api/memory', async (route) => {
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.fulfill({ response });
  });
  await page.getByLabel('Do you play on chess.com?').fill('learner_c');
  await page.getByRole('button', { name: 'Get my games' }).click();
  await expect(row(page, 'slow_disk')).toHaveCount(1);
  await expect(page.getByText('learner_c on chess.com')).toBeVisible();
  await page.unrouteAll({ behavior: 'wait' });
});

test('says so when chess.com is away, and carries on', async ({ page }) => {
  await page.route('**/api/chesscom/**', (route) =>
    route.fulfill({ status: 502, json: { error: 'chess.com did not answer. Try again in a few minutes.' } }),
  );
  await page.goto('/games');
  await page.getByLabel('Do you play on chess.com?').fill('learner_c');
  await page.getByRole('button', { name: 'Get my games' }).click();
  await expect(page.getByRole('alert')).toContainText('did not answer');
  await expect(page.getByRole('button', { name: 'Get my games' })).toBeEnabled();
});
