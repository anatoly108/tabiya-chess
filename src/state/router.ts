import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
addEventListener('popstate', notify);

export function navigate(path: string, options: { replace?: boolean } = {}) {
  if (path !== location.pathname + location.search)
    history[options.replace ? 'replaceState' : 'pushState'](null, '', path);
  notify();
}

/** The parts of the address: /page/id/item. */
export function useRoute(): { page: string; id: string | null; item: string | null; search: URLSearchParams } {
  const url = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => location.pathname + location.search,
  );
  const { pathname, searchParams } = new URL(url, location.origin);
  const [page = '', id = null, item = null] = pathname.split('/').filter(Boolean).map(decodeURIComponent);
  return { page: page || 'play', id, item, search: searchParams };
}
