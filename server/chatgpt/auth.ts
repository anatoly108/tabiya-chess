// "Sign in with ChatGPT" for a local app: an OAuth code flow with PKCE on the loopback address.
// https://developers.openai.com/siwc/token-sharing-open-source/sign-in
import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';
import { z } from 'zod';
import { readConnection, updateConnection, type Tokens } from './store.ts';

export const AUTH_ORIGIN = 'https://auth.openai.com';
export const RESOURCE = 'https://api.openai.com/v1';
export const PLAN_SCOPE = 'chatgpt.tokens.use.direct';
export const CALLBACK_PATH = '/api/chatgpt/callback';
const SCOPES = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`;
const TIMEOUT = 15_000;

type Attempt = {
  nonce: string;
  verifier: string;
  redirectUri: string;
  returnTo: string;
  expires: number;
  clientId?: string | undefined;
  subject?: string | undefined;
};
const attempts = new Map<string, Attempt>();
const secret = () => randomBytes(32).toString('base64url');

/** Only paths inside the app; anything else could send the browser elsewhere. */
const safeReturnPath = (path: string | undefined) =>
  path && /^\/(?![/\\])/.test(path) ? path : '/settings';

export async function beginSignIn(options: {
  port: number;
  origin: string;
  returnTo?: string | undefined;
  /** Forget the previous account and register again. */
  switchAccount?: boolean | undefined;
}): Promise<string> {
  const connection = await readConnection();
  const reuse = options.switchAccount ? undefined : connection.clientId;
  for (const [key, attempt] of attempts) if (attempt.expires <= Date.now()) attempts.delete(key);

  const state = secret();
  const nonce = secret();
  const verifier = secret();
  // OpenAI accepts 127.0.0.1 only, even when the app was opened through localhost.
  const redirectUri = `http://127.0.0.1:${options.port}${CALLBACK_PATH}`;
  attempts.set(state, {
    nonce,
    verifier,
    redirectUri,
    returnTo: options.origin + safeReturnPath(options.returnTo),
    expires: Date.now() + 10 * 60_000,
    clientId: reuse,
    subject: reuse ? connection.subject : undefined,
  });

  const url = new URL(`${AUTH_ORIGIN}/api/accounts/authorize`);
  const params: Record<string, string> = {
    client_id: reuse ?? 'dynamic_agent_client',
    ext_agent_host_id: connection.hostId,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: SCOPES,
    resource: RESOURCE,
    state,
    nonce,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  };
  if (!reuse) params['agent_name_hint'] = 'Tabiya';
  if (reuse && connection.tokens && !connection.tokens.scopes.includes(PLAN_SCOPE))
    params['prompt'] = 'consent';
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().optional(),
  id_token: z.string().optional(),
  expires_in: z.number().positive(),
  /** Left out when it is what was asked for, or had before. */
  scope: z.string().optional(),
  earliest_refresh_at: z.number().optional(),
});

export function parseTokens(value: unknown, previous?: Tokens): Tokens {
  const token = tokenSchema.parse(value);
  const idToken = token.id_token ?? previous?.idToken;
  if (!idToken) throw new Error('Missing identity token.');
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? previous?.refreshToken,
    idToken,
    scopes: token.scope?.split(/\s+/).filter(Boolean) ?? previous?.scopes ?? SCOPES.split(' '),
    expiresAt: Date.now() + token.expires_in * 1000,
    earliestRefreshAt: token.earliest_refresh_at ? token.earliest_refresh_at * 1000 : undefined,
  };
}

export const postToken = (body: Record<string, string>) =>
  fetch(`${AUTH_ORIGIN}/api/accounts/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(TIMEOUT),
  });

export async function discover() {
  const response = await fetch(`${AUTH_ORIGIN}/.well-known/openid-configuration`, {
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!response.ok) throw new Error('OpenAI identity discovery is unavailable.');
  const value = (await response.json()) as {
    issuer: string;
    jwks_uri: string;
    revocation_endpoint?: string;
  };
  if (value.issuer !== AUTH_ORIGIN || new URL(value.jwks_uri).origin !== AUTH_ORIGIN)
    throw new Error('Unexpected identity discovery document.');
  return value;
}

export type SignInResult = 'connected' | 'consent' | 'declined' | 'error';

/** Completes the flow. Returns where to send the browser, or null for an unknown attempt. */
export async function finishSignIn(callback: URL): Promise<string | null> {
  const params = callback.searchParams;
  const state = params.get('state') ?? '';
  const attempt = attempts.get(state);
  if (
    !attempt ||
    attempt.expires < Date.now() ||
    callback.origin + callback.pathname !== attempt.redirectUri
  )
    return null;
  attempts.delete(state);
  const back = (result: SignInResult) => {
    const url = new URL(attempt.returnTo);
    url.searchParams.set('chatgpt', result);
    return url.toString();
  };
  if (params.has('error')) return back(params.get('error') === 'access_denied' ? 'declined' : 'error');

  try {
    const issued = params.get('client_id');
    const clientId = attempt.clientId ?? issued;
    const code = params.get('code');
    if (!code || !clientId || clientId === 'dynamic_agent_client') throw new Error('Bad callback.');
    if (attempt.clientId && issued && issued !== attempt.clientId) throw new Error('Client changed.');

    const response = await postToken({
      grant_type: 'authorization_code',
      client_id: clientId,
      code,
      code_verifier: attempt.verifier,
      redirect_uri: attempt.redirectUri,
      resource: RESOURCE,
    });
    if (!response.ok) throw new Error('Token exchange failed.');
    const tokens = parseTokens(await response.json());

    const { jwks_uri } = await discover();
    const { payload } = await jwtVerify(
      tokens.idToken,
      createRemoteJWKSet(new URL(jwks_uri), { [customFetch]: fetch }),
      { issuer: AUTH_ORIGIN, audience: clientId, requiredClaims: ['exp', 'sub'] },
    );
    if (!payload.sub || payload['nonce'] !== attempt.nonce) throw new Error('Identity mismatch.');
    if (attempt.subject && attempt.subject !== payload.sub) throw new Error('Account changed.');

    await updateConnection((connection) => {
      connection.clientId = clientId;
      connection.subject = payload.sub;
      connection.email = typeof payload['email'] === 'string' ? payload['email'] : undefined;
      connection.tokens = tokens;
      connection.generation++;
    });
    return back(tokens.scopes.includes(PLAN_SCOPE) ? 'connected' : 'consent');
  } catch (error) {
    console.error('[chatgpt] Sign-in failed:', error instanceof Error ? error.message : 'unknown');
    return back('error');
  }
}
