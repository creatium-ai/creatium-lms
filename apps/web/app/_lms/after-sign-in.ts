import 'server-only';
import { LEARNER_HOME } from '../(learner)/_ui/routes';
import { SITE_SIGN_IN_PATH } from '../admin/_entry/copy';
import { ADMIN_HOME } from '../admin/_menu/menu';
import { CHOOSE_LMS_PATH } from './paths';
import { sharesAccounts } from './shares-accounts';

const HOMES: readonly string[] = [ADMIN_HOME, LEARNER_HOME];
/** Addresses that belong to every LMS, so none was chosen by signing in at one of them. */
const SHARED: readonly string[] = ['/', SITE_SIGN_IN_PATH, ...HOMES];
const TO = 'to';

/**
 * The page to open after sign-in. From a shared address it is the choice of LMS, which leads
 * those with one LMS straight on. A company's address, an invite and any other page keep theirs.
 */
export function afterSignIn(returnTo: string): string {
  if (!sharesAccounts() || !SHARED.includes(returnTo)) {
    return returnTo;
  }
  return HOMES.includes(returnTo)
    ? `${CHOOSE_LMS_PATH}?${new URLSearchParams({ [TO]: returnTo }).toString()}`
    : CHOOSE_LMS_PATH;
}

/** The home the person asked for, when they need not choose. Any other address is ignored. */
export const wantedHome = (query: Record<string, unknown>): string | undefined =>
  HOMES.find((home) => home === query[TO]);
