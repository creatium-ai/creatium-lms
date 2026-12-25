import { INVITE_LIMITS } from '@open-lms/contracts';

export const INVITE_TITLE = 'Invite';
export const joinTitle = (organisation: string): string => `Join ${organisation}`;
export const CONTINUE = 'Continue to sign in';
/** One answer for an expired, cancelled or unknown link: it never says which. */
export const NOT_VALID = 'This invite link is no longer valid';
export const ASK_ADMIN = 'Ask your administrator for a new one.';
export const NOT_CHECKED = 'We could not check this invite';
export const TRY_LATER =
  'The server did not answer. Your link may still be fine: try again in a moment.';

/** In the address of the page, once the API refused the invite for the account signed in with. */
export const REFUSED = 'refused';
export const REFUSED_TITLE = 'This invite cannot be used with your account';
export const REFUSED_NOTE =
  'It may have ended, be for another email address, or be for an LMS your account cannot open. Ask the person who invited you for a new one.';
export const GO_ON = 'Go to my learning';

export const SIGN_IN = 'Sign in';
export const JOINED = "You've already joined";
export const JOINED_NOTE = 'This invite link has already been used. Sign in to continue.';

export const NAME = 'Your name';
export const NAME_EXAMPLE = 'First and last name';
export const NAME_PROBLEMS = {
  empty: 'Enter your name.',
  unusable: 'This name cannot be used. Try it another way.',
} as const;
export const PASSWORD = 'Password';
/** Without one, they sign in with a code sent to their email. */
export const PASSWORD_OPTIONAL = 'Password (optional)';
export const CREATE = 'Continue';
export const CREATING = 'Joining';
export const TRY_AGAIN = 'Try again';
export const PASSWORD_HINT = `Use at least ${INVITE_LIMITS.passwordMin} characters.`;
export const SHOW = 'Show';
export const HIDE = 'Hide';

export const PASSWORD_PROBLEMS = {
  empty: 'Enter a password.',
  short: PASSWORD_HINT,
  long: `Use ${INVITE_LIMITS.passwordMax} characters or fewer.`,
} as const;
/** For a password the sign-in server refused without saying why. */
export const NOT_ACCEPTED = 'This password was not accepted. Try a different one.';
export const FORM_PROBLEMS = {
  wait: 'Too many tries with this link. Wait a moment, then try again.',
  unavailable: 'The server did not answer, so you may not have joined yet. Try again.',
} as const;

export const CREATED = 'Your LMS is being opened';
export const OPEN = 'Continue';
export const HAS_PASSWORD = 'Your account is ready';
