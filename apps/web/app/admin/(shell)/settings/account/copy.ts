import type { ChangeProblem } from './actions';

export const COPY = {
  password: 'Password',
  set: 'Set',
  notSet: 'Not set',
  /** For both: it is not known here whether there is one. */
  elsewhere: 'Managed where you sign in',
  create: 'Create password',
  createShort: 'Create',
  change: 'Change password',
  changeShort: 'Change',
  save: 'Save password',
  saving: 'Saving',
  saved: 'Your password is saved.',
  cancel: 'Cancel',
  twoStep: 'Two-step sign-in',
  on: 'On',
  off: 'Off',
  notAsked: 'Set up, but not asked for',
  turnOn: 'Turn on',
  turnOff: 'Turn off',
  offTitle: 'Turn off two-step sign-in?',
  offBody: 'Then your password or an emailed code is enough to sign in.',
  turningOff: 'Turning off',
  isOff: 'Two-step sign-in is off.',
  againTitle: 'Sign in again first',
  againBody: 'This keeps your account safe. You come right back here.',
  again: 'Sign in again',
} as const;

type Said = Exclude<ChangeProblem, 'sign_in_again'>;
const PROBLEMS: Readonly<Record<Exclude<Said, 'unreachable'>, string>> = {
  password: 'This password was not accepted. Try a different one.',
  not_allowed: 'This cannot be changed here. Ask the person who runs your LMS.',
  wait: 'Too many tries. Wait a minute, then try again.',
  signed_out: 'You are signed out. Sign in again, then try once more.',
  failed: 'It could not be saved. Try again in a moment.',
};

/** Once it was changed, another try is a different matter for each: so each says what to do. */
export const SAVE_PROBLEMS: Readonly<Record<Said, string>> = {
  ...PROBLEMS,
  unreachable:
    'No answer came, so your new password may already be the one that works. Save it again to be sure.',
};
export const TURN_OFF_PROBLEMS: Readonly<Record<Said, string>> = {
  ...PROBLEMS,
  unreachable: 'No answer came, so two-step sign-in may already be off. Reload the page to see.',
};
