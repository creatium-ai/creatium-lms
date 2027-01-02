/**
 * The courses the mock API knows and who starts out enrolled in what. The shapes come from the
 * shared contracts, so a mock that drifts from the real API fails type-check.
 */
import { COURSES as ADMIN_COURSES } from './courses-data.ts';
import type { AttemptProgress, CourseContent, Stretch } from '@open-lms/contracts';
import {
  assignmentCourses,
  bookCourses,
  collectionCourses,
  fileCourses,
  filmedCourses,
  linkedCourses,
  moduleCourses,
  pathModuleCourses,
  questionCourses,
  pollCourses,
  sampleCourses,
  sessionCourses,
} from './module-courses.ts';
import { MOCK_API_PORT, type PersonKey } from './personas.ts';
import type { MockCertificate } from './renewals.ts';
import { uploadedFile } from './uploaded-file.ts';

const MOCK = `http://localhost:${MOCK_API_PORT}`;

export interface MockCourse {
  optional?: boolean;
  id: string;
  title: string;
  description: string | null;
  /** Left out: the author gave none. */
  objectives?: string[];
  /** Left out: nobody chose one. */
  coverPhoto?: string;
  /** Null for a course made before courses had content: it is only listed because it was done. */
  content: CourseContent | null;
  published: boolean;
  /** A cmi5 package that asks for a window of its own. */
  ownWindow?: boolean;
  /** Left out: a course's lessons open at any time. */
  inOrder?: boolean;
  /** When a lesson opens. Left out: it always was open. */
  opensAt?: string;
  /** The lesson to finish first. With `percent`, only a score opens it, and the mock gives none. */
  waitsFor?: { id: string; percent?: number };
  /** A lesson that is for other people. Like an optional one, it does not count. */
  forOthers?: boolean;
  prerequisite?: boolean;
}

export interface MockAttempt extends AttemptProgress {
  positionSeconds: number;
  /** The last total the player claimed; a launch forgets it. */
  claimedSeconds: number | null;
  /** The parts of the video that were seen; left out until a player tells of them. */
  seen?: Stretch[];
  /** The time spent before its file was replaced, which counts nothing in the new one. */
  spentBefore?: number;
  /** The launch during which its file was replaced, if one did. */
  replacedDuring?: string | null;
  /** The latest launch: a report from any other changes nothing. */
  launchId: string | null;
  /** The uploaded file the place belongs to; null before one has played. */
  videoId: string | null;
  /** What was picked in a poll. */
  picked?: string[];
}

export interface MockEnrolment {
  enrolmentId: string;
  enrolledAt: string;
  completedAt: string | null;
  /** An admin marked the course as completed. */
  completedByHand?: true;
  /** The day it was marked for. */
  completedDay?: string;
  /** The newest they have from it, where a test gave them one. */
  certificate?: MockCertificate;
  /** They take it again for the next one. */
  renewing?: true;
  removed: boolean;
  dueAt: string | null;
  /** The day the person's access ends, where an admin set one. */
  endsAt?: string | null;
  course: MockCourse;
  attempt: MockAttempt | null;
  /** What the course is made of, each item an enrolment of its own. Left out: it holds one thing. */
  modules?: { id: string; title: string; items: MockEnrolment[] }[];
}

/** The items of a course made of modules, in order. */
export const itemsOf = ({ modules }: MockEnrolment): MockEnrolment[] =>
  (modules ?? []).flatMap(({ items }) => items);

/** Every enrolment, and every item inside one. */
export const withItems = (enrolments: readonly MockEnrolment[]): MockEnrolment[] =>
  enrolments.flatMap((enrolment) => [enrolment, ...itemsOf(enrolment)]);

/** A silent clip of the given length, served by this mock so nothing comes from the internet. */
export const clip = (seconds: number): string => `${MOCK}/__media/clip.wav?seconds=${seconds}`;
const page = (slug: string): string => `${MOCK}/__pages/${slug}`;

const video = (url: string, durationSeconds: number, completionPercent: number): CourseContent => ({
  kind: 'video',
  url,
  file: null,
  durationSeconds,
  completionPercent,
});

