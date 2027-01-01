import type { NextRequest, NextResponse } from 'next/server';
import { finishVisit } from '../../../../_api/lti-shared';
import { sendTo, sendToProblem } from '../../../../_auth/answers';
import { browserKeyOf, dropBrowserKey, isState } from '../../../../_auth/lti-visit';
import { smallForm } from '../../../../_auth/small-form';
import { keepWaiting, ltiPath } from '../../../../_auth/waiting-visit';

/** What the other LMS signs can be 32 KB, and the form writes some signs as three. */
const MAX_BYTES = 64 * 1024;

interface Context {
  params: Promise<{ sharedId: string }>;
}

/**
 * Asks the API whether the answer is right. Our own cookies do not come along with a form of another
 * site, so the next address looks who is here, and asks before it changes who is signed in.
 */
async function takeAnswer(
  sharedId: string,
  sent: { state: string; idToken: string; browserKey: string },
): Promise<NextResponse> {
  const opened = await finishVisit(sharedId, sent);
  if (!opened.ok) {
    return sendToProblem('other_lms');
  }
  const response = sendTo(ltiPath(sharedId, 'continue'));
  keepWaiting(response.cookies, sharedId, opened.data);
  return response;
}

/** The other LMS sends the browser back here, with what it signed about the person. */
export async function POST(request: NextRequest, { params }: Context): Promise<Response> {
  const form = await smallForm(request, MAX_BYTES);
  const state = form?.get('state');
  const idToken = form?.get('id_token');
  if (!isState(state) || typeof idToken !== 'string') {
    return sendToProblem('other_lms');
  }
  const browserKey = browserKeyOf(request.cookies, state);
  const response = await takeAnswer((await params).sharedId, { state, idToken, browserKey });
  dropBrowserKey(response.cookies, state);
  return response;
}
