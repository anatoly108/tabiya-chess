import type { CoachRequest } from '../../shared/types.ts';
import { MISTAKES } from '../reviewed.ts';
import { expect, test } from './app.ts';
import { openPosition, pieceOn } from './board.ts';
import { connect } from './chatgpt.ts';
import { addReviewed } from './library.ts';

const SCHOLAR = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';

test('answers with facts from the engine and shows its moves on the board', async ({ page }) => {
  const asked: CoachRequest[] = [];
  await connect(page, 'Play Qxf7# at once. The bishop on c4 guards the queen.\nRemember: f7 is weak early on.', asked);
  await openPosition(page, SCHOLAR);
  await page.getByRole('button', { name: 'Coach', exact: true }).click();
  await page.getByLabel('Your question').fill('What should I do?');
  await page.getByLabel('Your question').press('Enter');
  const link = page.getByRole('button', { name: 'Qxf7#' });
  await expect(link).toBeVisible();
  await expect(page.locator('.remember')).toContainText('f7 is weak early on.');

  const [first] = asked;
  expect(first!.messages[0]!.text).toContain('Best move: Qxf7#');
  expect(first!.messages[0]!.text).toContain('My question: What should I do?');

  await link.hover();
  await expect(page.locator('piece.queen.white')).toHaveCount(1);
  await expect(page.locator('cg-board square.check:visible')).toHaveCount(1);
  await page.locator('.asked').hover();
  await expect(page.locator('cg-board square.check:visible')).toHaveCount(0);

  await page.getByLabel('Your question').fill('And why not Nf3?');
  await page.getByRole('button', { name: 'Send question' }).click();
  await expect(page.locator('.answer')).toHaveCount(2);
  expect(asked[1]!.messages).toHaveLength(3);
});

test('keeps a move on the board that is pointed at while the answer is written to its end', async ({ page }) => {
  await connect(page, '', []);
  // An answer goes on when the test says so.
  await page.addInitScript(() => {
    const { fetch } = window;
    const answers: ReadableStreamDefaultController[] = [];
    window.fetch = (...asked) => (asked[0] === '/api/coach/ask' ? Promise.resolve(new Response(new ReadableStream({ start: (answer) => void answers.push(answer) }))) : fetch(...asked));
    Object.assign(window, {
      say(event: { type: string }) {
        answers[0]?.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
        return !!(event.type === 'done' ? answers.pop() : answers[0]);
      },
    });
  });
  const send = (event: { type: string; text?: string }) => page.waitForFunction((event) => (window as unknown as { say: (event: unknown) => boolean }).say(event), event);
  const say = (text: string) => send({ type: 'delta', text });
  const end = () => send({ type: 'done' });
  const LONG = 'The queen and the bishop both look at the pawn on f7, which only the king protects. '.repeat(12);
  await openPosition(page, SCHOLAR);
  await page.getByRole('button', { name: 'Coach', exact: true }).click();
  await page.getByRole('button', { name: 'What is a good plan from here?' }).click();
  await say(LONG);
  await end();
  await page.getByPlaceholder('Ask a follow-up').fill('Can I do that now?');
  await page.keyboard.press('Enter');
  await say('Yes, play Qxf7#');
  const move = page.locator('.answer').getByRole('button', { name: 'Qxf7#' });
  await move.hover();
  await expect.poll(() => pieceOn(page, 'f7')).toBe('white queen');

  // There is room above it to go along with the answer, but the mouse is there. In the end the answer is no other one either.
  const { y } = (await move.boundingBox())!;
  await say(` at once. ${LONG}`);
  await end();
  await expect(page.getByPlaceholder('Ask a follow-up')).toBeVisible();
  await page.waitForTimeout(600);
  expect((await move.boundingBox())!.y).toBeCloseTo(y, 0);
  expect(await pieceOn(page, 'f7')).toBe('white queen');

  // What is asked next comes into sight all the same.
  await page.getByPlaceholder('Ask a follow-up').fill('And then?');
  await page.keyboard.press('Enter');
  await say('That is checkmate.');
  await expect(page.locator('.asked').last()).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.answer').last()).toBeInViewport({ ratio: 1 });
  await expect.poll(() => pieceOn(page, 'f7')).toBe('black pawn');
});

test('offers to connect an account where there is none', async ({ page }) => {
  // By the time the coach is opened, the page knows that already.
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Continue with ChatGPT' })).toBeVisible();
  await page.getByRole('link', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await page.getByRole('button', { name: 'Coach', exact: true }).click();
  await expect(page.getByText('Ask why, in your own words')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with ChatGPT' })).toBeVisible();
});

test('explains a used-up limit', async ({ page }) => {
  await connect(page, '', [], 'limit');
  await openPosition(page, SCHOLAR);
  await page.getByRole('button', { name: 'Coach', exact: true }).click();
  await page.getByRole('button', { name: 'What is a good plan from here?' }).click();
  await expect(page.getByRole('alert')).toContainText('usage limit');
  await expect(page.getByRole('link', { name: 'Manage usage' })).toHaveAttribute('href', 'https://chatgpt.com/settings/usage');
});

test('lets the user pick the model and the effort', async ({ page }) => {
  const chosen = await connect(page, '', []);
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'High' }).check();
  await page.getByRole('radio', { name: /Quick Answers fast/ }).check();
  await expect.poll(() => chosen).toEqual([
    { model: 'deep', effort: 'high' },
    { model: 'quick', effort: 'low' },
  ]);
});