export const COURSE_IDS = {
  fire: '1a1a1a1a-0000-4000-8000-000000000001',
  lifting: '1a1a1a1a-0000-4000-8000-000000000002',
  height: '1a1a1a1a-0000-4000-8000-000000000003',
  dataProtection: '1a1a1a1a-0000-4000-8000-000000000004',
  conduct: '1a1a1a1a-0000-4000-8000-000000000005',
  handbook: '1a1a1a1a-0000-4000-8000-000000000006',
  induction: '1a1a1a1a-0000-4000-8000-000000000007',
  expenses: '1a1a1a1a-0000-4000-8000-000000000008',
  manualHandling: '1a1a1a1a-0000-4000-8000-000000000009',
  chemicals: '1a1a1a1a-0000-4000-8000-000000000010',
  ladders: '1a1a1a1a-0000-4000-8000-000000000011',
  forklifts: '1a1a1a1a-0000-4000-8000-000000000012',
  feedback: '1a1a1a1a-0000-4000-8000-00000000000a',
  stepladder: '1a1a1a1a-0000-4000-8000-00000000000b',
  siteRules: '1a1a1a1a-0000-4000-8000-00000000000c',
} as const;

/** True for a course of the organisation, whoever is enrolled in it. */
export const isKnownCourse = (courseId: string): boolean =>
  [...Object.values<string>(COURSE_IDS), ...Object.values<string>(ADMIN_COURSES)].includes(
    courseId,
  );

export const NEWER_COURSE_ID = '1a1a1a1a-0000-4000-8000-00000000000b';

/** A well-formed id that is no course at all. */
export const UNKNOWN_COURSE_ID = '1a1a1a1a-0000-4000-8000-0000000000ff';

