import { repository } from '../../package.json';

/** Whether this is the demo on the web. It has no server behind it: made-up games, and everything stays in the browser. */
export const DEMO = import.meta.env.MODE === 'demo';
/** Where the app is. */
export const SOURCE = repository;
