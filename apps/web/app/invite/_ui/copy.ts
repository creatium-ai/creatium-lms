import { INVITE_LIMITS } from '@open-lms/contracts';

export const INVITE_TITLE = 'Invite';
export const INVITED = "You've been invited";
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

export const CREATE_TITLE = 'Create your password';
export const PASSWORD = 'Password';
export const CONFIRM = 'Confirm password';
export const CREATE = 'Create password';
export const CREATING = 'Creating';
export const TRY_AGAIN = 'Try again';
export const PASSWORD_HINT = `Use at least ${INVITE_LIMITS.passwordMin} characters.`;
/** The names of the two buttons that show or hide what was typed, one in each field. */
export const SHOW = 'Show';
export const HIDE = 'Hide';
export const SHOWN_FIELDS = { password: 'password', confirm: 'confirmed password' } as const;

export const PASSWORD_PROBLEMS = {
  empty: 'Enter a password.',
  short: PASSWORD_HINT,
  long: `Use ${INVITE_LIMITS.passwordMax} characters or fewer.`,
} as const;
export const CONFIRM_PROBLEMS = {
  empty: 'Enter the password again.',
  mismatch: 'The two passwords do not match.',
} as const;
/** For a password the sign-in server refused without saying why. */
export const NOT_ACCEPTED = 'This password was not accepted. Try a different one.';
export const FORM_PROBLEMS = {
  wait: 'Too many tries with this link. Wait a moment, then try again.',
  unavailable: 'The server did not answer, so your password may not be saved. Try again.',
} as const;

export const CREATED = 'Your password is created';
export const HAS_PASSWORD = 'You already have a password';
