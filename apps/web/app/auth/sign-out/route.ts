import type { NextRequest } from 'next/server';
import { LEARNER_HOME } from '../../(learner)/_ui/routes';
import { sendTo } from '../../_auth/answers';
import { endSession, signOutUrl } from '../../_auth/oidc';
import { safeReturnTo } from '../../_auth/return-to';
import { signInSettings } from '../../_auth/settings';
import { smallForm } from '../../_auth/small-form';
import { REFRESH_TOKEN_COOKIE, clearTokens } from '../../_auth/token-cookies';
import { companyLeft } from '../../_lms/company-left';
import { forgetLms } from '../../_lms/open-lms';
import { isSameOrigin } from '../../learner-api/learner-route';

const FORBIDDEN = 403;

/** Where the two account menus end. The admin's sends no page. */
const FROM_A_MENU: readonly string[] = ['/', LEARNER_HOME];

/** The page the form names. */
async function returnToOf(request: NextRequest): Promise<string> {
  const form = await smallForm(request);
  const value = form?.get('returnTo');
  return safeReturnTo(typeof value === 'string' ? value : null);
}

/**
 * Ends the session, and says where to go. From a menu that is the company's own address where it
 * has one, so the page to sign in again is theirs. Asked first: nobody knows it after that.
 */
async function leave(request: NextRequest): Promise<string> {
  const page = await returnToOf(request);
  if (!FROM_A_MENU.includes(page)) {
    return whereNext(request.cookies.get(REFRESH_TOKEN_COOKIE)?.value, page);
  }
  const { address, refreshToken } = await companyLeft(request);
  return whereNext(refreshToken, address === null ? page : `/${address}`);
}

async function whereNext(refreshToken: string | undefined, returnTo: string): Promise<string> {
  const settings = signInSettings();
  if (settings === null || (refreshToken && (await endSession(settings, refreshToken)))) {
    return returnTo;
  }
  // The session may still be open, also when this browser's own cookie has already run out.
  // Without this, the next person on a shared computer could sign in without a password.
  return signOutUrl(settings, returnTo);
}

/** Signs out here and in Keycloak. A POST from our own pages only, so no link can trigger it. */
export async function POST(request: NextRequest): Promise<Response> {
  if (!isSameOrigin(request)) {
    return new Response(null, { status: FORBIDDEN });
  }
  const response = sendTo(await leave(request));
  clearTokens(response.cookies);
  forgetLms(response.cookies);
  return response;
}
