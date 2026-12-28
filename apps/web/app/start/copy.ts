export const START = {
  title: 'Sign up',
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
  reserved: (free: string) => `This address can’t be used. ${free} is free.`,
  use: (free: string) => `Use ${free}`,
} as const;

/** After "Continue with Google". */
export const COMPANY_ONLY = { title: 'Name your company' } as const;

export const CODE = {
  title: 'Check your email',
  /** The same for everyone, with an account or without. */
  sent: 'We sent a code to',
  label: 'Code',
  example: '000000',
  checking: 'Checking your code',
  again: 'Send a new code',
  sentAgain: 'A new code is on its way.',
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
  existing: 'You already have an account, so we’re signing you in.',
} as const;
