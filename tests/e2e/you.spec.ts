import type { CoachRequest, StoredGame } from '../../shared/types.ts';
import { importPgn } from '../../src/chess/pgn.ts';
import type { Review } from '../../src/review/analyse.ts';
import { reviewUpdate } from '../../src/review/summary.ts';
import { MISTAKES } from '../reviewed.ts';
import { expect, test } from './app.ts';
import { clickMove, dragMove, pieceOn } from './board.ts';
import { connect } from './chatgpt.ts';

/** Puts games in the library that have been analysed already, and says under which ids. */
async function addReviewed(app: string, games: StoredGame[]): Promise<string[]> {
  const headers = { origin: app, 'content-type': 'application/json' };
  const ids: string[] = [];
  for (const { id: identity, source, white, black, result, playedOn, opening, plies, side, pgn, review } of games) {
    const body = JSON.stringify({ source, white, black, result, playedOn, opening, plies, side, pgn, identity });
    const { id } = (await fetch(`${app}/api/games`, { method: 'POST', headers, body }).then((r) => r.json())) as { id: string };
    const update = reviewUpdate(importPgn(pgn).games[0]!.line, review as Review, side);
    const saved = await fetch(`${app}/api/games/${id}/review`, { method: 'PUT', headers, body: JSON.stringify(update) });
    expect(saved.ok).toBe(true);
    ids.push(id);
  }
  return ids;
}

