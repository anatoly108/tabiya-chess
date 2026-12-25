import { describe, expect, it } from 'vitest';
import { CLASSICS } from '../src/data/classics.ts';
import { MATES } from '../src/data/mates.ts';
import { VIDEOS, urlOf } from '../src/data/videos.ts';
import { ENDINGS } from '../src/learn/endgames.ts';
import { PATTERNS } from '../src/practice/patterns.ts';
import { DRILLS } from '../src/practice/vision.ts';
import { ADVICE } from '../src/you/advice.ts';

/** Every place a video or a piece of advice may send the user to. */
const PLACES = new Set([
  '/', '/you', '/review', '/practice/today', '/learn/mates', '/learn/endgames', '/learn/games',
  ...DRILLS.map(({ id }) => `/practice/see/${id}`),
  ...PATTERNS.map(({ id }) => `/practice/${id}`),
  ...MATES.map(({ id }) => `/learn/mates/${id}`),
  ...ENDINGS.map(({ id }) => `/learn/endgames/${id}`),
  ...CLASSICS.map(({ id }) => `/learn/games/${id}`),
]);

describe('videos', () => {
  it('come with a place to practise that exists', () => {
    for (const { title, then } of VIDEOS) {
      expect(then.length, title).toBeGreaterThan(0);
      for (const { to } of then) expect(PLACES, `${title}: ${to}`).toContain(to);
    }
    for (const { name, train, watch } of Object.values(ADVICE)) {
      expect(watch, name).toBeDefined();
      for (const { to } of train) expect(PLACES, `${name}: ${to}`).toContain(to);
    }
  });

  it('are listed once, with an address on YouTube', () => {
    expect(new Set(VIDEOS.map(({ id }) => id)).size).toBe(VIDEOS.length);
    for (const video of VIDEOS)
      expect(urlOf(video)).toMatch(video.minutes === null ? /^https:\/\/www\.youtube\.com\/playlist\?list=PL[\w-]{20,}$/ : /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
  });
});
