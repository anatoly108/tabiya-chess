// The demo cannot run the coach, so it repeats what the coach said in the app. This asks the questions it repeats,
// about the made-up games, on the ChatGPT plan of whoever runs it: the app has to be running at its usual address,
// with ChatGPT connected. Writes src/demo/answers.json.
//   node scripts/record-coach.ts              asks everything again
//   node scripts/record-coach.ts game-03      only about places with this in their address, and keeps the rest
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { build } from 'vite';
import type { CoachStatus } from '../shared/types.ts';
import type { Recorded } from '../src/demo/coach.ts';
import { freePort } from '../tests/ports.ts';
import { startSampleApp } from './sample-app.ts';

const FILE = 'src/demo/answers.json';
const APP = `http://127.0.0.1:${process.env['PORT'] ?? 4640}`;
/** How many are asked at the same time. */
const AT_ONCE = 3;

const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true }).click();
const coach = (page: Page) => page.getByText('Coach', { exact: true }).click();
const MAIN = 0;
const SPOT = 'How could I have spotted this?';

type Place = {
  /** Its address, and what it is called there. */
  to: string;
  name: string;
  /** How to get to the coach from there. */
  open: (page: Page) => Promise<void>;
  /** What to ask, or which of the questions it offers. Nothing, if that is asked right away. */
  questions: (string | number | null)[];
};

const PLACES: Place[] = [
  { to: '/review/game-03?ply=15', name: 'A queen move that costs a rook', open: coach, questions: [MAIN, SPOT] },
  { to: '/review/game-08?ply=47', name: 'Checkmate on the back rank', open: coach, questions: [MAIN, SPOT] },
  { to: '/review/game-04?ply=25', name: 'A bishop that was not free', open: coach, questions: [MAIN] },
  { to: '/review/game-09?ply=31', name: 'A check instead of checkmate', open: coach, questions: [MAIN] },
  { to: '/review/game-25?ply=25', name: 'A chance in the last game', open: coach, questions: [MAIN] },
  { to: '/review/game-25?ply=57', name: 'The move that lost it', open: coach, questions: [MAIN] },
  {
    to: '/review/game-25',
    name: 'What to do against the Philidor',
    open: async (page) => {
      await press(page, /Philidor Defense/);
      await press(page, 'Ask the coach');
    },
    questions: [null],
  },
  { to: '/you', name: 'What to work on this week', open: async () => undefined, questions: [MAIN, 'What do I do well already?'] },
  { to: '/learn/games/opera?ply=31', name: 'Morphy gives up the queen', open: coach, questions: [MAIN] },
];

/** The coach of the sample app is the one of the real app. Who is signed in there is nobody's business here. */
async function useRealCoach(page: Page) {
  await page.route('**/api/coach**', async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const answer = await fetch(APP + pathname, { method: request.method(), headers: { Origin: APP, 'Content-Type': 'application/json' }, body: request.postData() });
    const body = await answer.text();
    await route.fulfill({
      status: answer.status,
      contentType: answer.headers.get('content-type') ?? 'application/json',
      body: pathname === '/api/coach' ? JSON.stringify({ ...(JSON.parse(body) as CoachStatus), email: null }) : body,
    });
  });
}

const args = process.argv.slice(2);
const places = PLACES.filter(({ to }) => !args.length || args.some((part) => to.includes(part)));
const { models, model } = (await fetch(`${APP}/api/coach/models`).then((r) => r.json())) as { models: { slug: string; name: string }[]; model: string };

await build({ logLevel: 'warn' });
const app = await startSampleApp(await freePort());
const browser = await chromium.launch({ channel: 'chrome' });

/** One question, in a conversation of its own. */
async function record({ to, name, open }: Place, question: string | number | null): Promise<Recorded> {
  const context = await browser.newContext({ viewport: { width: 1360, height: 860 } });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    await useRealCoach(page);
    await page.goto(app.url + to);
    await open(page);
    const offered = page.locator('.suggestions button');
    if (question !== null) await (typeof question === 'number' ? offered.nth(question) : offered.filter({ hasText: question })).click();
    const answers = await page.waitForFunction(
      () => {
        const refused = document.querySelector('.coach-error');
        if (refused) throw new Error(refused.textContent!);
        return JSON.parse(localStorage.getItem('tabiya-answers') ?? 'null') as Record<string, { question: string; answer: string }[]> | null;
      },
      null,
      { timeout: 300_000, polling: 500 },
    );
    const [[thread, [turn]]] = Object.entries((await answers.jsonValue())!) as [[string, [{ question: string; answer: string }]]];
    console.log(`${to}  ${turn.question}`);
    // The same position is known in a review and in practice.
    return { about: thread.replace(/^(?:review|learn)\|/, ''), ...turn, on: new Date().toLocaleDateString('sv'), to, name };
  } finally {
    await context.close();
  }
}

try {
  const asked = places.flatMap((place) => place.questions.map((question) => ({ place, question })));
  const answers: Recorded[] = args.length ? (JSON.parse(readFileSync(FILE, 'utf8')) as { answers: Recorded[] }).answers.filter(({ to }) => !places.some((place) => place.to === to)) : [];
  for (let i = 0; i < asked.length; i += AT_ONCE)
    answers.push(...(await Promise.all(asked.slice(i, i + AT_ONCE).map(({ place, question }) => record(place, question)))));
  const order = PLACES.map(({ to }) => to);
  answers.sort((a, b) => order.indexOf(a.to) - order.indexOf(b.to));
  writeFileSync(FILE, `${JSON.stringify({ model: models.find(({ slug }) => slug === model)?.name ?? model, answers }, null, 2)}\n`);
} finally {
  await browser.close();
  app.stop();
}
