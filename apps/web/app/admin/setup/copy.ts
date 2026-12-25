import { CHANGED_MESSAGE } from '../_ui/state-copy';
import type { Step } from './steps';

export const COPY = {
  title: 'Set up your LMS',
  noAccess: 'No access',
  steps: 'Setup steps',
  done: 'Done',
  skip: 'Skip',
  back: 'Back',
  continue: 'Continue',
  saving: 'Saving',
  otherLms: CHANGED_MESSAGE,
  finishFailed: 'Setup could not be saved. Check your connection, then try again.',
  refused:
    'Your access could not be checked. Sign in to the right company in another tab, then try again.',
} as const;

export const STEP_NAMES: Record<Step, string> = {
  company: 'Company',
  brand: 'Brand',
  content: 'Content',
  email: 'Email',
  people: 'People',
};

export const COMPANY = {
  title: 'Name your company',
  lead: 'You can change the name later.',
  name: 'Company name',
  example: 'Example Health',
  address: 'Address',
  addressExample: 'example-health',
} as const;

export const BRAND = {
  title: 'Make it yours',
  lead: 'You can change this later.',
  name: 'Company name',
  nameExample: 'Your company',
  badName: 'Use 1 to 80 letters, all on one line.',
  logo: 'Logo',
  upload: 'Upload a logo',
  changeLogo: 'Change logo',
  color: 'Color',
  changePicture: 'Change',
  ofPicture: 'the learner home picture',
  failed: 'The name could not be saved. Try again, or press Skip.',
  welcome: (name: string | null) => (name ? `Welcome, ${name}` : 'Welcome'),
  start: 'Start learning',
  nav: ['Home', 'Courses', 'Progress'],
} as const;

export const CONTENT = {
  title: 'Start with a course',
  lead: 'You can add more later.',
  sample: 'Try a sample course',
  create: 'Create a course',
  failed: 'It could not be added. Try again, or press Skip.',
} as const;

export const EMAIL = {
  title: 'Send email from your company',
  lead: 'Or press Skip, and pass on invite links yourself.',
  test: 'Send me a test email',
  testing: 'Sending a test email.',
  sender: 'Change sender',
} as const;

export const PEOPLE = {
  title: 'Invite your team',
  lead: 'They get an email with a link to join.',
  noMail: 'You get a link to copy for each person.',
  field: 'Emails',
  hint: 'Separate emails with commas.',
  example: 'noah@company.com, priya@company.com',
  send: 'Send invites',
  sending: 'Sending',
  bad: (email: string) => `${email} is not an email address. Remove it or type it again.`,
  added: (count: number) => (count === 1 ? '1 email added' : `${count} emails added`),
  refused: 'Your account may not invite people. Press Skip to go on.',
} as const;

export const READY = {
  title: 'Your LMS is ready',
  copy: 'Copy',
  copied: 'Copied',
  open: 'Open my LMS',
  sample: 'Open the sample course',
  create: 'Create my course',
  another: 'Create a course',
} as const;
