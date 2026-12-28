import { readFileSync } from 'node:fs';
import { fenAfter } from '../../src/chess/core.ts';
import type { Puzzle } from '../../src/practice/patterns.ts';
import { reviewedGame } from '../reviewed.ts';
import { expect, test, type Page } from './app.ts';
import { clickMove, dragMove, expectReadable, fenOnBoard, pieceOn } from './board.ts';

type Moment = { ply: number; kind: string; fen: string; played: string; line: string[]; mateIn: number | null };

/** A game that is analysed already, with the given moments to practise. */
async function addGame(page: Page, name: string, mistakes: Moment[]) {
  const headers = { origin: new URL(page.url()).origin };
  const { id } = (await page.request
    .post('/api/games', {
      headers,
      data: {
        source: 'imported', white: name, black: 'rival', result: '1-0', playedOn: '2026-12-20', opening: null, plies: 1,
        side: 'white', pgn: `[White "${name}"]\n[Black "rival"]\n\n1. e4 *`, identity: name,
      },
    })
    .then((r) => r.json())) as { id: string };
  const { review } = reviewedGame('e4', 'white') as { review: object };
  await page.request.put(`/api/games/${id}/review`, {
    headers,
    data: {
      review, strength: 9000, accuracy: { white: 50, black: 50 }, counts: { missedMates: 1, blunders: 0, misses: 0 },
      mistakes: mistakes.map((m) => ({ ...m, best: m.line[0] })),
    },
  });
}

/** Two rooks chase the king: one way takes two moves, and there are slower ones. */
const LADDER = { ply: 0, kind: 'missed-mate', fen: '7k/8/8/8/8/8/R7/1R4K1 w - - 0 1', played: 'g1g2', line: ['a2a7', 'h8g8', 'b1b8'], mateIn: 2 };
const LONG = { ply: 1, kind: 'missed-mate', fen: 'r1b5/pp2bQp1/8/q3kpN1/6n1/2PPB2P/PP3PP1/R4RK1 w - - 4 24', played: 'e3d4', line: ['e3f4', 'e5f4', 'f7e7', 'g4f2', 'f1f2', 'f4g3', 'g5e6', 'c8e6', 'f2f3'], mateIn: 5 };

test('accepts another checkmate, keeps what is done and leaves out what is too long', async ({ page }) => {
  await page.goto('/practice');
  await addGame(page, 'learner_mates', [LADDER, LONG]);
  await page.reload();

  // Five moves are too many until the user says otherwise.
  const deck = page.locator('.deck', { hasText: 'Missed checkmates' });
  await expect(deck).toContainText('1 to practise');
  await expect(page.getByText('One longer checkmate from your games is left out.')).toBeVisible();
  const limit = page.getByRole('radiogroup', { name: 'Longest checkmate' });
  await limit.getByText('5').click();
  await expect(deck).toContainText('2 to practise');
  await limit.getByText('1').click();
  await expect(deck).not.toContainText('to practise');
  await limit.getByText('3').click();
  await expect(deck).toContainText('1 to practise');

  // Rb6 cuts the king off, which is a move slower than the checkmate that was meant.
  await deck.click();
  await expect(page.getByText('You had checkmate in 2 and played Kg2')).toBeVisible();
  await clickMove(page, 'b1b6');
  await expect(page.getByText('That forces checkmate too, in 2 more moves.')).toBeVisible();
  await page.waitForTimeout(600);
  await dragMove(page, 'a2a7');
  await expect(page.getByText('That forces checkmate too, in 1 more move.')).toBeVisible();
  await page.waitForTimeout(600);
  await clickMove(page, 'b6b8');
  await expect(page.getByRole('heading', { name: 'Correct, that is checkmate too.' })).toBeVisible();
  await expect(page.locator('.exercise')).toContainText('There is also a quicker one, in 2 moves: Ra7 Kg8 Rb8#');
  await page.getByRole('button', { name: 'Show the other one' }).click();
  await expect(page.locator('.exercise h3')).toHaveText('The answer is Ra7.');
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { name: '1 of 1 solved' })).toBeVisible();
  await expect(page.locator('.finished')).toContainText('At the first try. Your own positions come back later');

  // It is not gone.
  await page.getByRole('link', { name: 'All practice' }).click();
  await expect(deck).toContainText('All done for now');
  await page.getByRole('link', { name: /Done before/ }).click();
  await page.reload();
  const tile = page.locator('.done-tile', { hasText: 'Checkmate in 2' });
  await expect(tile).toContainText('learner_mates vs rival');
  await expect(tile).toContainText('First try');
  await tile.click();
  await page.getByRole('button', { name: 'Hint' }).click();
  await expect(page.getByText('Look at the rook on a2.')).toBeVisible();
  await clickMove(page, 'a2a7');
  await expect(page.getByText('Right. Checkmate in 1 more move.')).toBeVisible();
  await page.waitForTimeout(600);
  await clickMove(page, 'b1b8');
  await expect(page.getByRole('heading', { name: 'Found it.' })).toBeVisible();
  await page.getByRole('button', { name: 'Again' }).click();
  await expect(page.getByRole('heading', { name: 'White to move' })).toBeVisible();
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(tile).toContainText('Not at the first try, done 2 times');
  // Playing it again for fun does not bring it back earlier.
  await page.goto('/practice');
  await expect(deck).toContainText('All done for now');
});

