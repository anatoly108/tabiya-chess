// Gets Tabiya ready on a computer. See HELP for what it can be told.
import '../server/installed.ts';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { build } from '../server/build.ts';
import { Database } from '../server/db.ts';
import { isKept, keep } from '../server/login.ts';
import { dataDirectory } from '../server/paths.ts';
import { address, comesUp, command, meet, running } from '../server/running.ts';

const HELP = `Gets Tabiya ready on this computer.

  npm run setup                          asks what it needs to know
  npm run setup -- --chess-com NAME      your name on chess.com, so that your games come in by themselves
  npm run setup -- --keep-running        starts Tabiya now and at every login (macOS)

Neither is needed, and both can be changed later in the app, in Settings.`;

const databasePath = () => join(dataDirectory(), 'tabiya.db');
type Player = { names?: string[]; chessCom?: { name: string; since: number } | null };
const same = (name: string) => (other = '') => other.toLowerCase() === name.toLowerCase();

/** The same as typing the name into the app, where all games come in as soon as it is open. Returns whose games those are. */
export function remember(name: string | null): string | null {
  const db = new Database(databasePath());
  const { names = [], chessCom } = (db.readMemory()['settings'] ?? {}) as Player;
  if (name) {
    // Nothing has come in yet for the name from before, so that one was a mistake.
    const right = chessCom?.since === 0 ? names.filter((other) => same(name)(other) || !same(chessCom.name)(other)) : names;
    const mine = right.some(same(name)) ? right : [...right, name];
    const values = {
      // Somebody who is connected already does not start from the beginning.
      ...(same(name)(chessCom?.name) ? {} : { chessCom: { name, since: 0 } }),
      ...(String(mine) === String(names) ? {} : { names: mine }),
    };
    if (Object.keys(values).length) db.changeMemory({ type: 'settings', values, at: Date.now() });
  }
  db.close();
  return name ?? chessCom?.name ?? null;
}

/** Why this cannot be somebody's name on chess.com, or null when there is such a player. */
export async function problemWith(name: string): Promise<string | null> {
  const { monthsOf } = await import('../server/chesscom.ts');
  return monthsOf(name).then(() => null, (error: Error) => error.message);
}

async function ask(): Promise<{ name: string | null; kept: boolean }> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    let name: string | null = null;
    for (;;) {
      name = (await terminal.question('\nYour name on chess.com, or Enter if you have none: ')).trim() || null;
      const problem = name && (await problemWith(name));
      if (!problem) break;
      console.log(problem);
    }
    const kept = isKept() === false && /^y/i.test((await terminal.question('Start Tabiya at every login, so that the page always opens? [y/N] ')).trim());
    return { name, kept };
  } finally {
    terminal.close();
  }
}

function told() {
  // npm keeps what comes without the two dashes, and passes on nothing.
  if (process.env['npm_config_chess_com'] || process.env['npm_config_keep_running']) fail(`Put -- in front of what you want to say:\n\n  npm run setup -- --chess-com NAME`);
  try {
    return parseArgs({ options: { 'chess-com': { type: 'string' }, 'keep-running': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }).values;
  } catch (error) {
    return fail(`${(error as Error).message}\n\n${HELP}`);
  }
}
function fail(problem: string): never {
  console.error(problem);
  process.exit(1);
}

async function main() {
  const { help, 'chess-com': given, 'keep-running': keepIt = false } = told();
  if (help) return console.log(HELP);
  if (keepIt && isKept() === null) fail('Only macOS can keep Tabiya running, and only with its usual folder and port. Leave out --keep-running.');
  const problem = given === undefined ? null : await problemWith(given);
  if (problem) fail(problem);
  const { name, kept } = given === undefined && !keepIt && process.stdin.isTTY && process.stdout.isTTY ? await ask() : { name: given, kept: keepIt };

  if (!build()) fail('Tabiya could not be built.');
  const player = remember(name ?? null);
  console.log(player ? `The games of ${player} on chess.com come in as soon as Tabiya is open.` : 'No name on chess.com yet. Give it with "npm run setup -- --chess-com NAME", or later in Settings.');
  if (kept) {
    keep(true);
    if (!(await comesUp())) fail(`macOS has started Tabiya, but it does not answer at ${address}. ~/Library/Logs/tabiya.log says why.`);
  }
  const here = (await running()) && (await meet());
  if (here && !here.fine) fail(here.text);
  console.log(here ? `\n${here.text}` : `\nTabiya is ready. This starts it, and opens ${address}:\n\n  ${command()}\n`);
  if (isKept()) console.log('It starts by itself when you log in.');
  console.log('For the coach, open Settings there and choose "Continue with ChatGPT". Everything else works without it.');
}

if (import.meta.main) main().catch((error: Error) => fail(error.message));