const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}`;
const GAMES = [
  MISTAKES.hang({ day: day(1), opponent: 'first', opening: 'Philidor Defense', rating: 580 }),
  MISTAKES.hang({ day: day(2), opponent: 'second', opening: 'Philidor Defense', result: '0-1', rating: 570 }),
  MISTAKES.left({ day: day(3), opponent: 'third', rating: 590 }),
  MISTAKES.mated({ day: day(4), opponent: 'fourth', rating: 585 }),
  MISTAKES.hang({ day: day(5), opponent: 'fifth', rating: 600 }),
  MISTAKES.mate({ day: day(6), opponent: 'sixth', rating: 610 }),
  MISTAKES.other({ day: day(7), opponent: 'seventh', rating: 620 }),
  MISTAKES.left({ day: day(8), opponent: 'eighth', rating: 635 }),
];

test('says what costs the most, with moments to point at and a way into each game', async ({ page, app }) => {
  await addReviewed(app, GAMES);
  await page.goto('/practice');
  const entry = page.getByRole('link', { name: /Your chess/ });
  await expect(entry).toContainText('Work on this first: pieces left to be taken');
  await entry.click();
  await expect(page.getByText('From your last 8 games')).toBeVisible();
  await expect(page.locator('.numbers')).toContainText('635');
  await expect(page.locator('.numbers')).toContainText('55 up since 1 December');
  await expect(page.locator('.rail-link[aria-current]')).toHaveText('Practice');

  // The most expensive one is open already.
  const causes = page.locator('.cost-list button');
  await expect(causes.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(causes.first()).toContainText('Work on this first');
  const detail = page.locator('.cause');
  await expect(detail).toContainText('5 times in 8 games. 3 times the piece had just moved there, twice it already stood there.');
  await expect(detail).toContainText('Getting better: twice in your last 4 games, 3 times in the 4 before.');
  // The same mistake in the same position is shown once, with the latest game it was made in.
  await expect(detail.locator('.tile')).toHaveCount(2);
  await expect(detail.locator('.tile').last()).toContainText('fifth, move 3');
  const tile = detail.locator('.tile').first();
  await expect(tile).toContainText('They could play bxc4');
  await expect(tile.locator('.played')).toHaveCount(0);
  await tile.hover();
  await expect(tile.locator('.played')).toHaveCount(1);

  await causes.filter({ hasText: 'Missed checkmates' }).click();
  await expect(detail.locator('h3')).toHaveText('Missed checkmates');
  await expect(detail.locator('.tile')).toHaveCount(1);
  await expect(detail.locator('.tile')).toContainText('There was Qxf7#, checkmate');
  await detail.locator('.tile').click();
  await expect(page).toHaveURL(/\/review\/.+\?ply=7$/);
  await expect(page.locator('.verdict-card h3')).toContainText('Missed checkmate');
  await page.goBack();

  // Every game is a dot. The keyboard gets to them as well as the mouse.
  const plot = page.locator('.plot-area');
  await expect(plot.locator('.dot')).toHaveCount(8);
  await plot.hover({ position: { x: 5, y: 40 } });
  await expect(page.locator('.tip')).toContainText('Won against first');
  await page.getByText('Rating', { exact: true }).last().click();
  await plot.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.tip')).toContainText('635');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.tip')).toContainText('Won against seventh');
  await page.keyboard.press('Enter');
  await expect(page.locator('.review-head')).toContainText('seventh');
});

test('finds the opponent’s answer from their side, then the better move', async ({ page, app }) => {
  await addReviewed(app, GAMES);
  await page.goto('/you');
  await page.getByRole('link', { name: 'Find their answer' }).click();
  await expect(page.locator('.session-dots i')).toHaveCount(2);

  // The bishop on c4 stayed where the pawn can take it.
  await expect(page.locator('.task')).toContainText('The board is turned round: you are eighth now. You had just played a3');
  await expect(page.locator('.board .cg-wrap')).toHaveClass(/orientation-black/);
  await expect(page.locator('.exercise .button').first()).toBeEnabled();
  await clickMove(page, 'g8f6');
  await expect(page.locator('.verdict')).toContainText('is not it');
  await page.waitForTimeout(600);
  await clickMove(page, 'b5c4');
  await expect(page.locator('.exercise h3')).toHaveText('Found it.');
  const better = page.locator('.remember');
  await expect(better).toContainText('Better was Bxb5. Before you move, ask: What did their last move attack?');
  await better.getByRole('button', { name: 'Bxb5' }).hover();
  await expect.poll(() => pieceOn(page, 'b5')).toBe('white bishop');
  await page.getByRole('button', { name: 'Next' }).click();

  await expect(page.locator('.task')).toContainText('You had just played Nxe5');
  await expect(page.locator('.exercise .button').first()).toBeEnabled();
  await dragMove(page, 'd6e5');
  await expect(page.locator('.exercise h3')).toHaveText('Yes, that is it.');
  await page.goto('/practice/done');
  await expect(page.locator('.done-tile').first()).toContainText('Their answer to Nxe5');
  await expect(page.locator('.done-tile').first()).toContainText('You vs fifth');

  // What was not found at the first try comes first the next time.
  await page.goto('/practice/answer-hang');
  await expect(page.locator('.task')).toContainText('you are eighth now');

  // The same moments from the user's own side.
  await page.goto('/you');
  await page.getByRole('link', { name: 'Find the better move' }).click();
  await expect(page.locator('.panel-head h1')).toHaveText('Pieces left to be taken');
  await expect(page.locator('.session-dots i')).toHaveCount(2);
  await expect(page.locator('.task')).toContainText('It went wrong. What is better?');
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'Your chess' })).toBeVisible();

  // An opening can be played from here, with help.
  await page.locator('.own-openings li', { hasText: 'Philidor Defense' }).getByRole('button', { name: 'Practise' }).click();
  await expect(page.locator('.lesson-about')).toContainText('Your idea');
  await expect(page.locator('.board .cg-wrap')).toHaveClass(/orientation-white/);
});

test('the coach makes a plan with exercises to open and moments to look at', async ({ page, app }) => {
  const ids = await addReviewed(app, GAMES);
  const moment = `game:${ids[4]!.slice(0, 8)}-4`;
  const asked: CoachRequest[] = [];
  await connect(
    page,
    `Look at what they can take before you move.\n- Do [Is it safe there?](/practice/see/safe) every day.\n- Look at [move 3 on 5 December](${moment}) again: your Nxe5 loses the knight to dxe5. Do not look at [this](https://example.com) or [that](game:00000000-9).\nRemember: what can they take?`,
    asked,
  );
  await page.goto('/you');
  await expect(page.locator('.coach')).toBeVisible();
  await page.getByRole('button', { name: 'What should I work on this week?' }).click();
  await expect(page.locator('.plan .remember')).toHaveText('What can they take?');

  const [first] = asked;
  expect(first!.instructions).toContain('what their own games have in common');
  const facts = first!.messages[0]!.text;
  expect(facts).toContain('Pieces left to be taken');
  expect(facts).toContain('/practice/answer-hang "Find their answer: pieces left to be taken": 2 of these moments');
  expect(facts).toContain(`${moment} 5 December, playing White, move 3, a game the student won. Played Nxe5. The opponent could answer dxe5. Takes back on e5 and comes out ahead: a knight for a pawn. Better was d4.`);
  expect(facts).toContain('My question: What should I work on this week?');

  // Only addresses from the page become links. The moment is on a small board, which plays it.
  await expect(page.locator('.plan .answer a')).toHaveText(['Is it safe there?', 'move 3 on 5 December']);
  const tile = page.locator('.plan .tile');
  await expect(tile).toHaveCount(1);
  await expect(tile).toContainText('fifth, move 3');
  await expect(tile.locator('.played')).toHaveCount(0);
  await page.getByRole('link', { name: 'move 3 on 5 December' }).hover();
  await expect(tile.locator('.played')).toHaveCount(1);
  // So do the moves in the text, each from the position it was played in.
  const standing = () => tile.locator('.mini-board i').count();
  await page.mouse.move(0, 0);
  await expect(tile.locator('.played')).toHaveCount(0);
  const answered = await standing();
  await page.locator('.plan').getByRole('button', { name: 'Nxe5' }).hover();
  await expect(tile.locator('.played')).toHaveCount(1);
  expect(await standing()).toBe(answered + 1);
  await page.locator('.plan').getByRole('button', { name: 'dxe5' }).hover();
  await expect.poll(standing).toBe(answered);
  await expect(tile.locator('.played')).toHaveCount(1);

  await page.getByRole('link', { name: 'Is it safe there?' }).last().click();
  await expect(page).toHaveURL(/\/practice\/see\/safe$/);
  await page.goBack();
  await page.getByLabel('Your question').fill('And after that?');
  await page.getByLabel('Your question').press('Enter');
  await expect(page.locator('.plan')).toHaveCount(2);
  expect(asked[1]!.messages.map(({ role }) => role)).toEqual(['user', 'assistant', 'user']);
  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(page.locator('.plan')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'What do I do well already?' })).toBeVisible();
});

test('without enough games it says what is missing', async ({ page, app }) => {
  await page.goto('/you');
  await expect(page.getByText('It needs at least 3 games you have played, and there are none yet.')).toBeVisible();
  // Without any game, every page that lives on them leads to a first one.
  for (const path of ['/review', '/you']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Play your first game' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Play a game' })).toHaveAttribute('href', '/');
  }
  await addReviewed(app, GAMES.slice(0, 1));
  await page.reload();
  await expect(page.getByText('and there is one so far.')).toBeVisible();
  await page.getByRole('link', { name: 'Your games' }).click();
  await expect(page.getByRole('heading', { name: 'Games', exact: true })).toBeVisible();
  // One game says nothing yet, so nothing leads there either.
  await expect(page.locator('.game-row')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'What they say about you' })).toHaveCount(0);
});
