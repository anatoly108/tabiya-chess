// A phone only keeps an app that comes over a connection it trusts. This Mac makes its own certificate for
// that. The phone is asked to trust it once, and it is good for one name on the home network and nothing else.
import { execFile } from 'node:child_process';
import { X509Certificate, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
/** Every Mac has this one. */
const OPENSSL = existsSync('/usr/bin/openssl') ? '/usr/bin/openssl' : 'openssl';

const DAY = 86_400_000;
/** iPhones refuse a certificate that is valid for longer than 825 days. */
const VALID = 820;
/** It is made anew this long before it runs out. */
const EARLY = 90 * DAY;

/** What the phone calls it in its settings. */
export const TITLE = 'Tabiya on your Mac';

export type Certificate = { key: string; cert: string; /** What the phone is asked to trust. */ root: Buffer };

const ROOT = (name: string) => `[req]
distinguished_name = who
prompt = no
x509_extensions = root
[who]
CN = ${TITLE}
[root]
basicConstraints = critical, CA:TRUE, pathlen:0
keyUsage = critical, keyCertSign
subjectKeyIdentifier = hash
nameConstraints = critical, permitted;DNS:${name}
`;
const SERVER = (name: string) => `[req]
distinguished_name = who
prompt = no
[who]
CN = ${name}
[server]
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = serverAuth
subjectAltName = DNS:${name}
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid
`;

/** Writes a file that only the user can read, all at once or not at all. */
function keep(path: string, text: string | Buffer) {
  writeFileSync(`${path}.new`, text, { mode: 0o600 });
  renameSync(`${path}.new`, path);
}

async function make(directory: string, name: string, withRoot: boolean) {
  const work = mkdtempSync(join(tmpdir(), 'tabiya-certificate-'));
  const at = (file: string) => join(work, file);
  const key = (file: string) => run(OPENSSL, ['ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', at(file)]);
  try {
    writeFileSync(at('root.cnf'), ROOT(name));
    writeFileSync(at('server.cnf'), SERVER(name));
    if (withRoot) {
      await key('root.key');
      await run(OPENSSL, ['req', '-x509', '-new', '-key', at('root.key'), '-sha256', '-days', '3650', '-config', at('root.cnf'), '-out', at('root.pem')]);
    } else for (const file of ['root.key', 'root.pem']) writeFileSync(at(file), readFileSync(join(directory, file)), { mode: 0o600 });
    await key('server.key');
    await run(OPENSSL, ['req', '-new', '-key', at('server.key'), '-config', at('server.cnf'), '-out', at('server.csr')]);
    await run(OPENSSL, [
      'x509', '-req', '-in', at('server.csr'), '-CA', at('root.pem'), '-CAkey', at('root.key'), '-set_serial', `0x${randomBytes(15).toString('hex')}`,
      '-days', String(VALID), '-sha256', '-extfile', at('server.cnf'), '-extensions', 'server', '-out', at('server.pem'),
    ]);
    for (const file of [...(withRoot ? ['root.key', 'root.pem'] : []), 'server.key', 'server.pem']) keep(join(directory, file), readFileSync(at(file)));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** The certificate in a file, if it is for this name and good for a while. */
function good(path: string, name: string, now: number): X509Certificate | null {
  if (!existsSync(path)) return null;
  try {
    const certificate = new X509Certificate(readFileSync(path));
    return certificate.validToDate.getTime() - now > EARLY && (certificate.ca || certificate.checkHost(name)) ? certificate : null;
  } catch {
    return null;
  }
}

/**
 * The certificate for this name. The phone trusts the root, which stays the same for ten years, so that
 * a new one for the server every two years needs nothing to be done on the phone.
 */
export async function certificateFor(directory: string, name: string, now = Date.now()): Promise<Certificate> {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = (one: string) => join(directory, one);
  const known = existsSync(file('name')) && readFileSync(file('name'), 'utf8') === name;
  const root = known && existsSync(file('root.key')) ? good(file('root.pem'), name, now) : null;
  const server = root && existsSync(file('server.key')) ? good(file('server.pem'), name, now) : null;
  if (!root || !server?.checkIssued(root)) {
    await make(directory, name, !root);
    keep(file('name'), name);
  }
  return { key: readFileSync(file('server.key'), 'utf8'), cert: readFileSync(file('server.pem'), 'utf8'), root: new X509Certificate(readFileSync(file('root.pem'))).raw };
}

const escaped = (text: string) => text.replace(/[&<>]/g, (sign) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[sign]!);

/** The root in the form that an iPhone installs. */
export function profile(root: Buffer, name: string): string {
  const about = `Lets this iPhone recognise your Mac when Tabiya brings the exercises up to date. It is good for the name ${name} only and for no website. You can remove it at any time.`;
  const common = (type: string, id: string) => `
    <key>PayloadType</key><string>${type}</string>
    <key>PayloadIdentifier</key><string>${id}</string>
    <key>PayloadUUID</key><string>${randomUUID().toUpperCase()}</string>
    <key>PayloadVersion</key><integer>1</integer>
    <key>PayloadDisplayName</key><string>${TITLE}</string>
    <key>PayloadDescription</key><string>${escaped(about)}</string>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>${common('Configuration', 'local.tabiya')}
    <key>PayloadRemovalDisallowed</key><false/>
    <key>PayloadContent</key>
    <array>
      <dict>${common('com.apple.security.root', 'local.tabiya.root')}
        <key>PayloadCertificateFileName</key><string>tabiya.cer</string>
        <key>PayloadContent</key><data>${root.toString('base64')}</data>
      </dict>
    </array>
</dict>
</plist>
`;
}
