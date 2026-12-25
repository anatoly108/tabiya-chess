import type { CoachModel, CoachStatus } from '../../shared/types.ts';
import { AUTH_ORIGIN, PLAN_SCOPE, RESOURCE, discover, parseTokens, postToken } from './auth.ts';
import { CoachError, asCoachError, coachFailure } from './errors.ts';
import { readConnection, updateConnection } from './store.ts';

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
  refreshing ??= refresh(clientId, tokens.refreshToken, tokens.idToken, generation).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function refresh(clientId: string, token: string, idToken: string, generation: number) {
  try {
    const response = await postToken({
      grant_type: 'refresh_token',
      client_id: clientId,
      refresh_token: token,
      resource: RESOURCE,
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: unknown };
      if (typeof body.error === 'string' && DEAD_REFRESH_TOKEN.has(body.error)) {
        await updateConnection((c) => {
          if (c.generation === generation) c.tokens = undefined;
        });
        throw new CoachError('connect');
      }
      throw coachFailure(response.status);
    }
    const next = parseTokens(await response.json(), idToken);
    await updateConnection((c) => {
      if (c.generation !== generation) throw new CoachError('connect');
      c.tokens = { ...next, refreshToken: next.refreshToken ?? token };
    });
    if (!next.scopes.includes(PLAN_SCOPE)) throw new CoachError('consent');
    return next.accessToken;
  } catch (error) {
    throw asCoachError(error);
  }
}

export async function status(): Promise<CoachStatus> {
  const { tokens, email, model, effort } = await readConnection();
  return {
    state: !tokens
      ? 'disconnected'
      : tokens.scopes.includes(PLAN_SCOPE)
        ? 'connected'
        : 'consent_required',
    email: tokens ? (email ?? null) : null,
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

let cache: { generation: number; expires: number; models: CoachModel[] } | null = null;

export async function models(): Promise<CoachModel[]> {
  const { generation } = await readConnection();
  if (cache && cache.generation === generation && cache.expires > Date.now()) return cache.models;
  const token = await accessToken();
  try {
    const response = await fetch(`${RESOURCE}/models`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw coachFailure(response.status);
    const list = parseModels(await response.json());
    if (!list.length) throw new CoachError('model');
    cache = { generation, expires: Date.now() + 10 * 60_000, models: list };
    return list;
  } catch (error) {
    throw asCoachError(error);
  }
}

/** The saved choice when the account still offers it, otherwise the account's first model. */
export async function activeModel(): Promise<{ model: CoachModel; effort: string }> {
  const [list, { model: slug, effort }] = await Promise.all([models(), readConnection()]);
  const model = list.find((m) => m.slug === slug) ?? list[0]!;
  return { model, effort: effort && model.efforts.includes(effort) ? effort : model.defaultEffort };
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
    c.tokens = undefined;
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
