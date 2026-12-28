// The Tabiya that is running on this computer already, perhaps since the login.
import type { ServerStatus } from '../shared/types.ts';
import { changed } from './build.ts';
import { root } from './files.ts';

export const port = Number(process.env['PORT'] ?? 4640);
export const address = `http://127.0.0.1:${port}`;

const quoted = (text: string) => (/^[\w./~-]+$/.test(text) ? text : `'${text.replaceAll("'", `'\\''`)}'`);
/** What starts Tabiya with the port and the folder it was given. */
export const command = (on: string | number | undefined = process.env['PORT'], folder = process.env['TABIYA_DATA_DIR']) =>
  `${on ? `PORT=${on} ` : ''}${folder ? `TABIYA_DATA_DIR=${quoted(folder)} ` : ''}npm start`;

async function asked<T>(path: string, method = 'GET'): Promise<T | null> {
  try {
    const response = await fetch(address + path, { method, headers: { Origin: address }, signal: AbortSignal.timeout(3000) });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Null when nothing has the port, and when another program has it. */
export async function running(): Promise<ServerStatus | null> {
  const status = await asked<ServerStatus>('/api/server');
  return status?.since ? status : null;
}

/** Waits for one that was started after this time. */
export async function comesUp(after = 0): Promise<boolean> {
  for (let tries = 0; tries < 100; tries++) {
    if (((await running())?.since ?? 0) > after) return true;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return false;
}

/** Who has the port, in words, and whether that is Tabiya as it is now. If its files have changed since it was started, it begins again. */
export async function meet(): Promise<{ fine: boolean; text: string }> {
  const found = await running();
  if (!found) return { fine: false, text: `Another program uses port ${port}. Start Tabiya on another one:\n\n  ${command(port + 60)}` };
  if (found.folder !== root) return { fine: false, text: `Another copy of Tabiya is running at ${address}, from ${found.folder}. Stop that one first if you want to use this one.` };
  if (changed(['server', 'shared', 'package-lock.json']) <= found.since) return { fine: true, text: `Tabiya is running at ${address}` };
  if ((await asked<{ ok: boolean }>('/api/server/afresh', 'POST'))?.ok && (await comesUp(found.since))) return { fine: true, text: `Tabiya has begun again with the new version, at ${address}` };
  return { fine: false, text: `An older version of Tabiya is running at ${address}. Stop it with Ctrl+C where it was started, or restart the computer, and then start Tabiya again.` };
}