const COURSES: Record<keyof typeof COURSE_IDS, MockCourse> = {
  fire: {
    id: COURSE_IDS.fire,
    title: 'Fire safety basics',
    description: 'What to do when the alarm sounds, and how to use an extinguisher.',
    objectives: [
      'Know what to do in the first minute of an alarm',
      'Choose the right extinguisher for the fire',
      'Lead others out by the safest way',
    ],
    content: video(clip(60), 60, 90),
    published: true,
  },
  // Short, and done at half: a test can watch it complete while it is still playing.
  lifting: {
    id: COURSE_IDS.lifting,
    title: 'Lifting safely',
    description: 'How to lift and carry without hurting your back.',
    objectives: [
      'Check a load before you lift it',
      'Lift with your legs and keep your back straight',
      'Know when to ask for help',
    ],
    content: video(clip(8), 8, 50),
    published: true,
  },
  // The author typed ten minutes; the real clip is three seconds.
  height: {
    id: COURSE_IDS.height,
    title: 'Working at height',
    description: null,
    content: video(clip(3), 600, 90),
    published: true,
  },
  // The address is a web page, not a video: the browser cannot play it.
  dataProtection: {
    id: COURSE_IDS.dataProtection,
    title: 'Data protection refresher',
    description: 'A reminder of how we handle personal data.',
    objectives: [
      'Tell what counts as personal data',
      'Share only what the other person needs',
      'Report a mistake quickly and to the right person',
    ],
    content: video(`${MOCK}/__media/not-a-video`, 300, 90),
    published: true,
  },
  conduct: {
    id: COURSE_IDS.conduct,
    title: 'Code of conduct',
    description: 'How we treat each other at work.',
    objectives: [
      'Recognize behavior that crosses a line',
      'Speak up in a way that helps',
      'Know who to talk to in confidence',
    ],
    content: { kind: 'link', url: page('code-of-conduct'), completionRule: 'on_open' },
    published: true,
  },
  handbook: {
    id: COURSE_IDS.handbook,
    title: 'Staff handbook',
    description: 'Read the handbook, then say when you have finished.',
    objectives: [
      'Find the answer to everyday questions about work',
      'Know how to ask for time off',
      'Know what to expect in your first review',
    ],
    content: { kind: 'link', url: page('staff-handbook'), completionRule: 'on_confirm' },
    published: true,
  },
  induction: {
    id: COURSE_IDS.induction,
    title: 'Welcome and induction',
    description: null,
    content: { kind: 'link', url: page('induction'), completionRule: 'on_confirm' },
    published: true,
  },
  expenses: {
    id: COURSE_IDS.expenses,
    title: 'Old expenses policy',
    description: null,
    content: { kind: 'link', url: page('expenses'), completionRule: 'on_confirm' },
    published: false,
  },
  manualHandling: {
    id: COURSE_IDS.manualHandling,
    title: 'Manual handling',
    description: null,
    content: null,
    published: false,
  },
  chemicals: {
    id: COURSE_IDS.chemicals,
    title: 'Handling chemicals',
    description: 'Labels, storage, and what to do about a spill.',
    objectives: [
      'Read the warning signs on a label',
      'Store chemicals that must stay apart',
      'Deal with a small spill safely',
      'Know when to leave and call for help',
    ],
    content: { kind: 'scorm' },
    published: true,
  },
  ladders: {
    id: COURSE_IDS.ladders,
    title: 'Using ladders',
    description: null,
    content: { kind: 'cmi5' },
    published: true,
  },
  // A content package: pages with a menu, and nothing in them reports.
  siteRules: {
    id: COURSE_IDS.siteRules,
    title: 'Rules on site',
    description: null,
    content: { kind: 'scorm', untracked: true },
    published: true,
  },
  forklifts: {
    id: COURSE_IDS.forklifts,
    title: 'Driving a forklift',
    description: null,
    content: { kind: 'cmi5' },
    published: true,
    ownWindow: true,
  },
  // A coach runs on its own server; this one is the mock's (see coach.ts).
  feedback: {
    id: COURSE_IDS.feedback,
    title: 'Giving feedback',
    description: 'Practice a difficult conversation with a coach.',
    objectives: [
      'Open a hard conversation without blame',
      'Describe what you saw, not what you assume',
      'Agree on one change and when to look at it again',
    ],
    content: { kind: 'coach', url: `${MOCK}/__coach`, targetId: 'giving-feedback' },
    published: true,
  },
  // The one course that plays an uploaded file.
  stepladder: {
    id: COURSE_IDS.stepladder,
    title: 'Using a ladder',
    description: null,
    content: {
      kind: 'video',
      url: null,
      file: uploadedFile('6f6f6f6f-0000-4000-8000-000000000001'),
      durationSeconds: 60,
      completionPercent: 90,
    },
    published: true,
  },
};

const DAY_MS = 86_400_000;
/** Whole days from now, for due dates. */
const daysFromNow = (days: number): string => new Date(Date.now() + days * DAY_MS).toISOString();
const NEWEST = Date.parse('2026-12-14T09:00:00.000Z');
const daysBefore = (days: number): string => new Date(NEWEST - days * DAY_MS).toISOString();
const numbered = (prefix: string, index: number): string =>
  `${prefix}-0000-4000-8000-${String(index).padStart(12, '0')}`;

function attempt(index: number, over: Partial<MockAttempt>): MockAttempt {
  return {
    attemptId: numbered('3c3c3c3c', index),
    progress: 0,
    timeSpentSeconds: 0,
    startedAt: daysBefore(index),
    lastActivityAt: daysBefore(index),
    completedAt: null,
    positionSeconds: 0,
    claimedSeconds: null,
    launchId: null,
    videoId: null,
    ...over,
  };
}

function enrolled(index: number, course: MockCourse, over: Partial<MockEnrolment> = {}) {
  const enrolment: MockEnrolment = {
    enrolmentId: numbered('2b2b2b2b', index),
    enrolledAt: daysBefore(index),
    completedAt: null,
    dueAt: null,
    removed: false,
    course: { ...course },
    attempt: null,
    ...over,
  };
  return enrolment;
}

