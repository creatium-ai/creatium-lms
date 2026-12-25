export const TITLE = 'How connecting works';
export const SUMMARY = 'You set it up once. Each learner then connects their own account.';

export interface GuideStep {
  title: string;
  detail: string;
  /** Lists the client IDs under the step that needs them. */
  clientIds?: boolean;
}

interface GuidePart {
  key: 'admin' | 'learner';
  title: string;
  steps: readonly GuideStep[];
}

export const PARTS: readonly GuidePart[] = [
  {
    key: 'admin',
    title: 'What you do',
    steps: [
      { title: 'Register Claude and ChatGPT', detail: 'Your server team does this once.' },
      { title: 'Turn on access', detail: 'Assistants, then each one.' },
      {
        title: 'Add the LMS for everyone',
        detail: 'Optional. Learners start at step 3.',
      },
      { title: 'Stop it any time', detail: 'Turn an assistant off on this page.' },
    ],
  },
  {
    key: 'learner',
    title: 'What each learner does',
    steps: [
      { title: 'Get the connection link', detail: 'You give it to them. It is on this page.' },
      {
        title: 'Add it in Claude or ChatGPT',
        detail: 'Usually the link is enough. If not, enter this client ID and no secret:',
        clientIds: true,
      },
      { title: 'Sign in and allow access', detail: 'With their own LMS account.' },
      { title: 'Ask about their learning', detail: '“Which courses are unfinished?”' },
    ],
  },
];

export const LIMITS =
  'Assistants only read, unless you turn on drafts. A learner shares just their own profile, courses and progress.';
