import type { CoachModel, CoachStatus } from '../../shared/types.ts';
import { AUTH_ORIGIN, PLAN_SCOPE, RESOURCE, discover, parseTokens, postToken } from './auth.ts';
import { CoachError, asCoachError, coachFailure } from './errors.ts';
import { readConnection, updateConnection, type Tokens } from './store.ts';

const DEAD_REFRESH_TOKEN = new Set([
  'invalid_grant',
  'invalid_refresh_token',
  'token_expired',
  'refresh_token_expired',
  'refresh_token_invalidated',
  'refresh_token_reused',
]);

let refreshing: Promise<string> | null = null;

export async function accessToken(): Promise<string> {
  const { tokens, clientId, generation } = await readConnection();
  if (!tokens || !clientId) throw new CoachError('connect');
  if (!tokens.scopes.includes(PLAN_SCOPE)) throw new CoachError('consent');
  const now = Date.now();
  if (tokens.expiresAt > now + 60_000) return tokens.accessToken;
  if (tokens.earliestRefreshAt && tokens.earliestRefreshAt > now) {
    if (tokens.expiresAt > now) return tokens.accessToken;
    throw new CoachError('unavailable');
  }
  if (!tokens.refreshToken) throw new CoachError('connect');
  // Refresh tokens rotate, so concurrent requests must share one refresh.
  refreshing ??= refresh(clientId, tokens, generation).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function refresh(clientId: string, tokens: Tokens, generation: number) {
  try {
    const response = await postToken({
      grant_type: 'refresh_token',
      client_id: clientId,
      refresh_token: tokens.refreshToken!,
      resource: RESOURCE,
    });
    if (!response.ok) {
      const { error } = (await response.json().catch(() => ({}))) as { error?: string | { code?: string } };
      const code = typeof error === 'string' ? error : error?.code;
      if (code && DEAD_REFRESH_TOKEN.has(code)) {
        await updateConnection((c) => {
          if (c.generation === generation) c.tokens = undefined;
        });
        throw new CoachError('connect');
      }
      throw coachFailure(response.status);
    }
    const next = parseTokens(await response.json(), tokens);
    await updateConnection((c) => {
      if (c.generation !== generation) throw new CoachError('connect');
      c.tokens = next;
    });
    if (!next.scopes.includes(PLAN_SCOPE)) throw new CoachError('consent');
    return next.accessToken;
  } catch (error) {
    throw asCoachError(error);
  }
}

/**
 * Calls OpenAI with the user's own access. A token can be withdrawn before it runs out, so a refusal
 * gets one new token; if that is refused too, the user has to sign in again.
 */
export async function authorizedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const send = async () => {
    const token = await accessToken();
    const headers = { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` };
    return { token, response: await fetch(`${RESOURCE}${path}`, { ...init, headers }) };
  };
  const first = await send();
  if (first.response.status !== 401) return first.response;
  await updateConnection((c) => {
    if (c.tokens?.accessToken === first.token) c.tokens = { ...c.tokens, expiresAt: 0, earliestRefreshAt: undefined };
  });
  const second = await send();
  if (second.response.status === 401)
    await updateConnection((c) => {
      if (c.tokens?.accessToken === second.token) c.tokens = undefined;
    });
  return second.response;
}

export async function status(): Promise<CoachStatus> {
  const { tokens, email, model, effort } = await readConnection();
  return {
    state: !tokens
      ? 'disconnected'
      : tokens.scopes.includes(PLAN_SCOPE)
        ? 'connected'
        : 'consent_required',
    email: email ?? null,
    model: model ?? null,
    effort: effort ?? null,
  };
}

const FALLBACK_EFFORTS = ['low', 'medium', 'high'];

export function parseModels(body: unknown): CoachModel[] {
  const list = (body as { models?: unknown })?.models;
  if (!Array.isArray(list)) return [];
  return list.flatMap((entry: Record<string, unknown>) => {
    if (entry['visibility'] !== 'list' || typeof entry['slug'] !== 'string') return [];
    const levels = Array.isArray(entry['supported_reasoning_levels'])
      ? entry['supported_reasoning_levels'].flatMap((level: unknown) => {
          const effort = typeof level === 'string' ? level : (level as { effort?: unknown })?.effort;
          return typeof effort === 'string' ? [effort] : [];
        })
      : [];
    const efforts = levels.length ? levels : FALLBACK_EFFORTS;
    const preferred = entry['default_reasoning_level'];
    return [
      {
        slug: entry['slug'],
        name: typeof entry['display_name'] === 'string' ? entry['display_name'] : entry['slug'],
        description: typeof entry['description'] === 'string' ? entry['description'] : '',
        efforts,
        defaultEffort:
          typeof preferred === 'string' && efforts.includes(preferred) ? preferred : efforts[0]!,
      },
    ];
  });
}

let cache: { account: string; expires: number; models: CoachModel[] } | null = null;

export async function models(): Promise<CoachModel[]> {
  const { generation, subject } = await readConnection();
  const account = `${generation} ${subject}`;
  if (cache && cache.account === account && cache.expires > Date.now()) return cache.models;
  try {
    const response = await authorizedFetch('/models', { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw coachFailure(response.status);
    const list = parseModels(await response.json());
    if (!list.length) throw new CoachError('model');
    cache = { account, expires: Date.now() + 10 * 60_000, models: list };
    return list;
  } catch (error) {
    throw asCoachError(error);
  }
}

/** What the coach uses until the user picks something else in Settings. */
const PREFERRED = { slug: 'gpt-6.2-sol', effort: 'high' };

/** The saved choice when the account still offers it, then the preferred model, then the account's first. */
export async function activeModel(): Promise<{ model: CoachModel; effort: string }> {
  const [list, { model: slug, effort }] = await Promise.all([models(), readConnection()]);
  const named = (name: string | undefined) => list.find((m) => m.slug === name);
  const model = named(slug) ?? named(PREFERRED.slug) ?? list[0]!;
  const wanted = effort ?? (model.slug === PREFERRED.slug ? PREFERRED.effort : undefined);
  return { model, effort: wanted && model.efforts.includes(wanted) ? wanted : model.defaultEffort };
}

export async function chooseModel(slug: string, effort: string) {
  const model = (await models()).find((m) => m.slug === slug);
  if (!model || !model.efforts.includes(effort)) throw new CoachError('model');
  await updateConnection((c) => {
    c.model = slug;
    c.effort = effort;
  });
}

/** Signs out here, then asks OpenAI to revoke the grant. Returns whether that was confirmed. */
export async function disconnect(): Promise<boolean> {
  const { tokens, clientId } = await readConnection();
  await updateConnection((c) => {
    // Forget the account as well, so that another one can be used next.
    c.tokens = undefined;
    c.clientId = undefined;
    c.subject = undefined;
    c.email = undefined;
    c.generation++;
  });
  if (!tokens?.refreshToken || !clientId) return true;
  try {
    const { revocation_endpoint: endpoint } = await discover();
    if (!endpoint || new URL(endpoint).origin !== AUTH_ORIGIN) return false;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        token: tokens.refreshToken,
        token_type_hint: 'refresh_token',
        client_id: clientId,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