/** A rook goes to the last row, and it is checkmate. The king stands somewhere else each time. */
const BACK = (king: string, ply: number): Moment => ({ ply, kind: 'missed-mate', fen: `6k1/5ppp/8/8/8/8/8/${king} w - - 0 1`, played: 'a1a2', line: ['a1a8'], mateIn: 1 });

test('a mistake is done once the right move is found, and in hardcore only at the first try', async ({ page }) => {
  const deck = page.locator('.deck', { hasText: 'Missed checkmates' });
  const title = page.locator('.exercise h3');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const find = async (slip = false) => {
    await expect(button('Hint')).toBeEnabled();
    if (slip) {
      await clickMove(page, 'a1a2');
      await expect(page.locator('.verdict')).toContainText('is what you played in the game');
      await page.waitForTimeout(600);
    }
    await clickMove(page, 'a1a8');
  };
  await page.goto('/practice');
  await addGame(page, 'learner_late', [BACK('R5K1', 0), BACK('R6K', 20), BACK('R4K2', 40)]);
  await page.reload();
  await expect(deck).toContainText('3 to practise');
  await deck.click();

  // Not at once, but found.
  await find(true);
  await expect(title).toHaveText('Found it.');
  await expect(page.getByText('stays in the deck')).toBeHidden();
  await button('Next').click();
  // The second hint is the move itself.
  await button('Hint').click();
  await button('Another hint').click();
  // Pointed at, it is shown on the board, and from there it can be played at once.
  await page.locator('.verdict .move-link').hover();
  await expect.poll(() => pieceOn(page, 'a8')).toBe('white rook');
  await clickMove(page, 'a1a8');
  await expect(title).toHaveText('That is the move.');
  await expect(page.getByText('You have seen the answer, so this one stays in the deck.')).toBeVisible();
  await button('Next').click();
  await button('Skip').or(button('Finish')).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('1 of 3 solved');
  await expect(page.locator('.finished')).toContainText('The ones you missed stay in the deck until you solve them.');
  const boxes = async () => ((await page.request.get('/api/mistakes').then((r) => r.json())) as { box: number }[]).map(({ box }) => box).sort();
  expect(await boxes()).toEqual([0, 0, 1]);

  // Both are found when they come up once more, and that counts as well.
  await button('The 2 I missed').click();
  await find();
  await expect(title).toHaveText('Yes, that is it.');
  await button('Next').click();
  await find(true);
  await expect(title).toHaveText('Found it.');
  await button('Finish').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 of 2 solved');
  await expect(page.locator('.finished')).toContainText('1 of them at the first try.');
  await page.getByRole('link', { name: 'All practice' }).click();
  await expect(deck).toContainText('All done for now');

  // From now on the first try has to be right.
  const hardcore = page.getByRole('switch', { name: 'Hardcore' });
  await expect(hardcore).not.toBeChecked();
  await page.locator('.hardcore label').click();
  await expect(hardcore).toBeChecked();
  await addGame(page, 'learner_hard', [BACK('R1K5', 0), BACK('R2K4', 20)]);
  await page.reload();
  await expect(hardcore).toBeChecked();
  await expect(deck).toContainText('2 to practise');
  await deck.click();
  await expect(page.getByLabel('Hardcore: only the first try counts')).toBeVisible();
  await expect(button('Hint')).toBeEnabled();
  await clickMove(page, 'a1a2');
  await expect(page.getByText('This one stays in the deck, but find it all the same.')).toBeVisible();
  await page.waitForTimeout(600);
  await clickMove(page, 'a1a8');
  await expect(title).toHaveText('Found it.');
  await expect(page.getByText('Only the first try counts, without a hint, so this one stays in the deck.')).toBeVisible();
  await button('Next').click();
  await expect(page.locator('.session-dots i').first()).toHaveClass('wrong');
  await button('Finish').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('0 of 2 at the first try');
  // The first one is not a first try any more. The other one was skipped, so it still is.
  await button('The 2 I missed').click();
  for (const next of ['Next', 'Finish']) {
    await find();
    await expect(title).toHaveText('Yes, that is it.');
    await button(next).click();
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 of 2 at the first try');
  await page.getByRole('link', { name: 'All practice' }).click();
  await expect(deck).toContainText('1 to practise');

  // Without hardcore it is found wherever it is played, also among those that were done before.
  await page.locator('.hardcore label').click();
  await expect(hardcore).not.toBeChecked();
  await page.getByRole('link', { name: /Done before/ }).click();
  await page.locator('.done-tile', { hasText: 'learner_hard' }).last().click();
  await find(true);
  await expect(title).toHaveText('Found it.');
  await page.goto('/practice');
  await expect(deck).toContainText('All done for now');
});

test('shows what is wrong when a page breaks, and the others go on', async ({ page }) => {
  await page.goto('/practice');
  await addGame(page, 'learner_broken', [LADDER]);
  const [{ id }] = (await page.request.get('/api/games').then((r) => r.json())) as [{ id: string }];
  // An analysis of nothing, which no page can show.
  await page.request.put(`/api/games/${id}/review`, {
    headers: { origin: new URL(page.url()).origin },
    data: { review: { positions: [], moves: [], accuracy: null }, strength: 9000, accuracy: { white: 50, black: 50 }, counts: { missedMates: 0, blunders: 0, misses: 0 }, mistakes: [] },
  });
  await page.goto(`/review/${id}?ply=1`);
  await expect(page.getByRole('alert')).toContainText('Something went wrong here');
  await page.getByRole('link', { name: 'Practice' }).click();
  await expect(page.getByRole('heading', { name: 'Practice', exact: true })).toBeVisible();
});

test('goes on with a deck after a look at the game', async ({ page }) => {
  await page.goto('/practice');
  await addGame(page, 'learner_deck', [LADDER, { ...LADDER, ply: 1, fen: '7k/8/8/8/8/8/R7/1R5K w - - 0 1' }]);
  await page.reload();
  await page.locator('.deck', { hasText: 'Missed checkmates' }).click();
  await page.getByRole('button', { name: 'Show me' }).click();
  await page.getByRole('link', { name: 'See it in the game' }).click();
  await expect(page).toHaveURL(/\/review\//);
  await page.goBack();
  // Solved, as it was left, and the next one is still to come.
  await expect(page.locator('.exercise h3')).toHaveText(/^The answer is /);
  await expect(page.locator('.session-dots i').first()).toHaveClass('now');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'White to move' })).toBeVisible();
});

