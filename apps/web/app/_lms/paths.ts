export const MY_LMS_PATH = '/account/lms';
export const MY_LMS_TITLE = 'My LMSs';
/** Where the sign-up page sends someone with an account, to open their company or make it. */
export const WANTED_LMS_PATH = '/sign-up/open';
/** Shown once, right after sign-in, to those with more than one. */
export const CHOOSE_LMS_PATH = `${MY_LMS_PATH}/choose`;
export const CHOOSE_LMS_TITLE = 'Choose your LMS';
export const OPEN_NOW = 'Open now';
export const NEW_LMS_PATH = `${MY_LMS_PATH}/new`;
export const NEW_LMS_TITLE = 'New LMS';

/** Asks to go on with the setup of an LMS that was just made. */
export const OPEN_SETUP = ['setup', 'new'] as const;

/**
 * Opens one of the account's LMSs. Always a link the browser follows itself, never a page Next.js
 * reads ahead or puts in place: everything on the screen belongs to the LMS before it. `to` is
 * their home after sign-in, or a company link to Analytics or the course catalog.
 * `report` is a saved report in Analytics.
 * `course` is one to open there, and `item` one in that course.
 */
export const openLmsPath = (
  which:
    | { id: string; to?: string }
    | { address: string; to?: string; course?: string; item?: string; report?: string }
    | { address: string; desktop: 'admin' | '1' },
  { setup = false } = {},
): string => {
  const query = new URLSearchParams(which);
  if (setup) {
    query.set(...OPEN_SETUP);
  }
  return `${MY_LMS_PATH}/open?${query.toString()}`;
};
