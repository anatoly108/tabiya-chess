import { expect, type Locator, type Page } from '@playwright/test';

type Point = { x: number; y: number };

/** Where a square is on the screen, whichever way the board is turned. */
export async function squareAt(page: Page, square: string): Promise<Point> {
  const board = page.locator('.board cg-container');
  // Going to another game replaces the board, and there is nothing to measure in between.
  let box: { x: number; y: number; width: number } | null = null;
  await expect.poll(async () => (box = await board.boundingBox())).not.toBeNull();
  const white = await page.locator('.board .cg-wrap').evaluate((e) => e.classList.contains('orientation-white'));
  const file = 'abcdefgh'.indexOf(square[0]!);
  const rank = Number(square[1]) - 1;
  const { width, ...corner } = box!;
  const size = width / 8;
  return {
    x: corner.x + (white ? file + 0.5 : 7.5 - file) * size,
    y: corner.y + (white ? 7.5 - rank : rank + 0.5) * size,
  };
}

/** What stands on a square, such as "white pawn", once pieces have stopped moving. */
export async function pieceOn(page: Page, square: string): Promise<string | null> {
  const { x, y } = await squareAt(page, square);
  return page.locator('.board cg-board piece:not(.ghost)').evaluateAll(
    (all, [px, py]) => {
      const piece = all.find((e) => {
        const box = e.getBoundingClientRect();
        return Math.hypot(box.x + box.width / 2 - px!, box.y + box.height / 2 - py!) < 4;
      });
      return piece ? piece.className.replace(/ (anim|fading|dragging|selected)/g, '') : null;
    },
    [x, y],
  );
}

/** Whether a part of the page can be read from its first line to its last: it is on the screen, and behind nothing that stays in its place. */
export const readable = (part: Locator): Promise<boolean> =>
  part.evaluate((el) => {
    const { left, right, top, bottom } = el.getBoundingClientRect();
    return [top + 3, bottom - 3].every((y) => {
      const there = document.elementFromPoint((left + right) / 2, y);
      return there !== null && el.contains(there);
    });
  });
export const expectReadable = (part: Locator, can = true) => expect.poll(() => readable(part), { message: `can be read: ${can}` }).toBe(can);

/** Follows what the board shows from now on. Gives back the moves marked on it so far, one after the other. */
export async function watchBoard(page: Page): Promise<() => Promise<string[]>> {
  const seen = await page.evaluateHandle(() => {
    const all: string[] = [];
    const look = () => {
      const now = [...document.querySelectorAll<HTMLElement & { cgKey: string }>('.board square.last-move')].map(({ cgKey }) => cgKey).sort().join(' ');
      if (now !== all.at(-1)) all.push(now);
      requestAnimationFrame(look);
    };
    look();
    return all;
  });
  return () => seen.jsonValue();
}

export async function clickSquare(page: Page, square: string) {
  const { x, y } = await squareAt(page, square);
  await page.mouse.click(x, y);
}

/** The pieces on the board as a position, with the side that sits below to move. */
export const fenOnBoard = (page: Page): Promise<string> =>
  page.locator('.board .cg-wrap').evaluate((wrap) => {
    const letters: Record<string, string> = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
    const on: Record<string, string> = {};
    for (const piece of wrap.querySelectorAll<HTMLElement & { cgKey?: string }>('cg-board piece:not(.ghost):not(.fading)')) {
      const [color, role] = piece.className.split(' ');
      if (piece.cgKey) on[piece.cgKey] = color === 'white' ? letters[role!]!.toUpperCase() : letters[role!]!;
    }
    const rows = [8, 7, 6, 5, 4, 3, 2, 1].map((rank) => [...'abcdefgh'].map((file) => on[`${file}${rank}`] ?? '1').join('').replace(/1+/g, (gap) => String(gap.length)));
    return `${rows.join('/')} ${wrap.classList.contains('orientation-white') ? 'w' : 'b'} - - 0 1`;
  });

/** Moves the way most people do: click the piece, then the square. */
export async function clickMove(page: Page, uci: string) {
  const from = await squareAt(page, uci.slice(0, 2));
  const to = await squareAt(page, uci.slice(2, 4));
  await page.mouse.click(from.x, from.y);
  await page.mouse.click(to.x, to.y);
}

export async function dragMove(page: Page, uci: string) {
  const from = await squareAt(page, uci.slice(0, 2));
  const to = await squareAt(page, uci.slice(2, 4));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
}

export const moves = (page: Page) => page.locator('.moves li button').allInnerTexts().then((all) => all.map((t) => t.trim().split('\n')[0]!));

export const expectMoves = (page: Page, expected: string[]) => expect.poll(() => moves(page)).toEqual(expected);

/** Puts a game with a given position on the board, as if it had been left open. */
export async function openPosition(page: Page, fen: string, setup: Record<string, unknown> = {}) {
  await page.goto('/settings');
  await page.evaluate(
    ([startFen, extra]) => {
      const user = startFen.split(' ')[1] === 'w' ? 'white' : 'black';
      const clock = (extra['clock'] ?? null) as { initial: number } | null;
      const game = {
        id: crypto.randomUUID(), name: 'Original', parent: null, fork: 0, line: { startFen, plies: [] }, end: null,
        clocks: clock ? { white: clock.initial * 1000, black: clock.initial * 1000 } : null, both: false, saved: null,
        lesson: 'none', clean: true, counted: false, pause: null,
      };
      localStorage.setItem('tabiya-game', JSON.stringify({
        setup: { color: user, openings: [], guide: 'off', elo: 500, style: 'balanced', clock: null, alarm: false, ...extra },
        user, target: null, origin: null, startedOn: '2026.12.25', games: { [game.id]: game }, order: [game.id], active: game.id,
      }));
    },
    [fen, setup] as [string, Record<string, unknown>],
  );
  await page.goto('/');
  await expect(page.locator('.tools')).toBeVisible();
}

/** Chess.com's own format. White misses mate in one on move 4 and loses the queen instead. */
export const chessComGame = (white: string, black: string) => `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.20"]
[White "${white}"]
[Black "${black}"]
[Result "0-1"]
[TimeControl "600"]
[Termination "${black} won by checkmate"]

1. e4 {[%clk 0:09:58.3]} 1... e5 {[%clk 0:09:57]} 2. Bc4 {[%clk 0:09:50]} 2... Nc6 {[%clk 0:09:51]} 3. Qh5 {[%clk 0:09:41]} 3... Nf6 {[%clk 0:09:30]} 4. Nf3 {[%clk 0:09:20]} 4... Nxh5 {[%clk 0:09:22]} 5. O-O {[%clk 0:09:01]} 5... d6 6. Ng5 Qxg5 7. d4 Bh3 8. Bxf7+ Kxf7 9. dxe5 Qxg2# 0-1`;
