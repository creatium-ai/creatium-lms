export const JOIN = {
  title: 'Create your account',
  lead: 'Use your work email',
  email: 'Work email',
  emailExample: 'you@company.com',
  continue: 'Continue',
  account: 'Already have an account?',
  signIn: 'Sign in',
  /** The same for everyone. Whoever gets no mail is not told why. */
  sent: 'If you can join with this address, a code is on its way to',
  noCode: 'No code? Ask your administrator.',
  full: 'There is no place left right now. Ask your administrator.',
} as const;

export const WAITING = {
  title: 'Almost there',
  lead: 'An admin has to approve you first. Then you get an email.',
} as const;

/** Under sign-in, where the company has it on. */
export const JOIN_LINK = { before: 'No account yet?', link: 'Join with your work email' } as const;

/** Where people join a company by themselves. */
export const joinPath = (company: string): string => `/${company}/join`;
