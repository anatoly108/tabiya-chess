const mark = typeof document === 'undefined' ? undefined : document.documentElement.dataset['phone'];

/**
 * Whether this is the app on the user's phone, which works from its own copy and without the Mac. The Mac
 * says so in the page that it hands out to phones, together with the version of the app.
 */
export const PHONE = mark !== undefined;
export const VERSION = mark ?? '';

/** The coach needs the Mac, and what people of every level play here comes out of a network too large for a phone. */
const ON_THE_MAC = ['ask', 'choices'];
/** Of the views next to a board, those there are here. */
export const viewsHere = <T extends { value: string }>(views: T[]): T[] => (PHONE ? views.filter(({ value }) => !ON_THE_MAC.includes(value)) : views);
