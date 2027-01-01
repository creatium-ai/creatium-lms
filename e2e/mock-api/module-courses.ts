// Courses made of modules. Each item is kept as an enrolment of its own inside the course's, so
// everything the mock does for a course (launch, reports, packages) works for an item too.
import { randomUUID } from 'node:crypto';
import type { CourseContent, LessonFile } from '@open-lms/contracts';
import type { MockAttempt, MockCourse, MockEnrolment } from './courses.ts';
import { LESSON_FILES } from './lesson-files.ts';
import { helpPoll } from './poll-content.ts';
import { MOCK_API_PORT } from './personas.ts';
import { uploadedFile } from './uploaded-file.ts';

const MOCK = `http://localhost:${MOCK_API_PORT}`;
const JOINED = '2026-12-14T09:00:00.000Z';
const FINISHED = '2026-12-08T09:00:00.000Z';

const course = (last: string): string => `5e5e5e5e-0000-4000-8000-${last.padStart(12, '0')}`;
const id = (kind: 'a' | 'b', number: number, place: number): string =>
  `6f6f6f6${kind}-0000-4000-8${String(number).padStart(3, '0')}-${String(place).padStart(12, '0')}`;

export const MODULE_COURSES = {
  onboarding: course('1'),
  /** Made with modules, but of a single item. */
  single: course('2'),
  /** As many items as a course can hold, with the longest names. */
  biggest: course('3'),
  /** Completed before its last item was put in. */
  grown: course('4'),
  /** On a learning path, before the course of a single item. */
  onSite: course('5'),
  /** Lessons on another site, most of them shown inside the page. */
  linked: course('6'),
  /** A page, then two lessons of one outside tool. */
  withTool: course('7'),
  /** Not of modules: the whole course is the tool. */
  wholeTool: course('8'),
  /** One of its lessons plays an uploaded file. */
  filmed: course('9'),
  /** A PDF, a Word file and slides. */
  files: course('10'),
  /** A page written as a book. */
  book: course('11'),
  /** A classroom session, then a page. */
  session: course('14'),
  /** Questions to answer, then a page. */
  questions: course('15'),
  /** A list everyone adds to, then a page. */
  collection: course('16'),
  /** Work to hand in, then a page. */
  assignment: course('13'),
  /** A poll, then a page elsewhere. */
  poll: course('17'),
  /** Work that other learners review. */
  peers: course('18'),
} as const;

const NUMBER = {
  onboarding: 1,
  single: 2,
  biggest: 3,
  grown: 4,
  onSite: 5,
  linked: 6,
  withTool: 7,
  wholeTool: 8,
  filmed: 9,
  files: 10,
  book: 11,
  session: 14,
  questions: 15,
  collection: 16,
  assignment: 13,
  poll: 17,
  peers: 18,
} as const;
/** The id of an item by its place in the course, counted from 1 over all modules. */
export const itemId = (key: keyof typeof NUMBER, place: number): string =>
  id('b', NUMBER[key], place);

type LinkContent = Extract<CourseContent, { kind: 'link' }>;
const page = (slug: string, rule: 'on_open' | 'on_confirm' = 'on_confirm'): LinkContent => ({
  kind: 'link',
  url: `${MOCK}/__pages/${slug}`,
  completionRule: rule,
});
const clip = (seconds: number, completionPercent: number): CourseContent => ({
  kind: 'video',
  url: `${MOCK}/__media/clip.wav?seconds=${seconds}`,
  file: null,
  durationSeconds: seconds,
  completionPercent,
});

interface Item {
  title: string;
  content: CourseContent;
  description?: string;
  done?: boolean;
}

const attempt = (completedAt: string): MockAttempt => ({
  attemptId: randomUUID(),
  progress: 1,
  timeSpentSeconds: 0,
  startedAt: completedAt,
  lastActivityAt: completedAt,
  completedAt,
  positionSeconds: 0,
  claimedSeconds: null,
  launchId: null,
  videoId: null,
});

const enrolled = (held: MockCourse, completedAt: string | null): MockEnrolment => ({
  enrolmentId: randomUUID(),
  enrolledAt: JOINED,
  completedAt,
  dueAt: null,
  removed: false,
  course: held,
  attempt: null,
});

