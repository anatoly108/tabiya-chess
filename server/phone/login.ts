// Lets Tabiya start by itself when the user logs in, so that a phone finds it whenever the Mac is awake.
import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { root } from '../files.ts';

const NAME = 'local.tabiya';
export const agentPath = () => join(homedir(), 'Library', 'LaunchAgents', `${NAME}.plist`);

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
  <key>EnvironmentVariables</key><dict>${line('NO_OPEN', '1')}${line('PATH', `${dirname(program)}:/usr/bin:/bin:/usr/sbin:/sbin`)}</dict>
  <key>RunAtLoad</key><true/>
  ${line('StandardOutPath', join(homedir(), 'Library', 'Logs', 'tabiya.log'))}
  ${line('StandardErrorPath', join(homedir(), 'Library', 'Logs', 'tabiya.log'))}
</dict>
</plist>
`;

/** Null when this copy runs with folders or a port of its own, which would not be the same at the next login. */
export const startsAtLogin = () => (process.platform !== 'darwin' || process.env['TABIYA_DATA_DIR'] || process.env['PORT'] ? null : existsSync(agentPath()));

/** It counts from the next login on. What is running now stays as it is. */
export function startAtLogin(on: boolean) {
  if (startsAtLogin() === null) return;
  if (!on) return rmSync(agentPath(), { force: true });
  mkdirSync(dirname(agentPath()), { recursive: true });
  writeFileSync(agentPath(), agent());
}