test('remembers solved patterns and goes back and forth between them', async ({ page }) => {
  await page.goto('/practice/mateIn1');
  for (let i = 0; i < 2; i++) {
    await page.waitForTimeout(900);
    await page.getByRole('button', { name: 'Show me' }).click();
    if (i) {
      // What else there was can be tried right here, and the session goes on where it was.
      await page.getByRole('button', { name: 'Try other moves' }).click();
      await expect(page.locator('.review-head')).toContainText('Try other moves');
      await expect(page.locator('.moves')).toContainText('#');
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('.told .card')).toContainText('It is checkmate.');
      await page.keyboard.press('Escape');
      await expect(page.locator('.session-dots i').nth(1)).toHaveClass('now');
    }
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.locator('.session-dots i').nth(2)).toHaveClass('now');
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(page.locator('.session-dots i').nth(1)).toHaveClass('now');

  await page.goto('/practice/done?show=patterns');
  const tiles = page.locator('.done-tile', { hasText: 'Checkmate in 1' });
  await expect(tiles).toHaveCount(2);
  await expect(tiles.first()).toContainText('You looked it up');
  await page.getByRole('link', { name: /Go through all/ }).click();
  await expect(page.locator('.place')).toHaveText(/^1 of \d+$/);
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.locator('.place')).toHaveText(/^2 of \d+$/);
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(page.locator('.place')).toHaveText(/^1 of \d+$/);
});

