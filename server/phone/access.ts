// Lets the user's phone in from the home network, once the user has turned it on. Until then, and for
// everything but the phone's own copy, this computer stays the only one that Tabiya talks to.
import { createServer as createPlain, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createServer as createSecure } from 'node:https';
import { join } from 'node:path';
import type { PhoneStatus } from '../../shared/types.ts';
import type { Database } from '../db.ts';
import { pathOf } from '../files.ts';
import { dataDirectory } from '../paths.ts';
import { certificateFor, profile } from './certificate.ts';
import { startAtLogin, startsAtLogin } from './login.ts';
import { Announcement, canAnnounce, isPrivate } from './network.ts';
import { Pairing, codeIn } from './pairing.ts';
import { phoneSite } from './site.ts';
import { PROFILE, startPage } from './start.ts';

/** Where the choice is kept, next to everything else that is remembered. */
const KEY = 'phone';
/** Whether a port that was in use has become free. */
const AGAIN = 30_000;

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

/** Nobody outside of the home gets an answer, not even a refusal. And no odd request ends the whole server. */
const atHome = (handler: Handler): Handler => (request, response) => {
  if (!isPrivate(request.socket.remoteAddress)) return void request.socket.destroy();
  try {
    handler(request, response);
  } catch (error) {
    console.error(error);
    if (response.headersSent) response.destroy();
    else response.writeHead(500).end();
  }
};

const listen = (server: Server, port: number, host: string) =>
  new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    // Turned off again before it was open.
    server.once('close', () => reject(new Error('Closed.')));
    server.listen(port, host, () => {
      server.off('error', reject);
      server.on('error', (error) => console.error(error));
      resolve();
    });
  });

export class PhoneAccess {
  private readonly db: Database;
  /** The app over a connection that the phone trusts, and the page from which it learns to. */
  private readonly ports: { app: number; start: number };
  /** `localhost` is for trying it out on this computer. Every other name is announced on the network. */
  private readonly name: string;
  private readonly pairing = new Pairing();
  private servers: Server[] = [];
  private starter: Server | null = null;
  private expiry: NodeJS.Timeout | undefined;
  private again: NodeJS.Timeout | undefined;
  private announcement: Announcement | null = null;
  private step: PhoneStatus['step'] = 'none';
  private problem: string | null = null;
  /** The same for the page to begin with, which only matters while a phone is being set up. */
  private startProblem: string | null = null;
  private root: Buffer | null = null;
  private turning: Promise<void> = Promise.resolve();

  constructor(db: Database, port: number, name = process.env['TABIYA_PHONE_NAME'] || 'tabiya.local') {
    this.db = db;
    this.ports = { app: port + 1, start: port + 2 };
    this.name = name;
  }

  private get local() {
    return this.name === 'localhost';
  }

  private get address() {
    return `https://${this.name}:${this.ports.app}`;
  }

  /** `setup` is whether a new phone is being connected, which needs a code and the page to begin with. */
  async status(setup: boolean): Promise<PhoneStatus> {
    const on = this.servers.length > 0;
    if (on && setup) await this.openStart();
    const code = on && setup && this.starter ? this.pairing.show() : null;
    return {
      possible: this.local || canAnnounce,
      on,
      problem: this.problem ?? (on && setup ? this.startProblem : null) ?? this.announcement?.problem ?? null,
      start: code ? { url: `http://${this.name}:${this.ports.start}/?c=${code}`, code } : null,
      step: this.step,
      phones: this.db.listPhones(),
      atLogin: startsAtLogin(),
    };
  }

  /** Goes on as it was when the server was running the last time, also when its port gets free only later. */
  async resume() {
    const open = async () => {
      if (this.wanted() && !this.servers.length) await this.turn(true);
    };
    this.again ??= setInterval(() => void open(), AGAIN).unref();
    await open();
  }

  /** For good, as the server ends. */
  async end() {
    clearInterval(this.again);
    await this.close();
  }

  private wanted = () => (this.db.readMemory()[KEY] as { on?: boolean } | undefined)?.on === true;

  turn(on: boolean): Promise<void> {
    // One after the other: opening and closing the same port at once would go wrong.
    this.turning = this.turning.then(() => (on ? this.open() : this.close())).catch((error: Error) => {
      this.problem = error.message;
    });
    return this.turning.then(() => {
      if (this.wanted() !== on) this.db.writeMemory(KEY, { on });
      // It starts at the login for the sake of the phone.
      if (!on) startAtLogin(false);
    });
  }

  private async open() {
    if (this.servers.length) return;
    this.problem = null;
    const { key, cert, root } = await certificateFor(join(dataDirectory(), 'phone'), this.name);
    this.root = root;
    // Once a phone is connected, the steps are there for the next one.
    const site = phoneSite(this.db, this.pairing, (step) => (this.step = step === 'connected' ? 'none' : step));
    const app = createSecure({ key, cert, minVersion: 'TLSv1.2' }, atHome(site));
    try {
      await listen(app, this.ports.app, this.local ? '127.0.0.1' : '0.0.0.0');
    } catch (error) {
      throw (error as NodeJS.ErrnoException).code === 'EADDRINUSE' ? new Error(`Another program uses port ${this.ports.app}.`) : error;
    }
    this.servers.push(app);
    if (!this.local) this.announcement = new Announcement(this.name, this.ports.app);
  }

  /** The page without a trusted connection is only there while a phone is being set up. */
  private async openStart() {
    if (this.starter) return;
    this.step = 'none';
    this.pairing.show();
    this.expiry = setInterval(() => !this.pairing.open() && this.closeStart(), 60_000).unref();
    const starter = createPlain(atHome((request, response) => this.start(request, response)));
    this.starter = starter;
    this.servers.push(starter);
    try {
      await listen(starter, this.ports.start, this.local ? '127.0.0.1' : '0.0.0.0');
      this.startProblem = null;
    } catch {
      if (this.starter !== starter) return;
      this.startProblem = `Another program uses port ${this.ports.start}.`;
      this.closeStart();
    }
  }

  private closeStart() {
    clearInterval(this.expiry);
    const { starter } = this;
    if (!starter) return;
    this.starter = null;
    this.servers = this.servers.filter((server) => server !== starter);
    starter.close();
    starter.closeAllConnections();
  }

  private start(request: IncomingMessage, response: ServerResponse) {
    const path = pathOf(request);
    if (path === null) return void response.writeHead(400).end();
    if (path === PROFILE)
      return void response
        .writeHead(200, { 'Content-Type': 'application/x-apple-aspen-config', 'Content-Disposition': 'attachment; filename="Tabiya.mobileconfig"', 'Cache-Control': 'no-store' })
        .end(profile(this.root!, this.name));
    if (path !== '/') return void response.writeHead(404).end();
    if (this.step === 'none') this.step = 'opened';
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(startPage(this.address, codeIn(request.url)));
  }

  atLogin(on: boolean) {
    startAtLogin(on);
  }

  forget(id: number): boolean {
    return this.db.removePhone(id);
  }

  private async close() {
    this.announcement?.close();
    this.announcement = null;
    this.pairing.close();
    this.closeStart();
    this.step = 'none';
    for (const server of this.servers.splice(0)) {
      server.close();
      server.closeAllConnections();
    }
  }
}
