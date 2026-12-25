import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

/** Everything the app remembers lives here, outside the repository. */
export const dataDirectory = () =>
  resolve(process.env['TABIYA_DATA_DIR'] || join(homedir(), '.tabiya'));
