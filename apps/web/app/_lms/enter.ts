import 'server-only';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import type { NextResponse } from 'next/server';
import { LEARNER_HOME } from '../(learner)/_ui/routes';
import { fetchMe, type MeResult } from '../_api/me';
import { sendTo } from '../_auth/answers';
import { apiBaseUrl, getAccessToken, isRenewalPending } from '../_auth/session';
import { offersAdminArea } from '../admin/_guard/two-step';
import { ADMIN_HOME } from '../admin/_menu/menu';
import { rememberLms } from './open-lms';

/** A call about one LMS that is named here, whatever the browser says. */
export const askingAs = async (company: Record<string, string>) => ({
  token: await getAccessToken(),
  renewalPending: await isRenewalPending(),
  baseUrl: apiBaseUrl(),
  company,
});

/** Asks who the person is in one LMS: the one of an invite they take, else the one named open. */
export async function whoIn({
  open,
  invite,
}: {
  open?: string;
  invite?: string;
}): Promise<MeResult> {
  const company: Record<string, string> = {
    ...(open ? { [COMPANY_HEADERS.open]: open } : {}),
    ...(invite ? { [COMPANY_HEADERS.invite]: invite } : {}),
  };
  return fetchMe(await askingAs(company));
}

/**
 * Opens the LMS the API answered for, at the admin area when the person has one there. Someone who
 * asked for their learning gets that. `adminAt` is the page of the admin area, if not its home,
 * and `learnerAt` the learner's.
 */
export function enter(
  who: MeResult,
  home?: string,
  adminAt: (organisationId: string) => string = () => ADMIN_HOME,
  learnerAt = LEARNER_HOME,
): NextResponse {
  if (who.kind !== 'ok') {
    // The learner home says what is wrong, or asks to sign in.
    return sendTo(LEARNER_HOME);
  }
  const admin = home !== LEARNER_HOME && offersAdminArea(who.me);
  const response = sendTo(admin ? adminAt(who.me.organisationId) : learnerAt);
  rememberLms(response.cookies, who.me.organisationId);
  return response;
}
