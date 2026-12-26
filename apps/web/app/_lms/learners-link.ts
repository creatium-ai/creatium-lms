import 'server-only';
import { companyAddresses } from '../_api/company';
import { ownHost, usesHttps } from '../_auth/settings';
import { LEARNER_HOME } from '../(learner)/_ui/routes';
import { openAddress } from './address';

/**
 * The link an admin gives to the people who learn. Where companies have their own addresses it is
 * the company's; null when that cannot be read, because the root would ask for another LMS.
 */
export async function learnersLink(): Promise<string | null> {
  const host = ownHost();
  if (host === null) {
    return null;
  }
  const own = companyAddresses() ? await openAddress() : null;
  if (companyAddresses() && own === null) {
    return null;
  }
  return `${usesHttps() ? 'https' : 'http'}://${host}${own === null ? LEARNER_HOME : `/${own}`}`;
}
