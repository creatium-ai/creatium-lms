import type { NextRequest, NextResponse } from 'next/server';
import { coursePath, LEARNER_HOME } from '../../../../(learner)/_ui/routes';
import { sendTo, sendToProblem } from '../../../../_auth/answers';
import { endSession, signOutUrl } from '../../../../_auth/oidc';
import { signInSettings } from '../../../../_auth/settings';
import { smallForm } from '../../../../_auth/small-form';
import { REFRESH_TOKEN_COOKIE, writeVisit } from '../../../../_auth/token-cookies';
import {
  dropWaiting,
  ltiPath,
  waitingVisit,
  type WaitingVisit,
} from '../../../../_auth/waiting-visit';
import { isVisitor, whoIsHere } from '../../../../_auth/who-is-here';
import { forgetLms } from '../../../../_lms/open-lms';
import { isSameOrigin } from '../../../../learner-api/learner-route';

const FORBIDDEN = 403;

interface Context {
  params: Promise<{ sharedId: string }>;
}

/** The browser is that learner from now on, in one course. */
function letIn(sharedId: string, visit: WaitingVisit, location: string): NextResponse {
  const response = sendTo(location);
  writeVisit(response.cookies, visit.token);
  forgetLms(response.cookies);
  dropWaiting(response.cookies, sharedId);
  return response;
}

/**
 * Signs out who was here, as the sign-out button does. Signing out there ends the sign-in
 * everywhere. A visitor has none.
 */
async function pastSignIn(request: NextRequest, page: string): Promise<string> {
  const settings = signInSettings();
  if (settings === null) {
    return page;
  }
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
  const isOut = refreshToken
    ? await endSession(settings, refreshToken)
    : await isVisitor(request.cookies);
  return isOut ? page : signOutUrl(settings, page);
}

/** Lets the visitor in where nobody else is signed in. Otherwise the person is asked. */
export async function GET(request: NextRequest, { params }: Context): Promise<Response> {
  const { sharedId } = await params;
  const visit = waitingVisit(request.cookies);
  if (visit === null) {
    return sendToProblem('other_lms');
  }
  const here = await whoIsHere(request.cookies, visit.token);
  return typeof here === 'string'
    ? letIn(sharedId, visit, coursePath(visit.courseId))
    : sendTo(ltiPath(sharedId, 'ask'));
}

/** What the person chose. From our own page only, so no other site can choose for them. */
export async function POST(request: NextRequest, { params }: Context): Promise<Response> {
  if (!isSameOrigin(request)) {
    return new Response(null, { status: FORBIDDEN });
  }
  const { sharedId } = await params;
  const answer = (await smallForm(request))?.get('answer');
  const visit = waitingVisit(request.cookies);
  if (answer !== 'open') {
    const response = sendTo(LEARNER_HOME);
    dropWaiting(response.cookies, sharedId);
    return response;
  }
  if (visit === null) {
    return sendToProblem('other_lms');
  }
  return letIn(sharedId, visit, await pastSignIn(request, coursePath(visit.courseId)));
}
