// The words of chess: explained where they are written, and every one of them on the board.
import { expect, test } from './app.ts';
import { pieceOn } from './board.ts';

const OPERA = '/learn/games/opera?ply=25';

test('explains a chess word where it is written', async ({ page }) => {
  await page.goto(OPERA);
  const word = page.locator('.card .term', { hasText: /^pin/ }).first();
  const card = page.getByRole('tooltip');
  await word.hover();
  await expect(card).toContainText('A piece cannot leave its place');
  // The example plays itself: the bishop comes out, and an arrow says what it is about.
  await expect(card.locator('.mini-board.played')).toBeVisible();
  await expect(card.locator('svg path[transform]')).toHaveCount(1);
  // It is next to the word, inside the window.
  const [at, over] = [(await word.boundingBox())!, (await card.boundingBox())!];
  expect(over.y >= at.y + at.height || over.y + over.height <= at.y).toBe(true);
  expect(Math.min(over.x, over.y)).toBeGreaterThanOrEqual(0);
  expect(over.x + over.width).toBeLessThanOrEqual(1360);
  expect(over.y + over.height).toBeLessThanOrEqual(860);
  await page.mouse.move(5, 5);
  await expect(card).toHaveCount(0);

  // The same with the keyboard. Escape closes the card, and nothing else.
  await word.focus();
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${OPERA.replace('?', '\\?')}$`));
});

test('shows every chess word on the board', async ({ page }) => {
  await page.goto('/learn');
  await page.getByRole('link', { name: 'All words' }).click();
  const word = page.locator('.card.word');
  await expect(word.getByRole('heading', { name: 'Fork' })).toBeVisible();
  // Pointing at a word is enough to see it.
  await page.getByRole('button', { name: 'Back rank' }).hover();
  await expect(word.getByRole('heading', { name: 'Back rank' })).toBeVisible();
  await expect.poll(() => pieceOn(page, 'e8')).toBe('white rook');
  await page.mouse.move(5, 5);
  await expect(word.getByRole('heading', { name: 'Fork' })).toBeVisible();

  // One after the other, by hand and with the arrow keys.
  await page.getByRole('button', { name: 'Smothered mate' }).click();
  await expect(page).toHaveURL(/\?word=smothered-mate$/);
  await page.mouse.move(5, 5);
  await expect.poll(() => pieceOn(page, 'f7')).toBe('white knight');
  await page.keyboard.press('ArrowRight');
  await expect(word.getByRole('heading', { name: 'Castling' })).toBeVisible();
  await expect.poll(() => pieceOn(page, 'g1')).toBe('white king');
  await expect.poll(() => pieceOn(page, 'f1')).toBe('white rook');
  await page.getByRole('button', { name: 'Stalemate' }).click();
  await expect(word.getByRole('heading', { name: 'Stalemate' })).toBeVisible();
  await word.getByRole('link', { name: 'Practise it' }).click();
  await expect(page).toHaveURL(/\/learn\/endgames\/queen$/);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('explains a chess word after a tap, until the next one', async ({ page }) => {
    await page.goto(OPERA);
    const word = page.locator('.card .term', { hasText: /^pin/ }).first();
    const card = page.getByRole('tooltip');
    await word.tap();
    await expect(card).toContainText('A piece cannot leave its place');
    const { x, width } = (await card.boundingBox())!;
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(390);
    // Something that scrolls elsewhere leaves it alone. When the word itself moves away, it goes.
    await page.evaluate(() => dispatchEvent(new Event('scroll')));
    await page.waitForTimeout(100);
    await expect(card).toBeVisible();
    await word.tap();
    await expect(card).toHaveCount(0);
    await word.tap();
    await expect(card).toBeVisible();
    await page.evaluate(() => scrollBy(0, scrollY > 60 ? -60 : 60));
    await expect(card).toHaveCount(0);
  });
});
