import type { NextRequest } from 'next/server';
import { startVisit } from '../../../../_api/lti-shared';
import { sendTo, sendToProblem } from '../../../../_auth/answers';
import { isState, keepBrowserKey } from '../../../../_auth/lti-visit';
import { smallForm } from '../../../../_auth/small-form';

interface Context {
  params: Promise<{ sharedId: string }>;
}

/** Begins the way in: the browser goes to the other LMS, which says who the person is. */
async function begin(
  { params }: Context,
  sent: URLSearchParams | FormData | null,
): Promise<Response> {
  const { sharedId } = await params;
  const read = (name: string): string | undefined => {
    const value = sent?.get(name);
    return typeof value === 'string' && value !== '' ? value : undefined;
  };
  const started = await startVisit(sharedId, {
    issuer: read('iss') ?? '',
    loginHint: read('login_hint') ?? '',
    messageHint: read('lti_message_hint'),
    clientId: read('client_id'),
    deploymentId: read('lti_deployment_id'),
  });
  if (!started.ok) {
    return sendToProblem('other_lms');
  }
  const { location, browserKey } = started.data;
  const state = new URL(location).searchParams.get('state');
  if (!isState(state)) {
    return sendToProblem('other_lms');
  }
  const response = sendTo(location);
  keepBrowserKey(response.cookies, state, browserKey);
  return response;
}

// An LMS may send either (LTI Security Framework 5.1.1.1).
export const GET = (request: NextRequest, context: Context): Promise<Response> =>
  begin(context, request.nextUrl.searchParams);
export const POST = async (request: NextRequest, context: Context): Promise<Response> =>
  begin(context, await smallForm(request));