function made(
  key: keyof typeof NUMBER,
  about: {
    title: string;
    description?: string;
    objectives?: string[];
    coverPhoto?: string;
    completedAt?: string;
    dueAt?: string;
  },
  modules: readonly { title: string; items: readonly Item[] }[],
): MockEnrolment {
  const { title, description = null, objectives = [], coverPhoto, completedAt = null } = about;
  const base = { published: true, content: null };
  let place = 0;
  return {
    ...enrolled(
      { ...base, id: MODULE_COURSES[key], title, description, objectives, coverPhoto },
      completedAt,
    ),
    dueAt: about.dueAt ?? null,
    modules: modules.map((module, index) => ({
      id: id('a', NUMBER[key], index + 1),
      title: module.title,
      items: module.items.map((item) => {
        place += 1;
        const { done, description: text = null, ...rest } = item;
        const held = { ...base, ...rest, id: itemId(key, place), description: text };
        const when = done ? FINISHED : null;
        return { ...enrolled(held, when), attempt: when === null ? null : attempt(when) };
      }),
    })),
  };
}

const onboarding = (): MockEnrolment =>
  made(
    'onboarding',
    {
      title: 'Sales onboarding',
      description: 'Handle price push-back and close renewals with confidence.',
      dueAt: new Date(Date.now() + 19 * 86_400_000).toISOString(),
      coverPhoto: 'phone-notes',
      objectives: [
        'Answer a price objection without a discount',
        'Explain our pricing in plain words',
        'Hold a renewal call from start to finish',
        'Leave every call with a clear next step',
      ],
    },
    [
      {
        title: 'The basics',
        items: [
          { title: 'Welcome', content: page('welcome'), done: true },
          // Short, and done at half: a test can watch it complete while it is still playing.
          {
            title: 'Why price objections happen',
            description: 'What a customer means by "too expensive".',
            content: clip(8, 50),
          },
          { title: 'Our pricing page', content: page('pricing', 'on_open') },
        ],
      },
      {
        title: 'Practice',
        items: [
          { title: 'Pricing game', content: { kind: 'scorm' } },
          { title: 'Renewal call', content: { kind: 'cmi5' } },
        ],
      },
      { title: 'Before you go', items: [{ title: 'Sales handbook', content: page('handbook') }] },
    ],
  );

const LONG_WORD = 'Donaudampfschifffahrtsgesellschaft'.repeat(2);
const LONG_NAME = 'What to say when a customer compares our price with three others at once, part';
const MODULES = 10;
const PER_MODULE = 20;

const biggest = (): MockEnrolment =>
  made(
    'biggest',
    { title: `Everything about ${LONG_WORD}`, description: 'Every lesson we have, in one place.' },
    Array.from({ length: MODULES }, (_module, module) => ({
      title: `${module % 2 === 0 ? LONG_WORD : LONG_NAME} ${module + 1}`,
      items: Array.from({ length: PER_MODULE }, (_item, item) => ({
        title: `${item % PER_MODULE === 1 ? LONG_WORD : LONG_NAME} ${item + 1}`,
        content: page(`lesson-${module}-${item}`),
        done: module < 2,
      })),
    })),
  );

const single = (): MockEnrolment =>
  made(
    'single',
    {
      title: 'Your first day',
      description: 'Where to go and who to ask.',
      objectives: [
        'Find your desk, your team and your tools',
        'Know who to ask for what',
        'Finish your first day with a plan for the week',
      ],
    },
    [{ title: 'Start here', items: [{ title: 'The first day page', content: page('first-day') }] }],
  );

const PRIVACY = [
  'Tell what counts as personal data',
  'Share files without sharing too much',
  'Know the rules for photos of people',
];
const grown = (): MockEnrolment =>
  made('grown', { title: 'Data privacy basics', objectives: PRIVACY, completedAt: FINISHED }, [
    {
      title: 'What to know',
      items: [
        { title: 'What counts as personal data', content: page('personal-data'), done: true },
        { title: 'Sharing safely', content: page('sharing'), done: true },
        { title: 'New rules for photos', content: page('photos') },
      ],
    },
  ]);

