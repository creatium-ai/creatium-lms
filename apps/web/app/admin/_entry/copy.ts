export const ENTRY_COPY = {
  title: 'Welcome back',
  lead: 'Courses, people and results in one place',
  learnerLead: 'Your courses and practice in one place',
  signIn: 'Sign in',
  /** The password is asked on the next page. */
  next: 'Continue',
  email: 'Work email',
  /** When Keycloak emails a code instead. */
  codeEmail: 'Enter your email and we’ll send a code.',
  sendCode: 'Send code',
  usePassword: 'Use your password',
  placeholder: 'you@company.com',
  emailWrong: 'This is not an email address. Check it and try again.',
  or: 'or',
  google: 'Google',
  sso: 'SSO',
  noAccount: 'Don’t have an account?',
  signUp: 'Sign up',
  phoneNoAccount: 'Setting up for the first time?',
  phoneSignUp: 'Start setup',
  join: 'Join with a work email',
  learnerNoAccount: 'No account yet? Ask your administrator.',
  signUpTitle: 'Set up your LMS',
  signUpBody:
    'Whoever installed this LMS has the first admin account. Sign in with it to name your organization and choose how people get in.',
  startSetup: 'Start setup',
  invited: 'Joining a team that is already here? Ask your administrator for an invite.',
  haveAccount: 'Already have an account?',
};

export const GOOGLE_COPY = {
  button: 'Continue with Google',
  back: 'Go back',
  problems: {
    no_account: {
      title: 'No account yet',
      lead: 'Nobody here has that Google email. Ask your administrator for an invite.',
    },
    refused: {
      title: 'Google does not work here',
      lead: 'Sign in another way, or ask your administrator.',
    },
    use_email: {
      title: 'Use your email instead',
      lead: 'We need to send a code to this address.',
    },
    other_email: {
      title: 'This invite is for another email',
      lead: 'Choose the Google account that was invited.',
    },
    unavailable: {
      title: 'Google sign-in is not available',
      lead: 'Try again in a moment, or use your email.',
    },
    wait: { title: 'Too many tries', lead: 'Wait a few minutes, then try again.' },
    failed: { title: 'That did not work', lead: 'Please try again.' },
  },
} as const;

/** Where the button goes: our own server, which sends the browser on to Google. */
export const GOOGLE_PATH = '/auth/google';
export const SIGN_UP_PATH = '/admin/sign-up';
/** Where a company signs up by itself, on an LMS that allows it. */
export const COMPANY_SIGN_UP_PATH = '/sign-up';
/** Sign-in for the whole site, wherever the person belongs. */
export const SITE_SIGN_IN_PATH = '/sign-in';
export const SETUP_PATH = '/admin/setup';
