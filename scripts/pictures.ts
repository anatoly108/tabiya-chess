// Takes the pictures of the README, in the real app with the made-up games, all in dark mode. Needs ffmpeg and gifsicle.
//   node scripts/pictures.ts                all of them
//   node scripts/pictures.ts review coach   only these
// `preview` is the one that is shown with a link to the demo.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, devices, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { build } from 'vite';
import type { PhoneStatus } from '../shared/types.ts';
import { readable, squareAt } from '../tests/e2e/board.ts';
import { freePort } from '../tests/ports.ts';
import { startSampleApp } from './sample-app.ts';

const FOLDER = 'docs';
const FPS = 20;

type Point = { x: number; y: number };
const rest = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A hand on the mouse, which goes everywhere at the pace of a person. */
class Hand {
  private at: Point = { x: 700, y: 420 };
  private readonly page: Page;
  constructor(page: Page) {
    this.page = page;
  }

  async to(target: Locator | Point, ms = 600) {
    let end = target as Point;
    if (!('x' in target)) {
      if (!(await readable(target))) await target.scrollIntoViewIfNeeded();
      const box = (await target.boundingBox())!;
      end = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }
    const { at: start } = this;
    const began = performance.now();
    for (let share = 0; share < 1; ) {
      share = Math.min(1, (performance.now() - began) / ms);
      const eased = share < 0.5 ? 4 * share ** 3 : 1 - (2 - 2 * share) ** 3 / 2;
      await this.page.mouse.move(start.x + (end.x - start.x) * eased, start.y + (end.y - start.y) * eased);
      await rest(12);
    }
    this.at = end;
  }
  async click(target: Locator | Point, ms?: number) {
    await this.to(target, ms);
    await rest(180);
    await this.page.mouse.down();
    await rest(70);
    await this.page.mouse.up();
  }
  /** Drags a piece. */
  async move(uci: string) {
    await this.to(await squareAt(this.page, uci.slice(0, 2)));
    await rest(200);
    await this.page.mouse.down();
    await this.to(await squareAt(this.page, uci.slice(2, 4)), 700);
    await rest(80);
    await this.page.mouse.up();
  }
}

/** Runs in the page: pictures of a page come without the pointer, so one is drawn. A finger leaves a dot. */
function pointer(touch: boolean) {
  const draw = () => {
    const shown = document.createElement('div');
    shown.popover = 'manual';
    shown.style.cssText = `position:fixed;inset:0 auto auto 0;margin:0;padding:0;border:0;background:none;overflow:visible;pointer-events:none;${touch ? 'opacity:0;transition:opacity 0.25s' : ''}`;
    shown.innerHTML = touch
      ? '<div style="width:44px;height:44px;margin:-22px;border-radius:50%;background:#1f2a2a59;border:2px solid #ffffffb3;box-sizing:border-box"></div>'
      : '<svg width="26" height="26" viewBox="0 0 26 26" style="display:block;margin:-2px 0 0 -4px;filter:drop-shadow(0 1px 2px #0006)"><path d="M5 3v17l4.4-4 2.7 6.3 3.2-1.4-2.7-6.2h6z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.append(shown);
    shown.showPopover();
    const follow = ({ clientX, clientY }: MouseEvent) => (shown.style.transform = `translate(${clientX}px, ${clientY}px)`);
    if (!touch) return addEventListener('mousemove', follow, true);
    addEventListener('pointerdown', (event) => {
      follow(event);
      shown.style.transitionDuration = '0s';
      shown.style.opacity = '1';
      setTimeout(() => Object.assign(shown.style, { transitionDuration: '0.35s', opacity: '0' }), 180);
    }, true);
  };
  addEventListener('DOMContentLoaded', draw);
}

/** Takes a picture whenever something on the page changes, and makes a film of them. */
async function film(page: Page, name: string, width: number, play: () => Promise<void>) {
  const frames: { at: number; data: string }[] = [];
  const session = await page.context().newCDPSession(page);
  session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    frames.push({ at: metadata.timestamp!, data });
    void session.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
  });
  await session.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await rest(300);
  const began = Date.now() / 1000;
  await play();
  const ended = Date.now() / 1000;
  await session.send('Page.stopScreencast');

  const folder = mkdtempSync(join(tmpdir(), 'tabiya-film-'));
  // The last picture before the film begins is its first one.
  const from = frames.findLastIndex(({ at }) => at <= began);
  const shown = frames.slice(Math.max(0, from));
  const list = shown.map(({ at, data }, i) => {
    writeFileSync(join(folder, `${i}.png`), Buffer.from(data, 'base64'));
    const until = shown[i + 1]?.at ?? ended;
    return `file '${i}.png'\nduration ${Math.max(0.001, until - Math.max(at, began)).toFixed(3)}`;
  });
  writeFileSync(join(folder, 'list.txt'), `${list.join('\n')}\nfile '${shown.length - 1}.png'\n`);
  const raw = join(folder, 'raw.gif');
  const run = (command: string, options: string[]) => {
    const { status, stderr } = spawnSync(command, options, { encoding: 'utf8' });
    if (status !== 0) throw new Error(`${command}: ${stderr}`);
  };
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(folder, 'list.txt'), '-vf', `fps=${FPS},scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`, raw]);
  mkdirSync(FOLDER, { recursive: true });
  const path = join(FOLDER, `${name}.gif`);
  run('gifsicle', ['-O3', '--lossy=30', raw, '-o', path]);
  console.log(`${path}  ${(ended - began).toFixed(1)} s, ${frames.length} pictures, ${Math.round(statSync(path).size / 1024)} KB`);
  rmSync(folder, { recursive: true, force: true });
}

