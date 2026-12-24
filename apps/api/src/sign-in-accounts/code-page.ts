import { createHash, randomBytes } from 'node:crypto';
import { type AccountSettings } from './settings.js';

/** The page says so itself, only while it offers a code to marked accounts. */
const OFFERED = 'X-LMS-Code-Sign-In';
const TIMEOUT_MS = 4000;
const random = (): string => randomBytes(32).toString('base64url');

/** The public sign-in page, opened the way the web app opens it. */
function pageAddress({ baseUrl, realm }: AccountSettings, webOrigin: string): string {
  const page = `${baseUrl}/realms/${encodeURIComponent(realm)}/protocol/openid-connect/auth`;
  const query = new URLSearchParams({
    client_id: 'lms-web',
    redirect_uri: `${webOrigin}/auth/callback`,
    response_type: 'code',
    scope: 'openid',
    state: random(),
    code_challenge: createHash('sha256').update(random()).digest('base64url'),
    code_challenge_method: 'S256',
  });
  return `${page}?${query.toString()}`;
}

/**
 * Whether an account without a password could sign in. It is asked of the sign-in page and not
 * read from a setting: the page knows whether our add-on is there, whether emailed codes are on
 * and whether it can send mail. Throws when the page does not answer.
 */
export async function codeIsOffered(
  settings: AccountSettings,
  webOrigin: string,
  send: typeof fetch = fetch,
): Promise<boolean> {
  const response = await send(pageAddress(settings, webOrigin), {
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await response.body?.cancel();
  if (response.status >= 500) {
    throw new Error(`The sign-in page answered ${response.status}`);
  }
  return response.ok && response.headers.get(OFFERED) === '1';
}
