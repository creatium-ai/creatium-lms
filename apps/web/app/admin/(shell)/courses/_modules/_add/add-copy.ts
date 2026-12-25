import type { Choice, LinkedKind, Tiled } from './choices';

const LINKED = 'Link or embed code';

export const ADD_COPY = {
  ask: 'What are you adding?',
  read: 'Watch or read',
  practice: 'Practice or test',
  back: 'Back',
  format: 'How do you add it?',
  link: 'Link',
  embed: 'Embed code',
  linkExample: 'https://',
  embedExample: '<iframe src="https://…"></iframe>',
  name: 'Name',
  nameExample: 'What learners see',
  recognized: 'Embed code recognized.',
  keeps: 'We keep only its link.',
  videoHint: 'YouTube, Vimeo or any video page.',
  change: 'Change',
  hide: 'Hide',
  isFile: 'This is the link of a video file',
  isFileHint: 'It plays here, and is done by how much was watched.',
  startsAtOnce: 'Adding starts when you choose the file.',
  mayRecord: 'Let it use the microphone and camera',
  mayRecordHint: 'Learners need this to talk. Only turn it on for a site you trust.',
} as const;

/** What a kind of lesson is called on its tile, and the format it comes in. */
export const TILE: Readonly<Record<Tiled, { name: string; format: string }>> = {
  page: { name: 'Page', format: 'Write it here' },
  video: { name: 'Video', format: LINKED },
  link: { name: 'Web page or PDF', format: LINKED },
  package: { name: 'SCORM or cmi5', format: 'Zip file' },
  coach: { name: 'Coach', format: LINKED },
  roleplay: { name: 'Roleplay', format: LINKED },
  assessment: { name: 'Assessment', format: LINKED },
  simulation: { name: 'Simulation', format: LINKED },
};

export const TITLE: Readonly<Record<Exclude<Choice, 'page'>, string>> = {
  video: 'Add a video',
  link: 'Add a web page or PDF',
  package: 'Add a package',
  coach: 'Add a coach',
  roleplay: 'Add a roleplay',
  assessment: 'Add an assessment',
  simulation: 'Add a simulation',
  library: 'From the library',
};

export const ADD_LABEL: Readonly<Record<LinkedKind, string>> = {
  video: 'Add video',
  link: 'Add web page',
  coach: 'Add coach',
  roleplay: 'Add roleplay',
  assessment: 'Add assessment',
  simulation: 'Add simulation',
};

/** The button for what is chosen in the library. */
export const addChosen = (count: number): string =>
  count > 1 ? `Add ${count} lessons` : 'Add lesson';

/** "Coach, link". */
export const RECEIPT = {
  of: (kind: LinkedKind, format: 'link' | 'embed'): string =>
    `${kind === 'link' ? 'Web page' : TILE[kind].name}, ${format === 'link' ? 'link' : 'embed code'}`,
  package: 'Package, zip file',
  allLessons: 'All its lessons',
  choose: 'Choose one or more',
  chosen: (count: number): string => `${count} chosen`,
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
} as const;
