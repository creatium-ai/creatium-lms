import 'server-only';
import { setupAddress } from '@open-lms/contracts/desktop';
import { LEARNER_HOME } from '../(learner)/_ui/routes';
import { learnersLink } from '../_lms/learners-link';

/** The address the phone app opens this LMS from. Null where a phone could not reach it. */
export async function phoneHome(): Promise<string | null> {
  const link = await learnersLink();
  const isShared = link?.endsWith(LEARNER_HOME) && new URL(link).pathname === LEARNER_HOME;
  return link && setupAddress(isShared ? new URL(link).origin : link);
}
