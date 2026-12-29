import { existsSync } from 'node:fs';
import { EngineFile } from '../../server/engines.ts';
import { MAIA } from '../../shared/maia.ts';
import { expect, test, type Page } from './app.ts';
import { chessComGame, clickMove, expectMoves, expectReadable, moves, pieceOn } from './board.ts';

test.skip(!existsSync(new EngineFile(MAIA).path), 'Maia has not been downloaded on this computer.');

const TIME = Date.UTC(2026, 11, 10) / 1000;
/** Always answers 1. e4 with c6 and brings the queen out on move three. */
const habit = (white: string, black: string, day: number) => `[Event "Live Chess"]
[White "${white}"]
[Black "${black}"]
[Result "1-0"]
[UTCDate "2026.12.0${day}"]
[UTCTime "10:00:00"]
[WhiteElo "640"]
[BlackElo "655"]
[TimeControl "600"]
[Termination "${white} won by resignation"]

1. e4 c6 2. d4 d5 3. exd5 Qxd5 4. Nf3 Bg4 5. Be2 Qa5+ 6. c3 e6 7. O-O Bd6 1-0`;

/** Stands in for chess.com, where one player always does the same. */
async function chessCom(page: Page) {
  await page.route('**/api/chesscom/**', (route) => {
    const [name, ...month] = new URL(route.request().url()).pathname.split('/').slice(3);
    if (name !== 'Caro_Fan') return route.fulfill({ status: 404, json: { error: `chess.com has no player called “${name}”.` } });
    if (!month.length) return route.fulfill({ json: ['2026/12'] });
    return route.fulfill({ json: [1, 2, 3, 4, 5, 6, 7, 8].map((day) => ({ ended: TIME + day, pgn: habit(`p${day}`, 'Caro_Fan', day) })) });
  });
}

test('studies someone from chess.com and plays as they do', async ({ page }) => {
  await chessCom(page);
  // Somebody who has always played a move still tries something else now and then. Not in this test.
  await page.addInitScript(() => (Math.random = () => 0.5));
  await page.goto('/');
  await page.getByRole('link', { name: 'Rematch someone from chess.com' }).click();
  const who = page.getByLabel('Player on chess.com');
  await who.fill('nobody_there');
  await who.press('Enter');
  await expect(page.getByText('chess.com has no player called “nobody_there”.')).toBeVisible();
  await page.getByRole('link', { name: 'Someone else' }).click();

  await who.fill('Caro_Fan');
  await page.getByRole('button', { name: 'Look at their games' }).click();
  await expect(page.getByRole('heading', { name: 'Caro_Fan' })).toBeVisible();
  await expect(page.locator('.rival-facts')).toContainText('655');
  await expect(page.locator('.rival-openings')).toContainText('Caro-Kann');
  await expect(page.locator('.rival-openings')).toContainText('8×');

  // A move from their games shows on the board while it is pointed at.
  await expect(page.getByText('Early queen')).toBeVisible();
  await page.locator('.traits').getByRole('button', { name: 'Qa5+' }).first().hover();
  await expect.poll(() => pieceOn(page, 'a5')).toBe('black queen');
  await expect(page.locator('.preview-line [aria-current]')).toHaveText('Qa5+');
  await page.getByRole('heading', { name: 'Caro_Fan' }).hover();

  // On a phone the opening that was tapped goes with the board, and the way into the game stays in sight.
  const start = page.getByRole('button', { name: 'Start the rematch' });
  await page.setViewportSize({ width: 750, height: 340 });
  await expectReadable(start);
  await page.setViewportSize({ width: 390, height: 664 });
  await expectReadable(start);
  await page.locator('.rival-openings button').first().click();
  await expectReadable(page.locator('.preview .board'));
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.getByRole('radio', { name: 'White' }).check({ force: true });
  await start.click();
  await expect(page.locator('.player').first()).toContainText('Caro_Fan');
  await clickMove(page, 'e2e4');
  await expectMoves(page, ['e4', 'c6']);
  await clickMove(page, 'd2d4');
  await expect.poll(async () => (await moves(page)).length).toBe(4);

  // The study is kept: the next visit needs nothing from chess.com.
  await page.unrouteAll();
  await page.route('**/api/chesscom/**', (route) => route.abort());
  await page.goto('/rivals/caro_fan');
  await expect(page.locator('.rival-openings')).toContainText('Caro-Kann');
});

test('plays on from a reviewed position against Maia', async ({ page }) => {
  await page.goto('/games');
  await page.getByLabel('PGN', { exact: true }).fill(chessComGame('learner_p', 'rival_p'));
  await page.getByRole('button', { name: 'Add and analyse' }).click();
  await expect(page).toHaveURL(/\/review\/.+/);
  const me = page.getByRole('button', { name: 'learner_p' });
  await me.click();
  await page.getByText('Moves', { exact: true }).click();
  await page.locator('.moves button', { hasText: 'Nf6' }).click();
  await page.getByRole('button', { name: 'Play on', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('You have White.');
  await page.getByRole('dialog').getByRole('button', { name: /^Maia/ }).click();

  await expect(page.locator('.player').first()).toContainText('Maia');
  await expect.poll(() => pieceOn(page, 'h5')).toBe('white queen');
  // This time the mate is not missed.
  await clickMove(page, 'h5f7');
  await expect(page.getByText('Checkmate').first()).toBeVisible();
});
