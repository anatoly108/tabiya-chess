import { makeSquare, parseSquare } from 'chessops/util';
import { fenAfter, legalMoves, positionFromFen, sanOf } from '../../src/chess/core.ts';
import { exchange } from '../../src/chess/trades.ts';
import { covers, shortestRoute, winnable } from '../../src/practice/vision.ts';
import { expect, test, type Page } from './app.ts';
import { chessComGame, clickMove, clickSquare, fenOnBoard, pieceOn } from './board.ts';

const heading = (page: Page) => page.locator('.card.exercise h3');
const done = (page: Page) => page.getByRole('button', { name: /^(That is all|There is nothing to take|Nothing is in danger)$/ });
const next = (page: Page) => page.getByRole('button', { name: /^(Next|Finish)$/ });

/** The question is there once the opponent's last move has been played. */
async function asked(page: Page): Promise<string> {
  await expect(page.locator('.card.exercise .button').first()).toBeEnabled();
  return fenOnBoard(page);
}

test('what can I take: clicks on the board, reasons, and the missed ones again', async ({ page, app }) => {
  // One game of the user's own. Famous games make up for the rest.
  await fetch(`${app}/api/games`, {
    method: 'POST',
    headers: { origin: app },
    body: JSON.stringify({ source: 'imported', white: 'learner_v', black: 'rival_v', result: '0-1', playedOn: '2026.12.20', opening: null, plies: 18, side: 'white', pgn: chessComGame('learner_v', 'rival_v'), identity: 'vision' }),
  });
  await page.goto('/practice');
  await page.getByRole('link', { name: 'What can I take?' }).click();

  let own = 0;
  for (let round = 0; round < 10; round++) {
    const fen = await asked(page);
    const pos = positionFromFen(fen);
    const them = pos.turn === 'white' ? 'black' : 'white';
    const answer = winnable(pos, them)!;
    if (round === 0) {
      const safe = [...pos.board[them]].find((s) => pos.board.getRole(s) !== 'king' && !answer.includes(makeSquare(s)))!;
      await clickSquare(page, makeSquare(safe));
      await expect(page.locator('.verdict')).toContainText('No. ');
      await clickSquare(page, makeSquare(pos.board.kingOf(them)!));
      await expect(page.locator('.verdict')).toHaveText('A king is never taken.');
      await clickSquare(page, makeSquare(pos.board.kingOf(pos.turn)!));
      await expect(page.locator('.verdict')).toHaveText('Click a piece of theirs.');
    }
    for (const square of answer) {
      await clickSquare(page, square);
      await expect(page.locator('.verdict')).toContainText('Yes. ');
      await expect(page.locator('.board square.look-chance')).toHaveCount(answer.indexOf(square) + 1);
    }
    // Enter ends the round once something is marked, and stays there for the reasons.
    if (!answer.length && round) {
      await page.keyboard.press('Enter');
      await expect(done(page)).toHaveText('There is nothing to take');
    }
    if (round % 2 && answer.length) await page.keyboard.press('Enter');
    else await done(page).click();
    await expect(heading(page)).toHaveText(round === 0 ? /^(You found|There was)/ : answer.length ? /^Right, that is/ : 'Right, there is nothing to take.');
    if (answer.length) await expect(page.locator('.look-rows li').first()).toContainText(' on ');
    const link = page.getByRole('link', { name: 'See it in the game' });
    if (await link.count()) {
      own++;
      await expect(link).toHaveAttribute('href', /^\/review\/.+\?ply=\d+$/);
    }
    if (round === 1) {
      // Now the board tells what is going on anywhere.
      const king = makeSquare(pos.board.kingOf(pos.turn)!);
      const { x, y } = (await page.locator('.board cg-container').boundingBox())!;
      await page.mouse.move(x + 5, y + 5);
      await clickSquare(page, king);
      await expect(page.locator('.look-text h3')).toContainText('Your king');
    }
    await page.keyboard.press('Enter');
  }
  expect(own).toBeGreaterThan(0);

  await expect(page.getByRole('heading', { name: '9 of 10' })).toBeVisible();
  await page.getByRole('button', { name: 'The one I missed' }).click();
  for (const square of winnable(positionFromFen(await asked(page)), (await fenOnBoard(page)).includes(' w ') ? 'black' : 'white')!) await clickSquare(page, square);
  await done(page).click();
  await next(page).click();
  await expect(page.getByRole('heading', { name: '1 of 1' })).toBeVisible();
  await page.getByRole('link', { name: 'All practice' }).click();
  await expect(page.getByRole('link', { name: 'What can I take?' })).toContainText('Best: 9 of 10');
});

