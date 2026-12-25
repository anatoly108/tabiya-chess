import { expect, test, type Page } from './app.ts';
import { chessComGame } from './board.ts';
import type { FinishedGame } from '../../shared/types.ts';

const TIME = Date.UTC(2026, 11, 10) / 1000;

/** Stands in for chess.com, with a player who finishes more games as the test goes on. */
async function chessCom(page: Page, months: Record<string, FinishedGame[]>) {
  const asked: string[] = [];
  await page.route('**/api/chesscom/**', (route) => {
    const [name, ...month] = new URL(route.request().url()).pathname.split('/').slice(3);
    if (name !== 'learner_c') return route.fulfill({ status: 404, json: { error: `chess.com has no player called “${name}”.` } });
    if (!month.length) return route.fulfill({ json: Object.keys(months) });
    asked.push(month.join('/'));
    return route.fulfill({ json: months[month.join('/')] });
  });
  return asked;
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
  const row = (name: string) => page.locator('.game-row', { hasText: name });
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
  await expect(row('early_bird').locator('.outcome')).toHaveText('Won');
  await expect(row('latest').locator('.outcome')).toHaveText('Lost');
  expect(asked).toEqual(['2026/11', '2026/12']);

  // A deleted game stays away, and only the month that can have grown is asked for again.
  await page.getByRole('button', { name: 'Delete early_bird vs learner_c' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row('early_bird')).toHaveCount(0);
  asked.length = 0;
  months['2026/12']!.push({ ended: TIME + 9000, pgn: chessComGame('after_lunch', 'learner_c') });
  await page.reload();
  await expect(page.getByText('1 new game from chess.com')).toBeVisible();
  await expect(page.locator('.game-row')).toHaveCount(3);
  await expect(page.locator('.game-row').first()).toContainText('after_lunch');
  await expect(row('early_bird')).toHaveCount(0);
  expect(asked).toEqual(['2026/12']);

  // Coming back to the window is enough.
  months['2026/12']!.push({ ended: TIME + 9900, pgn: chessComGame('learner_c', 'evening') });
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await expect(row('evening')).toHaveCount(1);

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(name).toBeVisible();
  // Settings are written a moment after they change. Leaving before that must not lose the change.
  await page.reload();
  await expect(name).toBeVisible();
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
  await expect(page.locator('.game-row', { hasText: 'slow_disk' })).toHaveCount(1);
  await expect(page.getByText('learner_c on chess.com')).toBeVisible();
  await page.unrouteAll({ behavior: 'wait' });
});

test('says so when chess.com is away, and carries on', async ({ page }) => {
  await page.route('**/api/chesscom/**', (route) =>
    route.fulfill({ status: 502, json: { error: 'chess.com did not answer. Try again in a few minutes.' } }),
  );
  await page.goto('/review');
  await page.getByLabel('Do you play on chess.com?').fill('learner_c');
  await page.getByRole('button', { name: 'Get my games' }).click();
  await expect(page.getByRole('alert')).toContainText('did not answer');
  await expect(page.getByRole('button', { name: 'Get my games' })).toBeEnabled();
});
