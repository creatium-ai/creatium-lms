import { CompanySignInPass, CompanySlug } from '@open-lms/contracts';
import type { NextRequest, NextResponse } from 'next/server';
import { companyAddresses } from '../../_api/company';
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
import { smallForm } from '../../_auth/small-form';
import { REFRESH_TOKEN_COOKIE, clearTokens } from '../../_auth/token-cookies';
import { agreeToInvite } from '../../_lms/invite-consent';
import { forgetLms } from '../../_lms/open-lms';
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

interface Typed {
  /** From an invite, whose own address names no company. */
  company?: unknown;
  email?: string;
  signInPass?: string;
  usePassword?: boolean;
}

/** What Keycloak gets in the body: nothing for a plain link to the sign-in page. */
const inBody = ({ email, signInPass, usePassword }: Typed): Record<string, string> => ({
  ...(email ? { login_hint: email } : {}),
  // An existing session may belong to somebody else.
  ...(email && signInPass ? { lms_sign_in_pass: signInPass, prompt: 'login' } : {}),
  ...(usePassword ? { lms_use_password: '1' } : {}),
});

const companyNamed = (slug: unknown): string | undefined =>
  companyAddresses() ? CompanySlug.safeParse(slug).data : undefined;

/** The company whose own address the sign-in goes back to. */
const companyOf = (returnTo: string): string | undefined =>
  companyNamed(returnTo.split(/[/?#]/)[1]);

function begin(
  request: NextRequest,
  settings: SignInSettings,
  asked: string | null,
  hints: SignInHints & Typed,
): NextResponse {
  const entries = unpackAttempts(request.cookies.get(ATTEMPT_COOKIE)?.value);
  const retry = retryFor(asked, entries);
  const attempt = newAttempt(retry?.returnTo ?? asked);
  const address = authorizationUrl(settings, {
    ...attempt,
    provider: hints.provider,
    again: hints.again,
    company: companyOf(attempt.returnTo) ?? companyNamed(hints.company),
  });
  const body = inBody(hints);
  const response = Object.keys(body).length > 0 ? postTo(address, body) : sendTo(address);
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
 * Whoever was signed in here before has to go first. Keycloak takes no pass while somebody is signed
 * in: it asks for that person's code instead, and the new company's admin ends in the old company.
 */
async function signOutForPass(
  request: NextRequest,
  settings: SignInSettings,
  response: NextResponse,
): Promise<void> {
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
  if (refreshToken && (await endSession(settings, refreshToken))) {
    clearTokens(response.cookies);
    forgetLms(response.cookies);
  }
}

/** The email and optional sign-up pass go on in the body, so no address ever has them. */
export async function POST(request: NextRequest): Promise<Response> {
  if (!isSameOrigin(request)) {
    return new Response(null, { status: FORBIDDEN });
  }
  const settings = signInSettings();
  if (settings === null) {
    return sendToProblem('not_configured');
  }
  const form = await smallForm(request);
  const field = (name: string): string => {
    const value = form?.get(name);
    return typeof value === 'string' ? value.trim() : '';
  };
  const email = field('email').slice(0, MAX_HINT);
  const signInPass = email ? await supportedPass(form?.get('signInPass')) : undefined;
  const returnTo = field('returnTo');
  const usePassword = field('usePassword') === '1';
  const typed = { email, signInPass, usePassword, company: field('company') };
  const response = begin(request, settings, returnTo, typed);
  if (signInPass) {
    await signOutForPass(request, settings, response);
  }
  agreeToInvite(response.cookies, returnTo);
  return response;
}