/** Says a recorded answer of the coach at the pace of a real one. Nobody's account is needed for that. */
async function startCoach() {
  const { answers, model } = JSON.parse(readFileSync('src/demo/answers.json', 'utf8')) as { model: string; answers: { question: string; answer: string }[] };
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const part of request) body += part;
    const { messages } = JSON.parse(body) as { messages: { text: string }[] };
    const { answer } = answers.find(({ question }) => messages.at(-1)!.text.endsWith(question))!;
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const send = (event: unknown) => response.write(`data: ${JSON.stringify(event)}\n\n`);
    await rest(900);
    for (const word of answer.split(/(?<=\s)/)) {
      send({ type: 'delta', text: word });
      await rest(22);
    }
    send({ type: 'done' });
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const use = async (page: Page) => {
    await page.route('**/api/coach', (route) => route.fulfill({ json: { state: 'connected', email: null } }));
    await page.route('**/api/coach/models', (route) => route.fulfill({ json: { models: [{ slug: 'one', name: model, efforts: ['high'] }], model: 'one', effort: 'high' } }));
    await page.route('**/api/coach/ask', (route) => route.continue({ url }));
  };
  return { use, stop: () => server.close() };
}

/** Puts a name, a board and what Tabiya says about it on one picture, in the size that every website shows whole. */
async function writePreview(page: Page, board: Buffer, card: Buffer) {
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.evaluate(([board, card]) => {
    document.body.innerHTML = `
      <div style="position:fixed;inset:0;background:var(--bg);color:var(--ink);font-family:var(--font);overflow:hidden">
        <img src="${board}" style="position:absolute;right:44px;top:44px;width:542px;border-radius:14px;box-shadow:var(--shadow)">
        <img src="/icon.svg" style="position:absolute;left:56px;top:44px;width:68px">
        <div style="position:absolute;left:142px;top:51px;font-size:42px;font-weight:720;font-stretch:112%">Tabiya</div>
        <div style="position:absolute;left:56px;top:142px;width:510px;font-size:51px;line-height:1.08;font-weight:680;font-stretch:108%;letter-spacing:-0.01em">Learn chess from your own games</div>
        <img src="${card}" style="position:absolute;left:56px;bottom:44px;width:500px;border-radius:14px;box-shadow:var(--shadow)">
      </div>`;
    return Promise.all([...document.images].map((image) => image.decode()));
  }, [board, card].map((picture) => `data:image/png;base64,${picture.toString('base64')}`));
  await page.evaluate(() => document.querySelectorAll('[popover]').forEach((shown) => shown.remove()));
  await rest(300);
  await page.screenshot({ path: join(FOLDER, 'preview.png'), scale: 'css' });
}

type Scene = { open: string; height?: number; prepare?: (page: Page) => Promise<unknown>; play: (page: Page, hand: Hand) => Promise<unknown> };
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });

