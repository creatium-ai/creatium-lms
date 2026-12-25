import 'server-only';
import type { NextRequest } from 'next/server';
import { companyAddresses } from '../_api/company';
import { readMyLms } from '../_api/my-lms';
import { ACCESS_TOKEN_COOKIE, accessTokenOf } from '../_auth/access-cookie';
import { apiBaseUrl } from '../_auth/api-address';
import type { Tokens } from '../_auth/oidc';
import { renewOnce } from '../_auth/renew';
import { signInSettings } from '../_auth/settings';
import { REFRESH_TOKEN_COOKIE } from '../_auth/token-cookies';
import { companyHeaders } from './open-lms';

/** Someone is waiting to leave, and can do so without an answer. */
const PATIENCE_MS = 2000;

export interface CompanyLeft {
  /** The address of the company that is open, such as `north-1`. Null when it is not known. */
  address: string | null;
  /** The one that ends the session. Asking for the address may have replaced the browser's. */
  refreshToken: string | undefined;
}

async function renewed(refreshToken: string | undefined): Promise<Tokens | null> {
  const settings = refreshToken ? signInSettings() : null;
  if (!refreshToken || settings === null) {
    return null;
  }
  const result = await renewOnce(settings, refreshToken);
  return result.kind === 'ok' ? result.tokens : null;
}

async function addressOf(token: string): Promise<string | null> {
  const context = { token, baseUrl: apiBaseUrl(), company: await companyHeaders() };
  const mine = await readMyLms(context, PATIENCE_MS);
  return (mine.ok && mine.data.items.find(({ open }) => open)?.slug) || null;
}

/**
 * Which company somebody who signs out is leaving. Most people read for a while first, so the
 * access token has often run out by then, and `proxy.ts` renews nothing for the /auth routes.
 */
export async function companyLeft({ cookies }: NextRequest): Promise<CompanyLeft> {
  const refreshToken = cookies.get(REFRESH_TOKEN_COOKIE)?.value;
  if (!companyAddresses()) {
    return { address: null, refreshToken };
  }
  const tokens = cookies.has(ACCESS_TOKEN_COOKIE) ? null : await renewed(refreshToken);
  const token = tokens?.access_token ?? accessTokenOf(cookies);
  return {
    address: token === null ? null : await addressOf(token),
    refreshToken: tokens?.refresh_token ?? refreshToken,
  };
}