const onSite = (): MockEnrolment =>
  made('onSite', { title: 'Safe on site' }, [
    { title: 'Before you start', items: [{ title: 'Gear', content: page('gear', 'on_open') }] },
    { title: 'On the day', items: [{ title: 'Signals', content: page('signals', 'on_open') }] },
  ]);

/** Nothing answers there: a test or a picture answers for it. */
export const LESSON_SITE = 'https://lessons.example.org';
const lesson = (activity: LinkContent['activity'], slug: string): CourseContent => ({
  kind: 'link',
  url: `${LESSON_SITE}/${slug}?embed=true`,
  completionRule: 'on_confirm',
  activity,
  openIn: 'frame',
  ...(activity === 'roleplay' || activity === 'coach' ? { mayRecord: true } : {}),
});

const linked = (): MockEnrolment =>
  made('linked', { title: 'Selling with questions' }, [
    {
      title: 'Learn',
      items: [
        { title: 'The four questions', content: lesson('video', 'video') },
        { title: 'Check what you know', content: lesson('assessment', 'assessment') },
      ],
    },
    {
      title: 'Practice',
      items: [
        { title: 'First call with a buyer', content: lesson('roleplay', 'roleplay') },
        { title: 'Plan your next call', content: lesson('coach', 'coach') },
        { title: 'Log a call', content: { ...page('log-a-call'), activity: 'simulation' } },
        { title: 'The one-page guide', content: page('guide') },
      ],
    },
  ]);

const kept = ({ file }: { file: LessonFile }): CourseContent => ({ kind: 'file', file });

/** A lesson with several files, which is done once it is opened. */
const folder: CourseContent = {
  kind: 'file',
  file: LESSON_FILES.pdf.file,
  more: [LESSON_FILES.word.file, LESSON_FILES.slides.file],
};

const files = (): MockEnrolment =>
  made('files', { title: 'Renewal calls' }, [
    {
      title: 'Read first',
      items: [
        { title: 'Price list 2027', content: kept(LESSON_FILES.pdf) },
        { title: 'Call notes template', content: kept(LESSON_FILES.word) },
        { title: 'The renewal deck', content: kept(LESSON_FILES.slides) },
        { title: 'Everything for a call', content: folder },
      ],
    },
  ]);

export const fileCourses = (): MockEnrolment[] => [files()];

const call = (slug: string): CourseContent => ({
  kind: 'lti',
  toolId: '3f0a6f52-8a43-4c1c-9d0f-5d8c1b0f7a11',
  url: `https://coach.example.org/${slug}`,
});
const withTool = (): MockEnrolment =>
  made('withTool', { title: 'Your first calls' }, [
    { title: 'Read first', items: [{ title: 'How a call goes', content: page('a-call') }] },
    {
      title: 'Practice',
      items: [
        { title: 'First practice call', content: call('first') },
        { title: 'Second practice call', content: call('second') },
      ],
    },
  ]);

const wholeTool = (): MockEnrolment => {
  const about = { title: 'Hard conversations', description: null, content: call('whole') };
  return enrolled({ id: MODULE_COURSES.wholeTool, published: true, ...about }, null);
};

export const bookCourses = (): MockEnrolment[] => [
  made('book', { title: 'Field guide' }, [
    {
      title: 'Reading',
      items: [{ title: 'Trees', content: { kind: 'page', pageId: course('12') } }],
    },
  ]),
];

export const sessionCourses = (): MockEnrolment[] => [
  made('session', { title: 'Speaking with confidence' }, [
    {
      title: 'Practice',
      items: [
        { title: 'Practice day', content: { kind: 'session' } },
        { title: 'After the day', content: page('after-the-day') },
      ],
    },
  ]),
];

export const questionCourses = (): MockEnrolment[] => [
  made('questions', { title: 'Talking about price' }, [
    {
      title: 'What you know',
      items: [
        {
          title: 'Check what you know',
          content: {
            kind: 'questions',
            questionIds: [],
            category: 'Sales',
            count: 3,
            passPercent: 60,
            tries: 2,
            showAnswers: true,
          },
        },
        { title: 'Before you go on', content: page('before-you-go-on') },
      ],
    },
  ]),
];

