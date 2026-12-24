import { CompanySignInPass } from '@open-lms/contracts';
import type { NextRequest, NextResponse } from 'next/server';
import { PROBLEM_PATH, postTo, sendTo, sendToProblem } from '../../_auth/answers';
import {
  ATTEMPT_COOKIE,
  newAttempt,
  unpackAttempts,
  writeAttempts,
  type Entry,
} from '../../_auth/attempt';
import { keptSignInWays } from '../../_auth/kept-sign-in-ways';
import { authorizationUrl, endSession, type SignInHints } from '../../_auth/oidc';
import { signInSettings, type SignInSettings } from '../../_auth/settings';
import { REFRESH_TOKEN_COOKIE, clearTokens } from '../../_auth/token-cookies';
import { agreeToInvite } from '../../_lms/invite-consent';
import { isSameOrigin } from '../../learner-api/learner-route';

const MAX_HINT = 254;
const FORBIDDEN = 403;

/** SignInForm sends the problem page's own path and query back as returnTo. */
function retryFor(asked: string | null, entries: Entry[]): Entry | undefined {
  if (!asked?.startsWith(`${PROBLEM_PATH}?`)) {
    return undefined;
  }
  const id = new URLSearchParams(asked.slice(PROBLEM_PATH.length)).get('retry');
  return entries.find((entry) => 'retry' in entry && entry.retry === id);
}

function begin(
  request: NextRequest,
  settings: SignInSettings,
  asked: string | null,
  hints: SignInHints & { email?: string; signInPass?: string },
): NextResponse {
  const entries = unpackAttempts(request.cookies.get(ATTEMPT_COOKIE)?.value);
  const retry = retryFor(asked, entries);
  const attempt = newAttempt(retry?.returnTo ?? asked);
  const address = authorizationUrl(settings, {
    ...attempt,
    provider: hints.provider,
    again: hints.again,
  });
  const response = hints.email
    ? postTo(address, {
        login_hint: hints.email,
        // An existing session may belong to somebody else.
        ...(hints.signInPass ? { lms_sign_in_pass: hints.signInPass, prompt: 'login' } : {}),
      })
    : sendTo(address);
  const others = entries.filter((entry) => entry !== retry);
  writeAttempts(response.cookies, [attempt, ...others], request.cookies);
  return response;
}

/** From "Your account": a change there needs a sign-in from a moment ago. */
function againFor(query: URLSearchParams): SignInHints['again'] {
  if (query.get('setup') === 'two-step') {
    return 'two-step';
  }
  return query.get('again') === '1' ? 'only' : undefined;
}

/** `?returnTo=` is the page to open afterwards. `provider` is an optional hint. */
export function GET(request: NextRequest): Response {
  const settings = signInSettings();
  if (settings === null) {
    return sendToProblem('not_configured');
  }
  const query = request.nextUrl.searchParams;
  return begin(request, settings, query.get('returnTo'), {
    provider: query.get('provider')?.slice(0, MAX_HINT),
    again: againFor(query),
  });
}

/** Only the LMS add-on knows to keep a pass out of Keycloak's restart cookie. */
async function supportedPass(value: FormDataEntryValue | null | undefined) {
  const pass = CompanySignInPass.safeParse(value);
  if (!pass.success) {
    return undefined;
  }
  const ways = await keptSignInWays();
  return ways.kind === 'known' && ways.signInPass ? pass.data : undefined;
}

/**
 * A pass signs in the person who joined a moment ago. Keycloak refuses it while anybody else is
 * signed in with this browser, as an admin who opens an invite on their own computer is.
 */
async function endOther(request: NextRequest, settings: SignInSettings): Promise<boolean> {
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
  return refreshToken !== undefined && (await endSession(settings, refreshToken));
}

/** The email and optional pass go on in the body, so no address ever has them. */
export async function POST(request: NextRequest): Promise<Response> {
  if (!isSameOrigin(request)) {
    return new Response(null, { status: FORBIDDEN });
  }
  const settings = signInSettings();
  if (settings === null) {
    return sendToProblem('not_configured');
  }
  const form = await request.formData().catch(() => null);
  const field = (name: string): string => {
    const value = form?.get(name);
    return typeof value === 'string' ? value.trim() : '';
  };
  const email = field('email').slice(0, MAX_HINT);
  const signInPass = email ? await supportedPass(form?.get('signInPass')) : undefined;
  const returnTo = field('returnTo');
  const ended = signInPass ? await endOther(request, settings) : false;
  const response = begin(request, settings, returnTo, { email, signInPass });
  if (ended) {
    clearTokens(response.cookies);
  }
  agreeToInvite(response.cookies, returnTo);
  return response;
}
