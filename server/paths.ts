import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const home = () => join(homedir(), '.tabiya');

/** Everything the app remembers lives here, outside the repository. */
export const dataDirectory = () => resolve(process.env['TABIYA_DATA_DIR'] || home());

/** Large engine files. They hold nothing personal, so one copy serves every data folder. */
export const enginesDirectory = () => resolve(process.env['TABIYA_ENGINES_DIR'] || join(home(), 'engines'));
