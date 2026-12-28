import { useEffect, useRef, useSyncExternalStore } from 'react';
import { addressOf, pagePath } from '../base.ts';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
/** The page that is open, with what its address says about it. */
export const here = () => pagePath() + location.search;

/** The way to this page, with how far down each page on it was scrolled. */
type Step = { url: string; y: number };
const trail: Step[] = [];
/** The last part of it, for a phone that closes the app in between. */
export const wayHere = (): Step[] => trail.slice(-20);
export const takeWay = (way: Step[]) => void trail.splice(0, trail.length, ...way);
let current = here();
/** Whether the page that is open has been left before, and is shown again where the user was on it. */
let returned = false;
export const isReturn = () => returned;
history.scrollRestoration = 'manual';
addEventListener('popstate', () => arrive());

/** A new page starts at the top. One on the way here is found again as it was left. */
function arrive() {
  const url = here();
  const back = trail.findIndex((step) => step.url === url);
  const y = trail[back]?.y ?? 0;
  if (back >= 0) trail.length = back;
  else if (url !== current) trail.push({ url: current, y: scrollY });
  current = url;
  returned = y > 0;
  notify();
  reach(y);
}

let reaching = 0;
/** Lists that have to be loaded first get a moment to grow long enough. */
function reach(y: number) {
  cancelAnimationFrame(reaching);
  if (!y) return scrollTo(0, 0);
  const started = performance.now();
  const step = () => {
    scrollTo(0, y);
    if (scrollY < y - 1 && performance.now() - started < 1500) reaching = requestAnimationFrame(step);
  };
  reaching = requestAnimationFrame(step);
}
for (const touch of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
  addEventListener(touch, () => cancelAnimationFrame(reaching), { passive: true });

export function navigate(path: string, options: { replace?: boolean } = {}) {
  if (options.replace) {
    history.replaceState(null, '', addressOf(path));
    current = here();
    return notify();
  }
  if (path !== here()) history.pushState(null, '', addressOf(path));
  arrive();
}

/** The page before this one, or null for whoever came straight here. */
export const cameFrom = () => trail.findLast(({ url }) => new URL(url, location.origin).pathname !== pagePath())?.url ?? null;

/** A choice on a page. It is part of the address, so it is still there when the user comes back. */
export function useChoice<T extends string>(name: string): [T | null, (value: T) => void] {
  const { search } = useRoute();
  return [
    search.get(name) as T | null,
    (value) => {
      const next = new URLSearchParams(location.search);
      next.set(name, value);
      navigate(`${pagePath()}?${next}`, { replace: true });
    },
  ];
}

/** Called when Back or Forward leads to another place on the same page, with what the address says then. */
export function useReturn(handler: (search: URLSearchParams) => void) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    const listen = () => latest.current(new URLSearchParams(location.search));
    addEventListener('popstate', listen);
    return () => removeEventListener('popstate', listen);
  }, []);
}

/** The parts of the address: /page/id/item. */
export function useRoute(): { page: string; id: string | null; item: string | null; search: URLSearchParams } {
  const url = useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, here);
  const { pathname, searchParams } = new URL(url, location.origin);
  const [page = '', id = null, item = null] = pathname.split('/').filter(Boolean).map(decodeURIComponent);
  return { page: page || 'play', id, item, search: searchParams };
}
