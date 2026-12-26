/** Used with a finger. Nothing can be pointed at then without tapping it. */
export const TOUCH = typeof matchMedia !== 'undefined' && matchMedia('(hover: none)').matches;

/** Makes the words about a mouse fit a finger. */
export const byHand = (text = '') =>
  TOUCH ? text.replace(/^Click\b/, 'Tap').replace(/\bclick\b/g, 'tap').replace(/\bclicks\b/g, 'taps') : text;

/** What touched the screen last. The click itself cannot be asked: in Safari the one after a tap says that it came from a mouse. */
let finger = TOUCH;
globalThis.addEventListener?.('pointerdown', ({ pointerType }) => (finger = pointerType !== 'mouse'), true);

/** Whether the click that is being handled was a tap. */
export const byFinger = () => finger;

/**
 * Brings the board back into view. On a phone the page is often scrolled down to what was tapped. What the tap
 * changes is drawn first, as a list that scrolls to its place would stop the page on its way.
 */
export const showBoard = () => void requestAnimationFrame(() => document.querySelector('.board')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));

/** The panel around a part of it, on a phone on its side. There it scrolls as a whole. */
const panelOf = (part: Element | null) => {
  const panel = part?.closest('.panel');
  return panel && getComputedStyle(panel).overflowY === 'auto' ? panel : null;
};

/** Puts a part of that panel at its top. */
export function showInPanel(part: Element | null) {
  const panel = panelOf(part);
  if (!panel) return;
  const top = part!.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop;
  panel.scrollTo({ top: top - 8, behavior: 'smooth' });
}

/** Moves that panel up so far that a part of it is in sight, above the buttons that stay at its foot. */
export function keepInPanel(part: Element | null) {
  const panel = panelOf(part);
  if (!panel) return;
  const end = panel.querySelector('.panel-foot')?.getBoundingClientRect().top ?? panel.getBoundingClientRect().bottom;
  const hidden = part!.getBoundingClientRect().bottom - end;
  if (hidden > 0) panel.scrollBy({ top: hidden + 8, behavior: 'smooth' });
}

/** After a tap that asks for something else: the board, and the card that says what it is. The page has to be drawn first. */
export const showTask = () =>
  requestAnimationFrame(() => {
    showBoard();
    showInPanel(document.querySelector('.panel .card'));
  });
