import type { NextRequest } from 'next/server';
import { sendTo, sendToProblem } from '../../_auth/answers';
import { googleUrl, keptGoogle } from '../../_auth/google';
import { googleAttempts, keepGoogleAttempts, newGoogleAttempt } from '../../_auth/google-attempt';
import { googleProblemPath } from '../../_auth/google-problem';
import { signInSettings } from '../../_auth/settings';
import { smallForm } from '../../_auth/small-form';
import { agreeToInvite } from '../../_lms/invite-consent';
import { isSameOrigin } from '../../learner-api/learner-route';

const FORBIDDEN = 403;

/** The button "Continue with Google". A form of ours only, so another site cannot start it. */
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
  const attempt = newGoogleAttempt({
    from: field('from') || field('returnTo'),
    returnTo: field('returnTo'),
    signUp: field('signUp') === '1',
    invite: field('invite'),
    company: field('company'),
  });
  const google = await keptGoogle();
  if (google === null) {
    return sendTo(googleProblemPath('unavailable', attempt.from));
  }
  const response = sendTo(googleUrl(google, settings.webUrl, attempt));
  keepGoogleAttempts(
    response.cookies,
    [attempt, ...googleAttempts(request.cookies)],
    request.cookies,
  );
  agreeToInvite(response.cookies, attempt.returnTo);
  return response;
}
