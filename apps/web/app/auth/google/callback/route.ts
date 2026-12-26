import type { GoogleSignInResponse } from '@open-lms/contracts';
import type { NextRequest, NextResponse } from 'next/server';
import type { ApiFailure } from '../../../_api/call';
import { askGoogle } from '../../../_api/google-sign-in';
import { sendTo, sendToProblem } from '../../../_auth/answers';
import { beginAs } from '../../../_auth/begin';
import {
  googleAttempts,
  keepGoogleAttempts,
  type GoogleAttempt,
} from '../../../_auth/google-attempt';
import { googleProblemPath, type GoogleProblem } from '../../../_auth/google-problem';
import { signInSettings, type SignInSettings } from '../../../_auth/settings';
import { readAccessToken, REFRESH_TOKEN_COOKIE } from '../../../_auth/token-cookies';
import { GOOGLE_COMPANY_PATH, keepGoogleCompany } from '../../../_lms/google-company';

const MAX_CODE = 2048;

function problemOf({ code }: ApiFailure): GoogleProblem {
  if (code === 'too_many_requests') {
    return 'wait';
  }
  return code === 'validation_failed' ? 'failed' : 'unavailable';
}

/** What the API found, as the next page. */
async function goOn(
  request: NextRequest,
  settings: SignInSettings,
  { from, returnTo, company = '' }: GoogleAttempt,
  answer: GoogleSignInResponse,
): Promise<NextResponse> {
  switch (answer.kind) {
    case 'sign_in':
      return beginAs(request, settings, returnTo, answer);
    case 'code':
      return beginAs(request, settings, returnTo, { email: answer.email });
    case 'company': {
      const response = sendTo(GOOGLE_COMPANY_PATH);
      const { email, ticket } = answer;
      keepGoogleCompany(response.cookies, { email, ticket, name: company });
      return response;
    }
    default:
      return sendTo(googleProblemPath(answer.kind, from));
  }
}

const asking = ({ verifier, nonce, signUp, invite }: GoogleAttempt, code: string) => ({
  code,
  verifier,
  nonce,
  ...(invite ? { invite } : signUp && { signUp }),
});

async function finish(
  request: NextRequest,
  settings: SignInSettings,
  attempt: GoogleAttempt,
): Promise<NextResponse> {
  const { from, invite } = attempt;
  const query = request.nextUrl.searchParams;
  const code = query.get('code') ?? '';
  if (query.has('error') || code === '' || code.length > MAX_CODE) {
    // Pressing "Cancel" at Google is no problem to report. They are back where they were.
    const cancelled = query.get('error') === 'access_denied';
    return sendTo(cancelled ? from : googleProblemPath('failed', from));
  }
  const answer = await askGoogle(asking(attempt, code));
  if (answer.ok) {
    return goOn(request, settings, attempt, answer.data);
  }
  // The page of the invite says itself what became of its link.
  const gone = invite && answer.failure.code === 'not_found';
  return sendTo(gone ? from : googleProblemPath(problemOf(answer.failure), from));
}

/**
 * Google sends the browser back here. Only the browser that pressed the button holds the state, so
 * nobody can be signed in to somebody else's account by a link. Each attempt works once.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const settings = signInSettings();
  if (settings === null) {
    return sendToProblem('not_configured');
  }
  const states = request.nextUrl.searchParams.getAll('state');
  const attempts = googleAttempts(request.cookies);
  const attempt = states.length === 1 && attempts.find(({ state }) => state === states[0]);
  if (!attempt) {
    // Back or a reload after it worked: they are in.
    const { cookies } = request;
    const signedIn = readAccessToken(cookies) || cookies.get(REFRESH_TOKEN_COOKIE)?.value;
    return sendTo(signedIn ? '/' : googleProblemPath('failed', '/'));
  }
  const response = await finish(request, settings, attempt);
  keepGoogleAttempts(
    response.cookies,
    attempts.filter((other) => other !== attempt),
    request.cookies,
  );
  return response;
}