const SCENES: Record<string, Scene> = {
  review: {
    open: '/review/game-03?ply=14',
    async play(page, hand) {
      const said = page.locator('.verdict-card');
      await rest(500);
      await hand.click(button(page, 'Next move'));
      await rest(900);
      for (const [word, ms] of [['Nxc2', 1500], ['queen on e3', 900], ['rook on a1', 900], ['Qd1', 1600]] as const) {
        await hand.to(said.getByText(word, { exact: true }));
        await rest(ms);
      }
      await hand.click(button(page, /Try it yourself/));
      await rest(900);
      await hand.move('f3d1');
      await rest(2200);
    },
  },
  practice: {
    open: '/practice',
    async play(page, hand) {
      await rest(600);
      await hand.click(page.locator('.deck', { hasText: 'Missed checkmates' }));
      await rest(1700);
      await hand.move('d4d1');
      await rest(1700);
      await hand.click(button(page, /^Next/));
      await rest(1700);
      await hand.move('a1c2');
      await rest(1300);
      await hand.move('d4d3');
      await rest(2200);
    },
  },
  openings: {
    open: '/learn/openings',
    async play(page, hand) {
      await rest(800);
      const row = (name: string) => page.getByRole('button', { name: new RegExp(`^${name}`) }).first();
      await hand.to(row('Anti-Fried Liver Defense'));
      await rest(4200);
      await hand.to(row('Philidor Defense'));
      await rest(2600);
      await hand.click(page.getByRole('searchbox'));
      await page.keyboard.type('sicilian', { delay: 70 });
      await rest(500);
      await hand.to(page.locator('.opening-row').nth(1));
      await rest(6500);
    },
  },
  parallel: {
    open: '/',
    async prepare(page) {
      await page.getByRole('button', { name: /^Italian Game/ }).first().click();
      await page.locator('.game-tabs').waitFor();
    },
    async play(page, hand) {
      await rest(700);
      await hand.click(button(page, /Parallel$/));
      await rest(900);
      await hand.move('f3g5');
      await rest(500);
      // A hint is there again when the bot has answered.
      await page.locator('button:enabled', { hasText: 'Hint' }).waitFor();
      await rest(1500);
      await hand.click(page.getByRole('tab', { name: 'Original' }));
      await rest(1500);
      await hand.click(page.getByRole('tab', { name: 'Parallel 1' }));
      await rest(1700);
    },
  },
  coach: {
    open: '/review/game-08?ply=47',
    height: 780,
    async play(page, hand) {
      await rest(500);
      await hand.click(button(page, /Why\?/));
      await hand.to({ x: 640, y: 560 });
      await page.locator('.answer .remember').waitFor();
      await rest(900);
      const said = page.locator('.answer');
      await hand.to(said.getByText('Rd1#', { exact: true }));
      await rest(1700);
      await hand.to(said.getByText('24.h3', { exact: true }).first());
      await rest(1900);
    },
  },
};

const wanted = process.argv.slice(2);
const isWanted = (name: string) => !wanted.length || wanted.includes(name);
await build({ logLevel: 'warn' });
const app = await startSampleApp(await freePort());
// The phone has an app of its own: in the other one, the exercises that it shows have been solved by then.
const appForPhone = isWanted('phone') ? await startSampleApp(await freePort()) : null;
const coach = await startCoach();
const browser = await chromium.launch({ channel: 'chrome', args: ['--ignore-certificate-errors'] });
const open = async (options: BrowserContextOptions) => {
  // They look the same wherever they are made.
  const context = await browser.newContext({ locale: 'en-GB', timezoneId: 'UTC', colorScheme: 'dark', ...options });
  await context.addInitScript(pointer, options.hasTouch ?? false);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  return page;
};

try {
  for (const [name, { open: path, height = 700, prepare, play }] of Object.entries(SCENES).filter(([name]) => isWanted(name))) {
    const page = await open({ viewport: { width: 1120, height }, deviceScaleFactor: 2 });
    await coach.use(page);
    await page.goto(app.url + path);
    await prepare?.(page);
    await rest(1200);
    const hand = new Hand(page);
    await hand.to({ x: 640, y: 440 }, 0);
    await film(page, name, 1680, () => play(page, hand).then(() => undefined));
    await page.context().close();
  }

  if (isWanted('preview')) {
    const page = await open({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 });
    await page.goto(`${app.url}/review/game-03?ply=15`);
    const said = page.locator('.verdict-card');
    const card = await said.screenshot();
    await said.getByText('Nxc2', { exact: true }).hover();
    await rest(1200);
    const board = await page.locator('.cg-wrap').first().screenshot();
    await writePreview(page, board, card);
    await page.context().close();
  }

  if (appForPhone) {
    const { url } = appForPhone;
    const ask = async (method: string, path: string, body?: unknown) =>
      (await fetch(url + path, { method, headers: { Origin: url, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : null })).json() as Promise<PhoneStatus>;
    await ask('PUT', '/api/phone', { on: true });
    const { start } = await ask('GET', '/api/phone?setup');
    const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13'];
    const page = await open({ ...iPhone, viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, ignoreHTTPSErrors: true });
    await page.goto(`https://localhost:${Number(new URL(url).port) + 1}/?c=${start!.code}`);
    await page.getByRole('button', { name: 'Or use it here in the browser' }).tap();
    await page.getByRole('button', { name: 'Start' }).tap();
    await page.getByRole('heading', { name: 'Practice', exact: true }).waitFor();
    await rest(1500);
    const tap = async (square: string) => {
      const { x, y } = await squareAt(page, square);
      await page.touchscreen.tap(x, y);
      await rest(450);
    };
    await film(page, 'phone', 600, async () => {
      await rest(1000);
      await page.locator('.deck', { hasText: 'Missed checkmates' }).tap();
      await rest(2200);
      await tap('d4');
      await tap('d1');
      await rest(2200);
      await page.getByRole('button', { name: /^Next/ }).tap();
      await rest(2200);
      await tap('a1');
      await tap('c2');
      await rest(1500);
      await tap('d4');
      await tap('d3');
      await rest(2200);
    });
    await page.context().close();
  }
} finally {
  await browser.close();
  coach.stop();
  app.stop();
  appForPhone?.stop();
}
