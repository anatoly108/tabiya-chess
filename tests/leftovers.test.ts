// What a phone writes down about things that were left in the middle.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const HOUR = 3_600_000;
let stored: Map<string, string>;
/** The app as it is opened on the phone, with nothing in its memory. */
async function opened() {
  vi.resetModules();
  return (await import('../src/practice/leftovers.ts')).leftovers<{ step: number }>('tabiya-test');
}
beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-26T08:00:00') });
  stored = new Map();
  vi.stubGlobal('document', { documentElement: { dataset: { phone: 'v1' } } });
  vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, text: string) => void stored.set(key, text) });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('is still there after the app was closed, for some hours', async () => {
  (await opened()).keep('a', { step: 3 });
  expect((await opened()).left('a')).toEqual({ step: 3 });
  vi.advanceTimersByTime(4 * HOUR);
  expect((await opened()).left('a')).toBeNull();
});

it('is gone once there is nothing left to do', async () => {
  const things = await opened();
  things.keep('a', { step: 3 });
  things.keep('b', { step: 1 });
  things.keep('a', null);
  const later = await opened();
  expect([later.left('a'), later.left('b')]).toEqual([null, { step: 1 }]);
});

it('never keeps the app from opening, whatever it finds there', async () => {
  for (const text of ['{}', '5', 'null', '[1]', '[["a",null]]', '[["a",5]]', 'not even that']) {
    stored.set('tabiya-test', text);
    const things = await opened();
    expect(things.left('a'), text).toBeNull();
    things.keep('b', { step: 2 });
    expect((await opened()).left('b'), text).toEqual({ step: 2 });
  }
});
