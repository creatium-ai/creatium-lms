import { companyLimitMessage } from '@open-lms/contracts';
import { MY_COURSES_TITLE } from '../../(learner)/_ui/routes';
import { COMPANY_STATES, ERROR_BODY_WITH_REFERENCE } from './state-copy';

/** What stands around the text of every message, for admins and learners. */
export const MESSAGE_COPY = {
  tryAgain: 'Try again',
  checking: 'Checking again.',
  stillFails: 'That did not work. You can try again.',
  reload: COMPANY_STATES.company_changed.reload as string,
  signIn: 'Sign in',
  signOut: 'Sign out',
  toMyLearning: 'Go to my learning',
  toSignIn: 'Go to sign in',
  toHome: 'Go to Home',
  backTo: (place: string) => `Back to ${place}`,
  myCourses: MY_COURSES_TITLE as string,
  reference: 'Reference',
  copyReference: 'Copy reference',
  withReference: ERROR_BODY_WITH_REFERENCE,
  adminOf: (product: string) => `${product} admin`,
  peopleLimit: (limit: number) => companyLimitMessage('people', limit),
  /** The name of the tab for an address nothing lives at. */
  noPage: 'Page not found',
  noAdminPage: {
    heading: 'This page does not exist',
    title: 'Nothing lives at this address',
    body: 'The link may be old or mistyped. The menu shows everything you can open.',
  },
};
