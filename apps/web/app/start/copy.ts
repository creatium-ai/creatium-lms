export const START = {
  title: 'Start free',
  lead: 'Your company’s LMS, ready in minutes',
  name: 'Company name',
  nameExample: 'Your company',
  email: 'Work email',
  emailExample: 'you@company.com',
  continue: 'Continue',
  account: 'Already have an account?',
  signIn: 'Sign in',
  address: 'Company address',
  addressNow: (address: string) => `Your address: ${address}`,
  change: 'Change',
  changeAddress: 'Change the address',
  taken: (free: string) => `This address is taken. ${free} is free.`,
  use: (free: string) => `Use ${free}`,
} as const;

export const CODE = {
  title: 'Check your email',
  /** The same for everyone: someone with an account gets a way to sign in, and no code. */
  sent: 'We sent a code or sign-in link to',
  label: 'Code',
  example: '000000',
  checking: 'Checking your code',
  again: 'Send a new email',
  sentAgain: 'A new email is on its way.',
  /** Said for the address itself, which is the button. */
  otherEmail: (email: string) => `Use another email, ${email}`,
} as const;

export const PASSWORD = {
  title: 'Create a password',
  optional: 'Optional. An email code works too.',
  save: 'Save password',
  skip: 'Skip for now',
  done: 'Your LMS is being opened',
  open: 'Continue',
} as const;
