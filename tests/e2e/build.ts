import { build } from 'vite';

/** The tests run against the app as `npm start` serves it. */
export default async function setup() {
  await build({ logLevel: 'warn' });
}
