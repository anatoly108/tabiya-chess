import type { CoachEvent, CoachRequest } from '../../shared/types.ts';
import { RESOURCE } from './auth.ts';
import { CoachError, asCoachError, coachFailure } from './errors.ts';
import { accessToken, activeModel } from './session.ts';

type StreamEvent = {
  type?: string;
  delta?: string;
  error?: { code?: string };
  code?: string;
  response?: { status?: string; error?: { code?: string } };
};

/** Splits a server-sent event stream into its JSON payloads. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamEvent> {
  const decoder = new TextDecoder();
  let buffer = '';
  const parse = (block: string) => {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n');
    return data && data !== '[DONE]' ? (JSON.parse(data) as StreamEvent) : null;
  };
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop()!;
    for (const block of blocks) {
      const event = parse(block);
      if (event) yield event;
    }
  }
  const last = parse(buffer + decoder.decode());
  if (last) yield last;
}

/** Streams one answer from the user's own ChatGPT plan. */
export async function* ask(
  request: CoachRequest,
  signal: AbortSignal,
): AsyncGenerator<CoachEvent> {
  try {
    const [token, { model, effort }] = await Promise.all([accessToken(), activeModel()]);
    const response = await fetch(`${RESOURCE}/responses`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      // Plan usage requires store:false and stream:true, and rejects sampling and length limits.
      body: JSON.stringify({
        model: model.slug,
        instructions: request.instructions,
        input: request.messages.map(({ role, text }) => ({
          type: 'message',
          role,
          content: [{ type: role === 'user' ? 'input_text' : 'output_text', text }],
        })),
        reasoning: { effort },
        store: false,
        stream: true,
      }),
      signal,
    });
    if (!response.ok || !response.body) {
      const body = (await response.json().catch(() => ({}))) as {
        error?: { code?: string; param?: string };
        detail?: unknown;
      };
      console.error('[chatgpt] Request refused:', response.status, body.error?.code ?? '', body.error?.param ?? '');
      throw coachFailure(response.status, body.error?.code);
    }
    yield { type: 'thinking' };
    let completed = false;
    for await (const event of readEvents(response.body)) {
      if (event.type === 'response.output_text.delta' && event.delta)
        yield { type: 'delta', text: event.delta };
      else if (event.type === 'response.completed') completed = true;
      else if (
        event.type === 'response.failed' ||
        event.type === 'response.incomplete' ||
        event.type === 'error'
      )
        throw coachFailure(0, event.response?.error?.code ?? event.error?.code ?? event.code);
    }
    if (!completed) throw new CoachError('unavailable');
    yield { type: 'done' };
  } catch (error) {
    if (signal.aborted) return;
    yield { type: 'error', code: asCoachError(error).code };
  }
}
