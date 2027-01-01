import { z } from 'zod';
import { failureOf, isAppUnknown, refusalOf } from './oauth-refusals.js';
import { bodyOf, REQUEST_MS } from './read-json.js';
import {
  ConnectorError,
  type PersonalProvider,
  type ProviderApp,
  type TokenRenewed,
} from './types.js';

/** What differs between providers that people sign in to with OAuth 2.0. */
export interface OAuthSettings {
  authorizeUrl: string;
  tokenUrl: string;
  /** Absent when the provider has no address for it. */
  revokeUrl?: string;
  /** The provider only takes that from the app itself, so the call holds its secret too. */
  revokeAsApp?: boolean;
  /** How the token address wants to be asked. A form, unless this says JSON. */
  tokenBody?: 'json';
  /** The app's id and secret go in a header, not in the body. */
  appInHeader?: boolean;
  scopes: readonly string[];
  /** Asked for, but never named in the provider's answer. */
  unnamedScopes?: readonly string[];
  /** Anything else the provider wants on its sign-in address. */
  extra?: Record<string, string>;
}

const Tokens = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  /** Older apps at one provider get a list. */
  scope: z.union([z.string(), z.array(z.string()).transform((all) => all.join(' '))]).optional(),
  /** Where this account's data is, at a provider that has an address per company. */
  instance_url: z.string().optional(),
});
export function signInUrl(
  { authorizeUrl, scopes, extra }: OAuthSettings,
  { clientId, returnUrl, state, challenge }: Parameters<PersonalProvider['signInUrl']>[0],
): string {
  const url = new URL(authorizeUrl);
  url.search = new URLSearchParams({
    ...extra,
    client_id: clientId,
    redirect_uri: returnUrl,
    response_type: 'code',
    ...(scopes.length > 0 && { scope: scopes.join(' ') }),
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).toString();
  return url.href;
}

interface Reply {
  ok: boolean;
  status: number;
  json: unknown;
}
const wholeReply = async (res: Response, signal: AbortSignal): Promise<Reply> => ({
  ok: res.ok,
  status: res.status,
  json: await bodyOf(res, signal),
});

/** One POST of a form. What the answer holds is never put in an error. */
export function postForm(
  url: string,
  form: Record<string, string>,
  signal: AbortSignal,
): Promise<Reply> {
  return post(url, form, signal, wholeReply);
}

async function post<T>(
  url: string,
  form: Record<string, string>,
  signal: AbortSignal,
  read: (res: Response, signal: AbortSignal) => Promise<T>,
  { json, app }: { json?: boolean; app?: ProviderApp } = {},
): Promise<T> {
  const limit = AbortSignal.any([signal, AbortSignal.timeout(REQUEST_MS)]);
  const basic = app && btoa(`${app.clientId}:${app.clientSecret}`);
  try {
    const res = await fetch(url, {
      method: 'POST',
      body: json ? JSON.stringify(form) : new URLSearchParams(form),
      headers: {
        accept: 'application/json',
        ...(json && { 'content-type': 'application/json' }),
        ...(basic && { authorization: `Basic ${basic}` }),
      },
      redirect: 'error',
      signal: limit,
    });
    return await read(res, limit);
  } catch {
    throw new ConnectorError('unavailable');
  }
}

function sendGrant(
  { tokenUrl, tokenBody, appInHeader }: OAuthSettings,
  app: ProviderApp,
  grant: Record<string, string>,
  signal: AbortSignal,
): Promise<Reply> {
  const named = { client_id: app.clientId, client_secret: app.clientSecret };
  return post(tokenUrl, appInHeader ? grant : { ...grant, ...named }, signal, wholeReply, {
    json: tokenBody === 'json',
    app: appInHeader ? app : undefined,
  });
}

async function askTokens(
  settings: OAuthSettings,
  app: ProviderApp,
  grant: Record<string, string>,
  signal: AbortSignal,
) {
  const { ok, status, json } = await sendGrant(settings, app, grant, signal);
  // GitHub may say no with a status that says yes.
  if (!ok || refusalOf(json)) {
    throw failureOf(status, json);
  }
  const tokens = Tokens.safeParse(json);
  if (!tokens.success) {
    throw new ConnectorError('unavailable');
  }
  return tokens.data;
}

// Microsoft may name a scope by its full address, or in other capitals.
const plainScope = (scope: string) =>
  scope.toLowerCase().replace('https://graph.microsoft.com/', '');

// An answer that names no scopes means that all of them were given (RFC 6749, 5.1).
function isAllowed({ scopes, unnamedScopes = [] }: OAuthSettings, answer?: string): boolean {
  const given = answer?.split(' ').map(plainScope);
  const needed = scopes.filter((scope) => !unnamedScopes.includes(scope)).map(plainScope);
  return !given || needed.every((scope) => given.includes(scope));
}

const codeGrant = ({ code, verifier, returnUrl }: Parameters<PersonalProvider['finish']>[1]) => ({
  grant_type: 'authorization_code',
  code,
  code_verifier: verifier,
  redirect_uri: returnUrl,
});

/**
 * Whether the provider says that it does not know this app. It is asked with a code that nobody was
 * given, so nothing can come of it. Some look at the code first and say nothing about the app: false.
 */
export async function refusesApp(
  settings: OAuthSettings,
  app: ProviderApp,
  returnUrl: string,
  signal: AbortSignal,
): Promise<boolean> {
  const grant = codeGrant({ code: 'not-a-code', verifier: 'n'.repeat(43), returnUrl });
  const { json } = await sendGrant(settings, app, grant, signal);
  return isAppUnknown(json);
}

/** The lasting token for a finished sign-in. A person can untick a permission, so it is checked. */
export async function finishSignIn(
  settings: OAuthSettings,
  app: ProviderApp,
  { code, verifier, returnUrl }: Parameters<PersonalProvider['finish']>[1],
  signal: AbortSignal,
): Promise<string> {
  const tokens = await askTokens(settings, app, codeGrant({ code, verifier, returnUrl }), signal);
  if (!tokens.refresh_token || !isAllowed(settings, tokens.scope)) {
    throw new ConnectorError('missing_access');
  }
  return tokens.refresh_token;
}

/** A token for right now only. None that lasts is asked for, and one that comes anyway is dropped. */
export async function finishOnce(
  ...[settings, app, answer, signal]: Parameters<typeof finishSignIn>
): Promise<string> {
  const { access_token: token, scope } = await askTokens(settings, app, codeGrant(answer), signal);
  if (!isAllowed(settings, scope)) {
    throw new ConnectorError('missing_access');
  }
  return token;
}

/** A short-lived token to read with. */
export interface Access {
  token: string;
  instanceUrl?: string;
}

export async function accessWith(
  settings: OAuthSettings,
  app: ProviderApp,
  refreshToken: string,
  { signal, renewed }: { signal: AbortSignal; renewed?: TokenRenewed },
): Promise<Access> {
  const grant = { grant_type: 'refresh_token', refresh_token: refreshToken };
  const answer = await askTokens(settings, app, grant, signal);
  if (answer.refresh_token && answer.refresh_token !== refreshToken) {
    await renewed?.(answer.refresh_token);
  }
  return { token: answer.access_token, instanceUrl: answer.instance_url };
}

export async function revokeToken(
  { revokeUrl, revokeAsApp }: OAuthSettings,
  token: string,
  signal: AbortSignal,
  app?: ProviderApp,
): Promise<void> {
  if (!revokeUrl || (revokeAsApp && !app)) {
    throw new ConnectorError('unavailable');
  }
  const asApp = revokeAsApp &&
    app && {
      client_id: app.clientId,
      client_secret: app.clientSecret,
      token_type_hint: 'refresh_token',
    };
  // Only the status counts (RFC 7009, 2.2): the body may well be empty.
  const statusOnly = async (res: Response) => {
    await res.body?.cancel();
    return res.ok;
  };
  if (!(await post(revokeUrl, { token, ...asApp }, signal, statusOnly))) {
    throw new ConnectorError('unavailable');
  }
}
