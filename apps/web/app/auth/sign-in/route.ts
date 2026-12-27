import type { NextRequest } from 'next/server';
import { sendToProblem } from '../../_auth/answers';
import { begin, beginAs } from '../../_auth/begin';
import type { SignInHints } from '../../_auth/oidc';
import { signInSettings } from '../../_auth/settings';
import { smallForm } from '../../_auth/small-form';
import { agreeToInvite } from '../../_lms/invite-consent';
import { isSameOrigin } from '../../learner-api/learner-route';

const MAX_HINT = 254;
const FORBIDDEN = 403;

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
  const returnTo = field('returnTo');
  const response = await beginAs(request, settings, returnTo, {
    email,
    signInPass: form?.get('signInPass'),
    usePassword: field('usePassword') === '1',
    company: field('company'),
  });
  agreeToInvite(response.cookies, returnTo);
  return response;
}
