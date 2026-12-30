import 'server-only';
import { setupAddress } from '@open-lms/contracts/desktop';
import { LEARNER_HOME } from '../(learner)/_ui/routes';
import { learnersLink } from '../_lms/learners-link';

/**
 * The learner page of an LMS, for a camera and for the mobile app. Its first page would send an admin,
 * and who is signed out of a site with one company, to the admin area.
 */
export const learnerPage = (home: string): string => home.replace(/\/$/, '') + LEARNER_HOME;

/** What the code on a home holds. Null where a phone could not reach it. */
export function phoneAddress(link: string | null): string | null {
  const isShared = link?.endsWith(LEARNER_HOME) && new URL(link).pathname === LEARNER_HOME;
  const home = link && setupAddress(isShared ? new URL(link).origin : link);
  return home && learnerPage(home);
}

export const phoneHome = async (): Promise<string | null> => phoneAddress(await learnersLink());
