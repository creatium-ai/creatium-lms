import 'server-only';
import { setupAddress } from '@open-lms/contracts/desktop';
import { LEARNER_HOME } from '../(learner)/_ui/routes';
import { learnersLink } from '../_lms/learners-link';

/**
 * The learner's own page, for a camera and for the phone app. The root of a site would send who is
 * signed out to the admin area. Null where a phone could not reach it.
 */
export function phoneAddress(link: string | null): string | null {
  const isShared = link?.endsWith(LEARNER_HOME) && new URL(link).pathname === LEARNER_HOME;
  if (link && isShared) {
    return setupAddress(new URL(link).origin) && link;
  }
  return link && setupAddress(link);
}

export const phoneHome = async (): Promise<string | null> => phoneAddress(await learnersLink());
