import type { AddonChoice, Choice, Filled, LinkedKind, Tiled } from './choices';

const LINKED = 'Link or embed code';

export const ADD_COPY = {
  ask: 'Add content',
  back: 'Back',
  reviewCourse: 'Review course',
  format: 'How do you add it?',
  link: 'Link',
  embed: 'Embed code',
  upload: 'Upload',
  linkExample: 'https://',
  embedExample: '<iframe src="https://…"></iframe>',
  name: 'Name',
  nameExample: 'What learners see',
  recognized: 'Embed code recognized.',
  keeps: 'We keep only its link.',
  videoHint: 'YouTube, Vimeo or any video page.',
  addFile: 'Add file',
  change: 'Change',
  hide: 'Hide',
  isFile: 'This is the link of a video file',
  isFileHint: 'It plays here, and is done by how much was watched.',
  startsAtOnce: 'Adding starts when you choose the file.',
  mayRecord: 'Let it use the microphone and camera',
  mayRecordHint: 'Learners need this to talk. Only turn it on for a site you trust.',
} as const;

/** A package that is there already, in place of an upload. */
export const LIBRARY_PACKAGE = {
  lead: 'Is it in the library already?',
  choose: 'Choose from the library',
} as const;

/** What a kind of lesson is called on its tile, and the format it comes in. */
export const TILE: Readonly<Record<Tiled, { name: string; format: string }>> = {
  page: { name: 'Page', format: 'Write it here' },
  video: { name: 'Video', format: 'Link or upload' },
  file: { name: 'File', format: 'PDF, Word or slides' },
  link: { name: 'Web page', format: LINKED },
  package: { name: 'SCORM, cmi5 or H5P', format: 'Upload' },
  coach: { name: 'Coach', format: 'Link' },
  roleplay: { name: 'Roleplay', format: 'Link' },
  assessment: { name: 'Assessment', format: 'Link' },
  simulation: { name: 'Simulation', format: LINKED },
  session: { name: 'Classroom session', format: 'Dates to sign up for' },
  questions: { name: 'Questions', format: 'From the question bank' },
  collection: { name: 'Collection', format: 'Learners add entries' },
  poll: { name: 'Poll', format: 'Ask one question' },
  assignment: { name: 'Assignment', format: 'Learners hand in work' },
};

export const TITLE: Readonly<Record<Exclude<Choice, AddonChoice | 'page'>, string>> = {
  video: 'Add a video',
  file: 'Add a file',
  link: 'Add a web page',
  package: 'Add a package',
  coach: 'Add a coach',
  roleplay: 'Add a roleplay',
  assessment: 'Add an assessment',
  simulation: 'Add a simulation',
  session: 'Add a classroom session',
  questions: 'Add questions',
  collection: 'Add a collection',
  poll: 'Add a poll',
  assignment: 'Add an assignment',
  tool: 'Add an outside tool',
  library: 'From the library',
  course: 'From another course',
};

/** The steps that have a row to themselves under the tiles. */
export const ROW = { tool: 'Outside tool', library: TITLE.library, course: TITLE.course } as const;

export const ADD_LABEL: Readonly<Record<LinkedKind, string>> = {
  video: 'Add video',
  link: 'Add web page',
  coach: 'Add coach',
  roleplay: 'Add roleplay',
  assessment: 'Add assessment',
  simulation: 'Add simulation',
};

export const addChosen = (count: number): string =>
  count > 1 ? `Add ${count} lessons` : 'Add lesson';

export const ADD_TOOL = 'Add tool';
export const ADD_POLL = 'Add poll';
export const ADD_ASSIGNMENT = 'Add assignment';
export const ADD_FILLED: Readonly<Record<Filled, string>> = {
  session: 'Add session',
  questions: TITLE.questions,
  collection: 'Add collection',
  poll: ADD_POLL,
  assignment: ADD_ASSIGNMENT,
};

/** A lesson of an add-on, which has a name of its own. */
export const ADDON = {
  title: (name: string): string => `Add ${name}`,
  by: (maker: string): string => `By ${maker}`,
  madeBy: (maker: string): string => `Made by ${maker}.`,
  add: 'Add lesson',
  isStopped: 'This add-on is stopped for now, so nobody can open it. Ask an admin.',
  isGone: 'This add-on is not there any more. Choose something else.',
} as const;

/** "Coach, link". */
export const RECEIPT = {
  choose: 'Choose one or more',
  chosen: (count: number): string => `${count} chosen`,
  overLimit: (count: number): string => `Choose up to ${count} for this module.`,
  of: (kind: LinkedKind, format: 'link' | 'embed'): string =>
    `${kind === 'link' ? 'Web page' : TILE[kind].name}, ${format === 'link' ? 'link' : 'embed code'}`,
  file: 'File',
  package: 'Package, zip file',
  libraryPackage: 'Package, from the library',
  upload: 'Video, file',
  tool: ROW.tool,
  allLessons: 'All its lessons',
  place: (name: string, module: string): string =>
    name ? `${name}, in ${module}` : `In ${module}`,
} as const;

export const ADDRESS_ERRORS = {
  link: 'Paste the link first.',
  embed: 'Paste the embed code first.',
  scheme: 'Start the link with https://',
  code: 'There is no https link in this embed code. Copy all of the code and paste it again.',
} as const;

/** Where a lesson opens and when it is done, in a line. */
export const SETTINGS_TEXT = {
  file: (percent: string): string => `Plays in the course. Done when ${percent}% is watched.`,
  frame: 'Opens inside the course.',
  tab: 'Opens in a new tab.',
  onConfirm: 'Done when the learner says so.',
  onOpen: 'Done when the learner opens it.',
  onResult: 'Done when the tool sends back a result.',
} as const;