function done(index: number, course: MockCourse): MockEnrolment {
  const completedAt = daysBefore(index - 1);
  return enrolled(index, course, {
    completedAt,
    attempt: attempt(index, { progress: 1, completedAt }),
  });
}

// Newest enrolment first, as the real list is.
function mixed(): MockEnrolment[] {
  const third = { progress: 20 / 60, timeSpentSeconds: 20, positionSeconds: 20 };
  return [
    enrolled(1, COURSES.fire, { attempt: attempt(1, third), dueAt: daysFromNow(19) }),
    enrolled(2, COURSES.lifting, { dueAt: daysFromNow(-4) }),
    enrolled(3, COURSES.conduct),
    enrolled(4, COURSES.handbook),
    enrolled(5, COURSES.height),
    enrolled(6, COURSES.dataProtection),
    enrolled(7, COURSES.feedback),
    done(8, COURSES.induction),
    done(9, COURSES.expenses),
    done(10, COURSES.manualHandling),
  ];
}

// Courses that are uploaded packages.
const packages = (): MockEnrolment[] => [
  enrolled(1, COURSES.chemicals),
  enrolled(2, COURSES.ladders),
  enrolled(3, COURSES.forklifts),
  enrolled(4, COURSES.siteRules),
];

export const BUSY_COURSES = 30;

// More than one page of the list.
/** The course of this number, from 1, of someone who has very many. */
export const busyCourseId = (number: number): string => numbered('4d4d4d4d', number);

function many(): MockEnrolment[] {
  return Array.from({ length: BUSY_COURSES }, (_unused, index) => {
    const number = index + 1;
    const course: MockCourse = {
      id: busyCourseId(number),
      title: `Toolbox talk ${number}`,
      description: null,
      content: { kind: 'link', url: page(`toolbox-talk-${number}`), completionRule: 'on_confirm' },
      published: true,
    };
    return enrolled(number, course);
  });
}

/** A type no web build has heard of, as an API newer than it could send. */
const NEWER: MockCourse = {
  id: NEWER_COURSE_ID,
  title: 'Workplace podcasts',
  description: 'Short talks to listen to on the way to work.',
  content: { kind: 'podcast', feed: page('podcasts') } as unknown as CourseContent,
  published: true,
};

// The path learner's courses, in no order of the paths: the list is newest first.
function onPaths(): MockEnrolment[] {
  const half = { progress: 0.4, timeSpentSeconds: 24, positionSeconds: 24 };
  return [
    enrolled(1, COURSES.feedback),
    enrolled(2, COURSES.handbook),
    enrolled(3, COURSES.lifting),
    enrolled(4, COURSES.fire, { attempt: attempt(4, half) }),
    enrolled(5, COURSES.dataProtection),
    enrolled(6, COURSES.height),
    enrolled(7, COURSES.conduct),
    done(8, COURSES.induction),
    enrolled(9, COURSES.manualHandling),
  ];
}

const STARTS: Partial<Record<PersonKey, () => MockEnrolment[]>> = {
  learner: mixed,
  'starting-learner': () => [enrolled(1, COURSES.lifting)],
  'finished-learner': () => [done(1, COURSES.induction), done(2, COURSES.conduct)],
  'busy-learner': many,
  'path-learner': onPaths,
  'long-path-learner': many,
  'video-learner': () => [enrolled(1, COURSES.stepladder), ...filmedCourses()],
  'package-learner': packages,
  'book-learner': bookCourses,
  'session-learner': sessionCourses,
  'question-learner': questionCourses,
  'collection-learner': collectionCourses,
  'poll-learner': pollCourses,
  'assignment-learner': assignmentCourses,
  'modules-learner': moduleCourses,
  'sample-learner': sampleCourses,
  'linked-learner': linkedCourses,
  'files-learner': fileCourses,
  'modules-path-learner': pathModuleCourses,
  'newer-api': () => [enrolled(1, NEWER), enrolled(2, COURSES.fire)],
};

/** What this person is enrolled in when a test starts. Each call gives a fresh copy. */
export const enrolmentsOf = (person: PersonKey): MockEnrolment[] => STARTS[person]?.() ?? [];
