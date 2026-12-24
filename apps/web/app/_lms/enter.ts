import 'server-only';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { LEARNER_HOME } from '../(learner)/_ui/routes';
import { fetchMe, type MeResult } from '../_api/me';
import { sendTo } from '../_auth/answers';
import { apiBaseUrl, getAccessToken, isRenewalPending } from '../_auth/session';
import { offersAdminArea } from '../admin/_guard/two-step';
import { ADMIN_HOME } from '../admin/_menu/menu';
import { rememberLms } from './open-lms';

/** Asks who the person is in one LMS, whichever this browser has open. */
export async function whoIn(by: { open: string } | { invite: string }): Promise<MeResult> {
  const company: Record<string, string> =
    'open' in by ? { [COMPANY_HEADERS.open]: by.open } : { [COMPANY_HEADERS.invite]: by.invite };
  return fetchMe({
    token: await getAccessToken(),
    renewalPending: await isRenewalPending(),
    baseUrl: apiBaseUrl(),
    company,
  });
}

/** Opens the LMS the API answered for, at the admin area when the person has one there. */
export function enter(who: MeResult): Response {
  if (who.kind !== 'ok') {
    // The learner home says what is wrong, or asks to sign in.
    return sendTo(LEARNER_HOME);
  }
  const response = sendTo(offersAdminArea(who.me) ? ADMIN_HOME : LEARNER_HOME);
  rememberLms(response.cookies, who.me.organisationId);
  return response;
}
