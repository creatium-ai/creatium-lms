import { INVITE_LIMITS } from '@open-lms/contracts';

const PASSWORD_RULE = `Use ${INVITE_LIMITS.passwordMin} to ${INVITE_LIMITS.passwordMax} characters.`;

export const FIRST_ADMIN_COPY = {
  title: 'Welcome to your new LMS',
  lead: 'Create your admin account to start. It takes a minute.',
  cardTitle: 'Create your admin account',
  firstName: 'First name',
  lastName: 'Last name',
  email: 'Work email',
  password: 'Password',
  passwordHint: PASSWORD_RULE,
  examples: {
    firstName: 'Your first name',
    lastName: 'Your last name',
    email: 'you@company.com',
    password: 'Create a password',
  },
  show: 'Show',
  hide: 'Hide',
  create: 'Create account',
  creating: 'Creating',
  problems: {
    firstName: 'Enter your first name.',
    lastName: 'Enter your last name.',
    email: 'Enter a full email address.',
    password: PASSWORD_RULE,
  },
  noCode:
    'This page needs the link your install showed when it finished. Open that link to create your account.',
  wait: 'Too many tries. Wait a few minutes, then try again.',
  unavailable:
    'The sign-in service did not answer. It may still be starting. Try again in a minute.',
  created: 'Your account is ready',
  createdBody: 'Sign in with your email and new password.',
  signIn: 'Sign in',
  tooLate: 'This LMS already has an admin',
  tooLateBody: 'Sign in if that is you, or ask your administrator for an invite.',
  closed: 'This setup page has closed',
  closedBody:
    'For safety it stays open for four hours after the LMS starts. To open it again, restart the api service where the LMS is hosted, then reload this page.',
};
