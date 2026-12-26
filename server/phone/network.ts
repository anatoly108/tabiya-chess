// How a phone finds this Mac at home: under a name of its own that is announced on the local network, and
// that stays the same whatever the Mac is called and whichever address the router gives it.
import { type ChildProcess, spawn } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';

const ANNOUNCER = '/usr/bin/dns-sd';
export const canAnnounce = existsSync(ANNOUNCER);

/** Addresses that only exist in a home or an office, never on the internet. */
export function isPrivate(address: string | undefined): boolean {
  const [, a, b] = /^(?:::ffff:)?(\d+)\.(\d+)\.\d+\.\d+$/.exec(address ?? '')?.map(Number) ?? [];
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b! >= 16 && b! < 32) || (a === 169 && b === 254);
}

/** This computer's address on the home network. Wi-Fi and cables are called en0, en1 and so on; a VPN is not. */
export function homeAddress(interfaces = networkInterfaces()): string | null {
  const found = Object.entries(interfaces)
    .filter(([name]) => /^en\d+$/.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter(({ family, internal, address }) => family === 'IPv4' && !internal && isPrivate(address));
  // One that a router gave is better than one that the computer made up without a router.
  return (found.find(({ address }) => !address.startsWith('169.254.')) ?? found[0])?.address ?? null;
}

const EVERY = 10_000;

/** Keeps the name known on the network, also after the address has changed. */
export class Announcement {
  private readonly name: string;
  private readonly port: number;
  private child: ChildProcess | null = null;
  private address: string | null = null;
  /** How many times in a row the name was not found although it is announced. */
  private missed = 0;
  private readonly timer: NodeJS.Timeout;

  constructor(name: string, port: number) {
    this.name = name;
    this.port = port;
    this.announce();
    this.timer = setInterval(() => void this.check(), EVERY).unref();
  }

  /** Why no phone can find this Mac, or null when one can. */
  get problem(): string | null {
    if (!this.address) return 'This Mac is not on a home network right now.';
    return this.missed > 1 ? `The name ${this.name} is not found on your network.` : null;
  }

  private async check() {
    if (homeAddress() !== this.address) return this.announce();
    if (!this.address) return;
    const found = await lookup(this.name, { family: 4, all: true }).catch(() => []);
    this.missed = found.some(({ address }) => address === this.address) ? 0 : this.missed + 1;
    if (this.missed % 3 === 2) this.announce();
  }

  private announce() {
    this.quiet();
    this.address = homeAddress();
    if (!this.address) return;
    // The announcer goes on until its input ends. That also happens when this program is gone, however that came about.
    this.child = spawn('/bin/sh', ['-c', `${ANNOUNCER} "$@" >/dev/null 2>&1 & cat; kill $!`, 'tabiya', '-P', 'Tabiya', '_https._tcp', 'local', String(this.port), this.name, this.address], {
      stdio: ['pipe', 'ignore', 'ignore'],
    });
    this.child.on('error', () => undefined);
  }

  private quiet() {
    this.child?.stdin?.end();
    this.child = null;
  }

  close() {
    clearInterval(this.timer);
    this.quiet();
  }
}
