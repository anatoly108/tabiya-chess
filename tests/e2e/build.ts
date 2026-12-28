import { build } from 'vite';

/** The tests run against the app as `npm start` serves it, and against the demo on the web. */
export default async function setup() {
  await build({ logLevel: 'warn' });
  await build({ mode: 'demo', logLevel: 'warn' });
}