test('confirms the connection once', async ({ page }) => {
  await connect(page, '', []);
  await page.goto('/settings?chatgpt=connected');
  await expect(page.getByRole('heading', { name: 'You’re using your ChatGPT plan' })).toBeVisible();
  await expect(page).toHaveURL('/settings');
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.goto('/settings?chatgpt=connected');
  await expect(page.getByText('ChatGPT connected')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('keeps a question that got no answer, and asks the same one again', async ({ page }) => {
  const asked: CoachRequest[] = [];
  await connect(page, '', asked, 'unavailable');
  await openPosition(page, SCHOLAR);
  await page.getByRole('button', { name: 'Coach', exact: true }).click();
  await page.getByLabel('Your question').fill('Is my queen safe?');
  await page.getByLabel('Your question').press('Enter');
  await expect(page.locator('.asked')).toHaveText('Is my queen safe?');
  // Stockfish looks at the position first, and that takes a while on a computer with much to do.
  await page.getByRole('button', { name: 'Try again' }).click({ timeout: 30_000 });
  await expect.poll(() => asked.length).toBe(2);
  expect(asked[1]!.messages[0]!.text).toContain('My question: Is my queen safe?');
});

test('has the moves of a follow-up on the board as well, and shows why one of them is not allowed', async ({ page, app }) => {
  const [id] = await addReviewed(app, [MISTAKES.mate()]);
  await connect(page, ['4.Qxf7# was checkmate. After 4.d3 Nxh5 the queen is gone.', 'It cannot. 4...Kxf7 is not allowed, because your bishop on c4 guards f7.\nRemember: a guarded queen can stand next to the king.'], []);
  await page.goto(`/review/${id}?ply=7`);
  await page.getByRole('button', { name: 'Why?' }).click();
  const answers = page.locator('.answer');
  await expect(answers.locator('.move-link')).toHaveText(['4.Qxf7#', '4.d3', 'Nxh5']);
  const box = page.getByLabel('Your question');
  await box.fill('but after 4.Qxf7+ the king just takes my queen?');
  await box.press('Enter');
  await expect(answers).toHaveCount(2);
  const taken = page.locator('.asked').last().getByRole('button', { name: '4.Qxf7+' });
  await expect(taken).toBeVisible();

  // It makes sense only after the move that both of them were talking about, which was not played.
  const king = answers.last().getByRole('button', { name: '4...Kxf7' });
  await king.hover();
  await expect.poll(() => pieceOn(page, 'f7')).toBe('white queen');
  expect(await pieceOn(page, 'e8')).toBe('black king');
  await expect(page.locator('.cg-shapes line')).toHaveCount(2);
  await king.click();
  await expect(page.locator('.variation')).toHaveCount(0);
  await taken.click();
  await expect(page.locator('.variation')).toContainText('4.Qxf7#');
});

test('leaves the question in sight when the answer is long, also in a low window', async ({ page, app }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const [id] = await addReviewed(app, [MISTAKES.mate()]);
  await connect(page, `${'The queen and the bishop both look at the pawn on f7, which only the king protects. '.repeat(20)}\nRemember: look for checks first.`, []);
  await page.goto(`/review/${id}?ply=7`);
  await page.getByRole('button', { name: 'Why?' }).click();
  await expect(page.locator('.remember')).toContainText('Look for checks first');
  await expect(page.locator('.asked')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.remember')).not.toBeInViewport();

  // The way through the game makes room for the answer, and comes back with the moves.
  await expect(page.locator('.graph')).toBeHidden();
  await page.getByText('Moves', { exact: true }).click();
  await expect(page.locator('.graph')).toBeVisible();
});

test('plays the moves of a long answer in a review without covering or losing it', async ({ page }) => {
  await connect(page, `${'The queen and the bishop both look at the pawn on f7, which only the king protects. '.repeat(14)}\n4.Qxf7# ends the game. The move played, 4.Nf3 Nxh5, loses the queen.`, []);
  await page.goto('/games');
  await page.getByLabel('PGN', { exact: true }).fill('[White "learner_three"]\n[Black "rival_d"]\n[Result "*"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Nf3 Nxh5 *');
  await page.getByRole('button', { name: 'Add and analyse' }).click();
  await expect(page.locator('.graph')).toBeVisible({ timeout: 60_000 });
  await page.getByText('Moves', { exact: true }).click();
  await page.locator('.moves button', { hasText: 'Nf3' }).click();
  await page.getByRole('button', { name: 'Why?' }).click();
  await expect(page.locator('.answer')).toContainText('loses the queen');
  // It is read from the beginning, and nothing covers its end.
  await expect(page.locator('.asked')).toBeInViewport({ ratio: 1 });
  await page.locator('.panel-scroll').evaluate((panel) => panel.scrollTo(0, panel.scrollHeight));
  const [answer, input] = await Promise.all([page.locator('.answer').boundingBox(), page.locator('.coach-input').boundingBox()]);
  expect(answer!.y + answer!.height).toBeLessThanOrEqual(input!.y);

  await page.locator('.answer').getByRole('button', { name: '4.Qxf7#' }).click();
  await expect(page.locator('.variation')).toContainText('4.Qxf7#');
  await expect(page.locator('.answer')).toContainText('loses the queen');
  await page.locator('.answer').getByRole('button', { name: 'Nxh5' }).click();
  await expect(page.locator('.variation')).toHaveCount(0);
  await expect(page.locator('piece.queen.white')).toHaveCount(0);
});
