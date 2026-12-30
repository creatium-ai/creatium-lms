import { CHANGED_MESSAGE } from '../_ui/state-copy';
import type { Step } from './steps';

/** What is typed and chosen on the way, as it is called in a sentence. */
const CHOICES = {
  name: 'company name',
  logo: 'logo',
  icon: 'tab icon',
  look: 'color',
  background: 'picture',
} as const;
type Choices = readonly (keyof typeof CHOICES)[];
const LIST = new Intl.ListFormat('en-US', { type: 'conjunction' });
const naming = (choices: Choices): string => LIST.format(choices.map((choice) => CHOICES[choice]));

function lostPictures(pictures: Choices): string {
  const others = pictures.filter((kind) => kind !== 'icon');
  const messages = [];
  if (pictures.includes('icon')) {
    messages.push('Your tab icon was too large to keep in this tab. Read your website again.');
  }
  if (others.length) {
    messages.push(
      others.length === 1
        ? `Your ${naming(others)} was too large to keep in this tab. Choose it again.`
        : `Your ${naming(others)} were too large to keep in this tab. Choose them again.`,
    );
  }
  return messages.join(' ');
}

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
  failed: 'The name could not be saved. Try again.',
  changed: 'Someone else changed the name. Reload this page and try again.',
  lost: lostPictures,
  skipKeeps: (choices: Choices) =>
    choices.length === 1
      ? `If you skip, your ${naming(choices)} stays in this tab, and you can save it on the last page.`
      : `If you skip, your ${naming(choices)} stay in this tab, and you can save them on the last page.`,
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
  course: (title: string) => `They also get the course “${title}”.`,
  forGood: 'Once someone has it, you can unpublish it but not delete it.',
  field: 'Emails',
  hint: 'Separate emails with commas.',
  example: 'noah@company.com, priya@company.com',
  send: 'Send invites',
  sending: 'Sending',
  bad: (email: string) => `${email} is not an email address. Remove it or type it again.`,
  added: (count: number) => (count === 1 ? '1 email added' : `${count} emails added`),
  refused: 'Your account may not invite people. Press Skip to go on.',
  unclear:
    'We did not get a clear answer from the server, so some invites may have been created. Look in People before you try again.',
} as const;

const NAMED = 3;
const named = (emails: readonly string[]): string => {
  const more = emails.length - NAMED;
  return emails.slice(0, NAMED).join(', ') + (more > 0 ? ` and ${more} more` : '');
};
export const COURSE = {
  left: (emails: readonly string[]) => `Without a course yet: ${named(emails)}`,
  enroll: 'Enroll people',
  draft: 'The people you invited get the course once it is published.',
  publish: 'Publish the course',
} as const;

export const READY = {
  title: 'Your LMS is ready',
  copy: 'Copy',
  copied: 'Copied',
  open: 'Open my LMS',
  sample: 'Open the sample course',
  create: 'Create my course',
  another: 'Create a course',
  notSaved: (choices: Choices, unsure: boolean) => {
    const known = choices.length === 1 ? 'is not' : 'are not';
    return `Your ${naming(choices)} ${unsure ? 'may not be' : known} saved yet.`;
  },
  lost: (pictures: Choices) =>
    `Your ${naming(pictures)} could not be kept in this tab. Choose again on the Brand page.`,
  again: 'Save again',
  saved: 'Saved.',
} as const;
