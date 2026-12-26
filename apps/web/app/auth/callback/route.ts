import type { NextRequest } from 'next/server';
import { sendTo, sendToProblem, type SignInProblem } from '../../_auth/answers';
import { ATTEMPT_COOKIE, findAttempt, writeAttempts } from '../../_auth/attempt';
import { exchangeCode, randomToken } from '../../_auth/oidc';
import { signInSettings } from '../../_auth/settings';
import { fitsInCookies, holdsSignIn, writeTokens } from '../../_auth/token-cookies';
import { afterSignIn } from '../../_lms/after-sign-in';

/** Keycloak sends the browser back here with a one-time code and the state from this tab. */
export async function GET(request: NextRequest): Promise<Response> {
  const settings = signInSettings();
  if (settings === null) {
    return sendToProblem('not_configured');
  }
  const query = request.nextUrl.searchParams;
  const match = findAttempt(request.cookies.get(ATTEMPT_COOKIE)?.value, query.getAll('state'));
  if (match === null) {
    // Mostly the browser's Back after a sign-in that worked. The start address renews a sign-in and
    // checks it as every page does, and shows the sign-in page when it has ended.
    return holdsSignIn(request.cookies) ? sendTo('/') : sendToProblem('failed');
  }
  const { attempt, entries } = match;

  // Only a fresh random reference goes in the problem page's address.
  const fail = (reason: SignInProblem): Response => {
    const retry = randomToken();
    const saved = { retry, returnTo: attempt.returnTo, startedAt: attempt.startedAt };
    const response = sendToProblem(reason, retry);
    const next = entries.map((entry) => (entry === attempt ? saved : entry));
    writeAttempts(response.cookies, next, request.cookies);
    return response;
  };
  const code = query.get('code');
  if (!code || query.has('error')) {
    return fail('failed');
  }
  const result = await exchangeCode(settings, code, attempt.verifier);
  if (result.kind !== 'ok') {
    return fail(result.kind === 'refused' ? 'failed' : 'unavailable');
  }
  if (!fitsInCookies(result.tokens)) {
    return fail('failed');
  }
  const response = sendTo(afterSignIn(attempt.returnTo));
  writeTokens(response.cookies, result.tokens);
  const others = entries.filter((entry) => entry !== attempt);
  writeAttempts(response.cookies, others, response.cookies);
  return response;
}
