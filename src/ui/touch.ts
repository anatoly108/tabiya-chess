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

/** Where that panel ends for the eye: above the buttons at its foot, if they stay in sight. */
const endOf = (panel: Element) => {
  const foot = panel.querySelector('.panel-foot');
  return foot && getComputedStyle(foot).position === 'sticky' ? foot.getBoundingClientRect().top : panel.getBoundingClientRect().bottom;
};

/** Puts a part of that panel at its top, unless all of it can be seen as it is. Not so with `always`, when more is to come under it. */
export function showInPanel(part: Element | null, always = false) {
  const panel = panelOf(part);
  if (!panel) return;
  const [above, { top, bottom }] = [panel.getBoundingClientRect().top, placeOf(part!)];
  if (top >= above && bottom <= endOf(panel) && !always) return;
  panel.scrollTo({ top: top - above + panel.scrollTop - 8, behavior: 'smooth' });
}

/** The buttons at the end of a card. On a phone they stay in sight, in front of the words. */
const buttonsOf = (card: Element | null) => card?.querySelector(':scope > .row:last-child') ?? null;

const staysInSight = (part: Element | null): part is Element => !!part && getComputedStyle(part).position === 'sticky';

/** Moves the page, or the panel where that scrolls, so far that the buttons of a card and the words above them can be seen. */
function keepInSight(card: Element | null) {
  const buttons = buttonsOf(card);
  const panel = panelOf(buttons);
  const stay = staysInSight(buttons);
  const last = stay ? buttons.previousElementSibling : panel && buttons;
  if (!last) return;
  const hidden = last.getBoundingClientRect().bottom - (stay ? buttons!.getBoundingClientRect().top : endOf(panel!));
  if (hidden <= 0) return;
  // The buttons stay, so the words can go up as far as they like. Half a title above them would look like a mistake.
  const above = stay ? placeOf(card!).top - (panel?.getBoundingClientRect() ?? pageInSight()).top - GAP : 0;
  (panel ?? window).scrollBy({ top: Math.max(hidden + 8, above), behavior: 'smooth' });
}

/** What can be seen of a page that scrolls as a whole, between the board at its top and the way to the other pages. */
export function pageInSight() {
  const board = document.querySelector('.stage .table')?.getBoundingClientRect().bottom ?? 0;
  return { top: Math.max(0, board), bottom: innerHeight - (parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0) };
}

/** Between a card and the board above it. */
const GAP = 6;

/** Where the board ends once the page has gone up behind it, or null where it does not stay in sight. */
function underBoard(): number | null {
  const board = document.querySelector('.stage .table');
  return staysInSight(board) ? parseFloat(getComputedStyle(board).top) + board.getBoundingClientRect().height : null;
}

/** How far down the page has to be for a card to be read, under a board that stays in sight, and above the buttons of the card if they do so too. */
function placeFor(card: Element | null): number {
  const under = underBoard();
  // Anywhere else the card is beside the board.
  if (!card || under === null) return 0;
  const buttons = buttonsOf(card);
  const stay = staysInSight(buttons);
  const foot = stay ? innerHeight - parseFloat(getComputedStyle(buttons).bottom) - buttons.getBoundingClientRect().height : pageInSight().bottom;
  const { top, bottom, rise } = placeOf(card);
  const words = stay ? buttons.previousElementSibling!.getBoundingClientRect().bottom - rise : bottom;
  const [most, enough] = [top - under + scrollY + 8, words - foot + scrollY + 8];
  if (enough <= 0) return 0;
  // A title above the card can be seen as a whole or not at all.
  const title = card.closest('.panel')?.querySelector('.panel-head');
  const least = title && title.getBoundingClientRect().bottom <= top + 1 ? most - 8 - GAP : 0;
  return Math.max(0, Math.min(most, Math.max(enough, least)));
}

/** After a tap that asks for something else: the top of the page, where the card that says what it is stands under the board. The page has to be drawn first. */
export const showTask = (card?: Element | null | undefined) =>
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

/** After a tap on something that goes on by itself: the board with its buttons under it, and what is said meanwhile. */
export const showFromTop = (said: string) =>
  requestAnimationFrame(() => {
    scrollTo({ top: 0, behavior: 'smooth' });
    showInPanel(document.querySelector(said));
  });

/** What is being read: the first thing under the board, in the panel beside it, or on the page. Nothing in particular where the page begins. */
function firstInSight(): Element | null {
  const panel = document.querySelector('.stage .panel');
  const area = panel ?? document.querySelector('main');
  const scroller = panelOf(panel);
  if (!area || (scroller ?? document.documentElement).scrollTop < 8) return null;
  const { left, top, width } = area.getBoundingClientRect();
  const line = Math.max(top, scroller ? 0 : (underBoard() ?? 0)) + 16;
  return document.elementsFromPoint(left + width / 2, line).find((part) => part !== area && area.contains(part)) ?? null;
}

/** Turning a phone lays the page out anew. What was being read is in sight again after that, or what there is to do. */
export function keepReading() {
  let read: Element | null = null;
  let rest: number | undefined;
  const look = () => {
    clearTimeout(rest);
    rest = window.setTimeout(() => (read = firstInSight()), 150);
  };
  const turned = matchMedia('(orientation: landscape)');
  const turn = () => {
    const part = read;
    requestAnimationFrame(() => {
      const card = part?.closest('.card');
      // Next to a board, whoever is at the beginning of a card needs its buttons as well.
      const begins = !part || card === part || card?.firstElementChild?.contains(part);
      if (begins && document.querySelector('.stage .panel')) return void showTask(card);
      if (!part?.isConnected) return;
      const panel = panelOf(part);
      (panel ?? window).scrollBy(0, part.getBoundingClientRect().top - (panel ? panel.getBoundingClientRect().top : (underBoard() ?? 0)) - 8);
    });
  };
  addEventListener('scroll', look, { capture: true, passive: true });
  turned.addEventListener('change', turn);
  return () => {
    clearTimeout(rest);
    removeEventListener('scroll', look, { capture: true });
    turned.removeEventListener('change', turn);
  };
}

/** A card that begins under the board whenever its task is another one. What is said after that comes into sight as well. */
export function useTask(task: string | number | boolean | undefined, said: unknown = null) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => keepInSight(card.current), [said]);
  useEffect(() => void showTask(card.current), [task]);
  return card;
}
