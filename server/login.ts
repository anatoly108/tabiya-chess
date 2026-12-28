// Keeps Tabiya running: macOS starts it when the user logs in, and again whenever it has stopped, so that
// the page can always be opened and a phone finds it whenever the Mac is awake.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { root } from './files.ts';

const NAME = 'local.tabiya';
export const agentPath = () => join(homedir(), 'Library', 'LaunchAgents', `${NAME}.plist`);

/** Set for the one that macOS keeps running. See start.ts. */
export const KEPT = 'TABIYA_KEPT';

/** Node by the name that stays the same when it is updated, and not by the folder of this one version. */
function node(): string {
  const real = process.execPath;
  const names = (process.env['PATH'] ?? '').split(delimiter).filter(Boolean).map((directory) => join(directory, 'node'));
  return names.find((name) => existsSync(name) && realpathSync(name) === realpathSync(real)) ?? real;
}

const escaped = (text: string) => text.replace(/[&<>]/g, (sign) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[sign]!);
const line = (key: string, value: string) => `<key>${key}</key><string>${escaped(value)}</string>`;

export const agent = (program = node()) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  ${line('Label', NAME)}
  <key>ProgramArguments</key><array><string>${escaped(program)}</string><string>server/start.ts</string></array>
  ${line('WorkingDirectory', root)}
  <key>EnvironmentVariables</key><dict>${line(KEPT, '1')}${line('NO_OPEN', '1')}${line('PATH', `${dirname(program)}:/usr/bin:/bin:/usr/sbin:/sbin`)}</dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  ${line('StandardOutPath', join(homedir(), 'Library', 'Logs', 'tabiya.log'))}
  ${line('StandardErrorPath', join(homedir(), 'Library', 'Logs', 'tabiya.log'))}
</dict>
</plist>
`;

/** Null when this copy runs with folders or a port of its own, which is only for trying something out. */
export const isKept = () =>
  process.platform !== 'darwin' || process.env['TABIYA_DATA_DIR'] || process.env['PORT']
    ? null
    : // It may be another copy, or this one before it was moved.
      existsSync(agentPath()) && readFileSync(agentPath(), 'utf8').includes(line('WorkingDirectory', root));

const launchctl = (...options: string[]) => spawnSync('/bin/launchctl', options, { stdio: 'ignore' }).status === 0;

/** Counts at once: the one that macOS starts waits until this one ends, and then takes its place. */
export function keep(on: boolean) {
  if (isKept() === null) return;
  const user = `gui/${process.getuid!()}`;
  if (on) {
    mkdirSync(dirname(agentPath()), { recursive: true });
    writeFileSync(agentPath(), agent());
  } else rmSync(agentPath(), { force: true });
  // Taking it away from macOS would end this very program. Without its file it is over at the next login.
  if (process.env[KEPT]) return;
  launchctl('bootout', `${user}/${NAME}`);
  if (on && !launchctl('bootstrap', user, agentPath())) throw new Error('macOS did not take it over. It starts at the next login.');
}
