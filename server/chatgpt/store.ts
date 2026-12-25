// The ChatGPT connection, kept in one owner-only file that never reaches the browser.
import { randomUUID } from 'node:crypto';
import { chmod, lstat, mkdir, open, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { dataDirectory } from '../paths.ts';

export type Tokens = {
  accessToken: string;
  refreshToken?: string | undefined;
  idToken: string;
  scopes: string[];
  expiresAt: number;
  earliestRefreshAt?: number | undefined;
};

export type Connection = {
  version: 1;
  /** Stable identifier for this computer, required by OpenAI. */
  hostId: string;
  /** Issued on first sign-in and reused from then on. */
  clientId?: string | undefined;
  subject?: string | undefined;
  email?: string | undefined;
  tokens?: Tokens | undefined;
  /** Changes whenever the account behind the connection does. */
  generation: number;
  model?: string | undefined;
  effort?: string | undefined;
};

let queue: Promise<unknown> = Promise.resolve();

function serialized<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

async function write(connection: Connection) {
  const directory = dataDirectory();
  const temporary = join(directory, `.chatgpt-${randomUUID()}.tmp`);
  const file = await open(temporary, 'wx', 0o600);
  try {
    await file.writeFile(JSON.stringify(connection));
    await file.sync();
  } finally {
    await file.close();
  }
  await rename(temporary, join(directory, 'chatgpt.json'));
}

async function load(): Promise<Connection> {
  const directory = dataDirectory();
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, 'chatgpt.json');
  try {
    if (!(await lstat(path)).isFile()) throw new Error('The ChatGPT connection file is not a file.');
    await chmod(path, 0o600);
    const value = JSON.parse(await readFile(path, 'utf8')) as Connection;
    if (value.version !== 1 || !value.hostId) throw new Error('Unreadable ChatGPT connection file.');
    return value;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    const fresh: Connection = { version: 1, hostId: `urn:uuid:${randomUUID()}`, generation: 0 };
    await write(fresh);
    return fresh;
  }
}

export const readConnection = (): Promise<Connection> => serialized(load);

export const updateConnection = (change: (connection: Connection) => void): Promise<Connection> =>
  serialized(async () => {
    const connection = await load();
    change(connection);
    await write(connection);
    return connection;
  });