const field = (place: number): string =>
  `8a8a8a8a-0000-4000-8000-${String(place).padStart(12, '0')}`;

const plants = (): CourseContent => ({
  kind: 'collection',
  fields: [
    { id: field(1), label: 'Plant', type: 'short_text', required: true },
    { id: field(2), label: 'Where to read more', type: 'link', required: false },
    {
      id: field(3),
      label: 'Season',
      type: 'choice',
      required: false,
      options: ['Spring', 'Summer'],
    },
  ],
  seenBy: 'everyone',
  approval: false,
  entriesNeeded: 2,
});

/** A collection in which groups look at each other's. The learner is in the first of them. */
export const GROUP_LESSON = itemId('collection', 3);
export const LESSON_GROUPS = [
  { id: field(11), name: 'North garden', mine: true as const },
  { id: field(12), name: 'South garden' },
];

export const collectionCourses = (): MockEnrolment[] => [
  made('collection', { title: 'Garden basics' }, [
    {
      title: 'What grows here',
      items: [
        {
          title: 'Plants we know',
          content: plants(),
        },
        { title: 'Before you plant', content: page('before-you-plant') },
        { title: 'Plants of each garden', content: plants() },
      ],
    },
  ]),
];

export const pollCourses = (): MockEnrolment[] => [
  made('poll', { title: 'Better sales calls' }, [
    {
      title: 'Before you start',
      items: [
        { title: 'What helps you', content: helpPoll() },
        { title: 'How a call goes', content: page('a-call') },
      ],
    },
  ]),
];

const SHORT_NOTE: CourseContent = {
  kind: 'assignment',
  instructions: 'Write a note to a colleague.',
  accepts: ['text'],
  peerReview: {
    reviews: 1,
    questions: [
      { text: 'What is good?', answer: 'words' },
      { text: 'How clear is it?', answer: 'points' },
    ],
  },
};

export const assignmentCourses = (): MockEnrolment[] => [
  made('assignment', { title: 'Speaking up' }, [
    {
      title: 'Your talk',
      items: [
        {
          title: 'Plan a talk',
          content: {
            kind: 'assignment',
            instructions: 'Plan a talk of ten minutes. Say how it starts and how it ends.',
            accepts: ['text', 'link'],
            files: true,
          },
        },
        { title: 'Before you go on', content: page('before-you-go-on') },
      ],
    },
  ]),
  made('peers', { title: 'Giving feedback' }, [
    {
      title: 'Each other',
      items: [
        {
          title: 'A short note',
          content: SHORT_NOTE,
        },
      ],
    },
  ]),
];

export const linkedCourses = (): MockEnrolment[] => [linked(), withTool(), wholeTool()];

/** Done at a tenth of a minute: a test can watch it complete while it is still playing. */
const uploaded = (): CourseContent => ({
  kind: 'video',
  url: null,
  file: uploadedFile('6f6f6f6f-0000-4000-8000-000000000002'),
  durationSeconds: 60,
  completionPercent: 10,
});

const filmed = (): MockEnrolment =>
  made('filmed', { title: 'Working with ladders' }, [
    { title: 'Before you climb', items: [{ title: 'Check the feet', content: page('feet') }] },
    {
      title: 'On the ladder',
      items: [
        { title: 'Three points of contact', content: uploaded() },
        { title: 'What to remember', content: page('remember') },
      ],
    },
  ]);

export const filmedCourses = (): MockEnrolment[] => [filmed()];

export const pathModuleCourses = (): MockEnrolment[] => [single(), onSite()];

export const moduleCourses = (): MockEnrolment[] => [onboarding(), single(), biggest(), grown()];

const withPhoto = (held: MockEnrolment, coverPhoto: string): MockEnrolment => ({
  ...held,
  course: { ...held.course, coverPhoto },
});

/** Four of them with ordinary names, and a photo for each, for pictures. */
export const sampleCourses = (): MockEnrolment[] => [
  onboarding(),
  withPhoto(onSite(), 'two-people-plans'),
  withPhoto(single(), 'desk-forest'),
  withPhoto(grown(), 'team-table'),
];