test('is it safe there, and what is in danger', async ({ page }) => {
  await page.goto('/practice/see/safe');
  for (let round = 0; round < 3; round++) {
    const fen = await asked(page);
    const name = await page.locator('.task .move-link').innerText();
    const { uci } = legalMoves(positionFromFen(fen)).find((m) => m.san === name)!;
    const to = uci.slice(2, 4);
    const after = positionFromFen(fenAfter(fen, [uci]));
    const safe = !exchange(after, parseSquare(to)!, after.turn);
    // The first answer is wrong on purpose.
    const answer = round ? safe : !safe;
    if (round === 1) await page.keyboard.press(answer ? 'ArrowLeft' : 'ArrowRight');
    else await page.getByRole('button', { name: answer ? 'Safe' : 'Not safe', exact: true }).click();
    await expect(heading(page)).toHaveText(`${round ? 'Right, it' : 'It'} is ${safe ? '' : 'not '}safe there.`);
    // The move is on the board now, with what looks at it.
    await expect.poll(() => pieceOn(page, to)).toBe(await pieceNamed(fen, uci));
    await expect(page.locator(`.board square.look-${safe ? 'out' : 'danger'}`)).toHaveCount(1);
    await next(page).click();
  }
  await expect(page.locator('.session-dots .wrong')).toHaveCount(1);
  await expect(page.locator('.session-dots .right')).toHaveCount(2);

  await page.goto('/practice/see/danger');
  const pos = positionFromFen(await asked(page));
  const lost = winnable(pos, pos.turn)!;
  for (const square of lost) await clickSquare(page, square);
  // Enter is only for a round in which something has been marked.
  if (lost.length) await page.keyboard.press('Enter');
  else await done(page).click();
  await expect(heading(page)).toHaveText(/^Right, (that is|nothing is in danger)/);
});

const pieceNamed = async (fen: string, uci: string) => {
  const { color, role } = positionFromFen(fen).board.get(parseSquare(uci.slice(0, 2))!)!;
  return `${color} ${role}`;
};

test('take it or leave it: the answer plays itself, and the pieces go back', async ({ page }) => {
  await page.goto('/practice');
  await page.getByRole('link', { name: 'Take it or leave it?' }).click();
  for (let round = 0; round < 4; round++) {
    const fen = await asked(page);
    const square = await page.locator('.board square.look-goal').evaluate((e) => (e as HTMLElement & { cgKey: string }).cgKey);
    await expect(page.locator('.task')).toContainText(`on ${square} looks free. Would you take it?`);
    await page.keyboard.press(round % 2 ? 'ArrowLeft' : 'ArrowRight');
    await expect(heading(page)).toHaveText(round % 2 ? /^(Right, take it|Better leave it)\.$/ : /^(Right, leave it|You could take it)\.$/);
    const free = /take it\.$/.test(await heading(page).innerText());
    // The capture is shown, with what they answer when there is something to it.
    await expect.poll(() => fenOnBoard(page)).not.toBe(fen);
    expect(await pieceOn(page, square)).not.toBeNull();
    await expect(page.locator('.look-rows li').first()).toContainText(' ');
    if (!free) await expect(page.locator('.look-rows li').nth(1)).toContainText(/^But (after )?\S+/);
    // Enter goes on, also after a click on something that is only there to be shown.
    await page.getByRole('button', { name: 'Play it' }).last().click();
    await page.keyboard.press('Enter');
    await expect(heading(page)).toHaveCount(0);
  }
  await expect(page.locator('.session-dots i.right, .session-dots i.wrong')).toHaveCount(4);
});