test('a puzzle that was found with a hint is solved, and one that was shown is not', async ({ page }) => {
  const puzzles = (JSON.parse(readFileSync('src/data/puzzles.json', 'utf8')) as Record<string, Puzzle[]>)['mateIn1']!;
  const pieces = (fen: string) => fen.split(' ')[0]!;
  const deck = page.locator('.deck.patterns, .patterns .deck', { hasText: 'Checkmate in 1' });
  const solved = async () => Number(/(\d+) of 90 solved/.exec(await deck.innerText())![1]);
  const hint = page.getByRole('button', { name: /[Hh]int/ });
  await page.goto('/practice');
  const before = await solved();
  await deck.click();
  for (const hints of [1, 2]) {
    await expect(hint).toBeEnabled();
    const here = pieces(await fenOnBoard(page));
    const [, , moves] = puzzles.find(([, fen, moves]) => pieces(fenAfter(fen, moves.split(' ').slice(0, 1))) === here)!;
    for (let i = 0; i < hints; i++) await hint.click();
    await clickMove(page, moves.split(' ')[1]!);
    await expect(page.locator('.exercise h3')).toHaveText(hints === 1 ? 'Found it.' : 'That is the move.');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await page.goto('/practice');
  expect(await solved()).toBe(before + 1);
});

test('has new exercises in the morning, on a page that was left open over night', async ({ page }) => {
  // A day far away, so that nothing done here on a real one is newer.
  await page.clock.install({ time: new Date('2031-05-01T21:00:00') });
  await page.goto('/practice');
  await page.evaluate(() => localStorage.setItem('tabiya-today', JSON.stringify({ day: '2031-05-01', index: 1, results: [true], cards: [{}] })));
  await page.reload();
  await expect(page.locator('.today')).toContainText('Done for today');
  await page.clock.setSystemTime(new Date('2031-05-02T07:30:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('.today')).toContainText('Today’s ten');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 560 }, hasTouch: true, isMobile: true });

  test('a task can be read under the board, wherever the one before was read to', async ({ page }) => {
    await page.goto('/practice');
    await addGame(page, 'learner_down', [BACK('R5K1', 0), BACK('R6K', 20)]);
    await page.reload();
    await page.locator('.deck', { hasText: 'Missed checkmates' }).tap();
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const board = page.locator('.table .board');
    const task = page.locator('.exercise .task');
    const answer = page.locator('.exercise h3');
    await expectReadable(task);
    await button('Show me').tap();
    await expect(answer).toContainText('The answer is');
    await expectReadable(answer);
    // The board and the way on stay where they are while the words go by.
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await expectReadable(answer, false);
    await expectReadable(board);
    await button('Next').tap();
    await expect(button('Hint')).toBeEnabled();
    await expectReadable(task);
    await expectReadable(board);
  });
});
