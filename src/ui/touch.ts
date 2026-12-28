import { useEffect, useRef } from 'react';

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
 * Brings the board back into view, where it does not stay there by itself. What the tap changes is drawn first, as
 * a list that scrolls to its place would stop the page on its way.
 */
export const showBoard = () => void requestAnimationFrame(() => document.querySelector('.board')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));

/** What scrolls around a part of the panel, or null where the page does. */
export const scrollerOf = (part: Element) =>
  ['.coach-thread', '.panel-scroll', '.panel'].map((name) => part.closest(name)).find((box) => box && getComputedStyle(box).overflowY === 'auto') ?? null;

/** Where a card is, or will be in a moment: a new one comes up from a little below. */
const placeOf = (card: Element) => {
  const { top, bottom } = card.getBoundingClientRect();
  const rise = parseFloat(getComputedStyle(card).translate.split(' ')[1] ?? '') || 0;
  return { top: top - rise, bottom: bottom - rise, rise };
};

/** Does something that may make what is above a part of the page longer or shorter, and keeps the part where it is. */
export function inPlace(part: Element, act: () => void) {
  const top = () => part.getBoundingClientRect().top;
  const before = top();
  act();
  requestAnimationFrame(() => part.isConnected && (scrollerOf(part) ?? window).scrollBy(0, top() - before));
}

/** The panel around a part of it, in a low window and on a phone on its side. There it scrolls as a whole. */
const panelOf = (part: Element | null) => {
  const panel = part?.closest('.panel');
  return panel && getComputedStyle(panel).overflowY === 'auto' ? panel : null;
};

/** Puts a part of that panel at its top, unless all of it can be seen as it is. */
export function showInPanel(part: Element | null) {
  const panel = panelOf(part);
  if (!panel) return;
  const [box, { top, bottom }] = [panel.getBoundingClientRect(), placeOf(part!)];
  if (top >= box.top && bottom <= (panel.querySelector('.panel-foot')?.getBoundingClientRect().top ?? box.bottom)) return;
  panel.scrollTo({ top: top - box.top + panel.scrollTop - 8, behavior: 'smooth' });
}

/** The buttons at the end of a card. On an upright phone they stay in sight, in front of the words. */
const buttonsOf = (card: Element | null) => card?.querySelector(':scope > .row:last-child') ?? null;

/**
 * Moves the page so far that the buttons of a card and the words above them can be seen. Where the panel scrolls they
 * may be behind the ones at its foot.
 */
function keepInSight(card: Element | null) {
  const buttons = buttonsOf(card);
  if (!buttons) return;
  const panel = panelOf(buttons);
  const [last, foot] = panel ? [buttons, panel.querySelector('.panel-foot')] : [buttons.previousElementSibling, buttons];
  const end = foot?.getBoundingClientRect().top ?? panel?.getBoundingClientRect().bottom ?? innerHeight;
  const hidden = last ? last.getBoundingClientRect().bottom - end : 0;
  if (hidden > 0) (panel ?? window).scrollBy({ top: hidden + 8, behavior: 'smooth' });
}

/** What can be seen of a page that scrolls as a whole, between the board at its top and the way to the other pages. */
export function pageInSight() {
  const board = document.querySelector('.stage .table')?.getBoundingClientRect().bottom ?? 0;
  return { top: Math.max(0, board), bottom: innerHeight - (parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0) };
}

/** How far down the page has to be for a card to be read, under a board that stays in sight, and above the buttons of the card if they do so too. */
function placeFor(card: Element | null): number {
  const board = document.querySelector('.stage .table');
  // Anywhere else the card is beside the board.
  if (!card || !board || getComputedStyle(board).position !== 'sticky') return 0;
  const buttons = buttonsOf(card);
  const stay = buttons && getComputedStyle(buttons).position === 'sticky';
  const foot = stay ? innerHeight - parseFloat(getComputedStyle(buttons).bottom) - buttons.getBoundingClientRect().height : pageInSight().bottom;
  const { top, bottom, rise } = placeOf(card);
  const words = stay ? buttons.previousElementSibling!.getBoundingClientRect().bottom - rise : bottom;
  const under = parseFloat(getComputedStyle(board).top) + board.getBoundingClientRect().height;
  return Math.max(0, Math.min(top - under, words - foot) + scrollY + 8);
}

/** After a tap that asks for something else: the top of the page, where the card that says what it is stands under the board. The page has to be drawn first. */
export const showTask = (card?: Element | null) =>
  requestAnimationFrame(() => {
    const show = () => {
      const said = card ?? document.querySelector('.panel .card');
      scrollTo({ top: placeFor(said), behavior: 'smooth' });
      showInPanel(said);
    };
    show();
    // The first page is there before its typeface, and with that the words may need another line.
    if (document.fonts.status === 'loading') void document.fonts.ready.then(show);
  });

/** A card that begins under the board whenever its task is another one. What is said after that comes into sight as well. */
export function useTask(task: string | number | boolean | undefined, said: unknown = null) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => keepInSight(card.current), [said]);
  useEffect(() => void showTask(card.current), [task]);
  return card;
}