test('every check: the pieces go back by themselves', async ({ page }) => {
  await page.goto('/practice/see/checks');
  const fen = await asked(page);
  const moves = legalMoves(positionFromFen(fen));
  const checks = moves.filter(({ san }) => /[+#]$/.test(san));
  const other = moves.find(({ san }) => !/[+#]$|O-O/.test(san))!;

  await clickMove(page, other.uci);
  await expect(page.locator('.verdict')).toContainText(`${other.san} is not a check.`);
  await expect.poll(() => pieceOn(page, other.uci.slice(0, 2))).toBe(await pieceNamed(fen, other.uci));
  for (const { uci, san } of checks) {
    await expect.poll(() => fenOnBoard(page)).toBe(fen);
    await clickMove(page, uci);
    await expect(page.locator('.verdict')).toContainText(`${san} is one.`);
  }
  await page.getByRole('button', { name: 'That is all' }).click();
  // The first try was not a check, and that is said too.
  await expect(heading(page)).toHaveText(`You found ${checks.length === 1 ? 'it' : 'all of them'}, but not only checks.`);
  await expect(page.locator('.look-rows li')).toHaveCount(checks.length);
  await expect(page.locator('.look-rows li').first()).toContainText(sanOf(fen, checks[0]!.uci));
  // Pointing at a move in the text plays it on the board.
  await page.locator('.look-rows .move-link').first().hover();
  await expect.poll(() => pieceOn(page, checks[0]!.uci.slice(0, 2))).toBeNull();
});

test('the knight finds a way, and comes back from squares where it would be taken', async ({ page }) => {
  await page.goto('/practice/see/knight');
  for (let round = 0; round < 2; round++) {
    const fen = await asked(page);
    const { board } = positionFromFen(fen);
    const from = [...board.white.intersect(board.knight)][0]!;
    const goal = await page.locator('.board square.look-goal').evaluate((e) => (e as HTMLElement & { cgKey: string }).cgKey);
    const closed = legalMoves(positionFromFen(fen)).find(({ uci }) => uci.startsWith(makeSquare(from)) && covers(fen, uci.slice(2, 4)).length);
    if (round === 0 && closed) {
      await clickMove(page, closed.uci);
      await expect(page.locator('.verdict')).toContainText('would take it.');
      await expect.poll(() => pieceOn(page, makeSquare(from))).toBe('white knight');
      await expect.poll(() => fenOnBoard(page)).toBe(fen);
    }
    for (const uci of shortestRoute(fen, from, parseSquare(goal)!, 4)!) {
      await clickMove(page, uci);
      await expect.poll(() => pieceOn(page, uci.slice(2, 4))).toBe('white knight');
    }
    await expect(heading(page)).toHaveText(round === 0 && closed ? 'There, after a slip.' : /^Right, in \d moves\.$/);
    await next(page).click();
  }
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(heading(page)).toHaveText(/^It takes \d moves\.$/);
  await expect(page.locator('.board square.look-covered').first()).toBeVisible();
});

test('name that square, against the clock', async ({ page }) => {
  await page.clock.install();
  await page.goto('/practice/see/square');
  const letters = page.locator('.board coords');
  await expect(letters).toHaveCount(0);
  // They come and go with the switch, whichever way the board is turned.
  await page.getByText('Show the letters and numbers').click();
  await expect(letters).toHaveCount(2);
  await page.getByText('As Black').click();
  await page.getByText('Show the letters and numbers').click();
  await expect(letters).toHaveCount(0);
  await page.getByRole('button', { name: 'Start' }).click();
  const name = page.locator('.asked-square b');
  for (let i = 0; i < 4; i++) {
    const square = await name.innerText();
    if (i === 2) {
      await clickSquare(page, square === 'e4' ? 'd5' : 'e4');
      await expect(page.locator('.verdict')).toHaveText(`That was ${square === 'e4' ? 'd5' : 'e4'}. Look for ${square}.`);
    }
    await clickSquare(page, square);
    await expect(name).not.toHaveText(square);
  }
  await page.clock.runFor(31_000);
  await expect(heading(page)).toHaveText('4 squares in 30 seconds.');
  await expect(page.getByText('One click went to the wrong square.')).toBeVisible();
  await expect(page.locator('.place')).toHaveText('Your best: 4 in 30 seconds');
  await page.getByRole('link', { name: 'All practice' }).click();
  await expect(page.getByRole('link', { name: 'Name that square' })).toContainText('Best: 4 squares');
});
