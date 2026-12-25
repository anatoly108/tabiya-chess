import type { CoachRequest } from '../../shared/types.ts';
import type { Page } from './app.ts';

const MODELS = {
  models: [
    { slug: 'deep', name: 'Deep', description: 'Thinks longer', efforts: ['low', 'high'], defaultEffort: 'low' },
    { slug: 'quick', name: 'Quick', description: 'Answers fast', efforts: ['low'], defaultEffort: 'low' },
  ],
  model: 'deep',
  effort: 'low',
};

/** Stands in for the ChatGPT side of the local server. */
export async function connect(page: Page, answer: string, asked: CoachRequest[], error?: string) {
  const chosen: unknown[] = [];
  await page.route('**/api/coach', (r) =>
    r.fulfill({ json: { state: 'connected', email: 'player@example.com', model: null, effort: null } }),
  );
  await page.route('**/api/coach/models', (r) => r.fulfill({ json: MODELS }));
  await page.route('**/api/coach/model', (r) => {
    chosen.push(r.request().postDataJSON());
    return r.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/coach/ask', (r) => {
    asked.push(r.request().postDataJSON() as CoachRequest);
    const events = error
      ? [{ type: 'error', code: error }]
      : [{ type: 'thinking' }, ...answer.match(/.{1,12}/gs)!.map((text) => ({ type: 'delta', text })), { type: 'done' }];
    return r.fulfill({
      contentType: 'text/event-stream',
      body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''),
    });
  });
  return chosen;
}
