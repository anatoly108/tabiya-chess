const MINUTE = 60_000;

/**
 * Tells when someone is back: at a window that was not in front for a minute, or at one that stayed
 * in front while nobody touched it for five. Gives back what ends it.
 */
export function whenBack(tell: () => void): () => void {
  /** Since when the window has not been in front. A page that was opened behind others has not been seen at all. */
  let left: number | null = document.visibilityState === 'hidden' ? 0 : document.hasFocus() ? null : Date.now();
  let used = Date.now();
  const seen = (back: boolean) => {
    used = Date.now();
    if (!back) return;
    if (left !== null) left = used;
    tell();
  };
  const listeners: [string, () => void][] = [
    ['blur', () => (left ??= Date.now())],
    [
      'focus',
      () => {
        const back = left !== null && Date.now() - left >= MINUTE;
        left = null;
        seen(back);
      },
    ],
    ...['pointermove', 'pointerdown', 'keydown'].map((sign): [string, () => void] => [sign, () => seen(Date.now() - used >= 5 * MINUTE)]),
  ];
  for (const [event, listener] of listeners) addEventListener(event, listener, true);
  return () => {
    for (const [event, listener] of listeners) removeEventListener(event, listener, true);
  };
}
