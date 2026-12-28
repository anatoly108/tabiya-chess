/** Where the app and its files begin: at the root, or for the demo in a folder of its website. */
const BASE = import.meta.env.BASE_URL.slice(0, -1);

/** A page or a file of the app, as an address on its website. */
export const addressOf = (path: string) => BASE + path;

/** The page that is open. */
export const pagePath = () => location.pathname.slice(BASE.length) || '/';
