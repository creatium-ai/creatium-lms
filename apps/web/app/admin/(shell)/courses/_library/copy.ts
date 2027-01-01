import type { LibraryContent, LibraryKind } from '@open-lms/contracts';
import { FILE_LABEL, type FileShown } from '../../../../_api/lesson-file';
import { ACTIVITY_LABEL, type LinkShown } from '../../../../_api/link-activity';
import { CONTENT_PACKAGE } from '../_copy/kinds';
import { LINK_COPY } from '../_form/link-shown';
import type { ShownLibraryKind } from './load';

/** What is added with a form. A page is written instead, and an outside tool comes over the API. */
export type FormKind = Exclude<LibraryKind, 'page' | 'lti'>;
export type FormContent = Extract<LibraryContent, { kind: FormKind }>;
/** What is added by its address. A file is uploaded instead. */
export type LinkedKind = Exclude<FormKind, 'file'>;

const LINKED_LABEL: Readonly<Record<LinkedKind, string>> = {
  video: 'Video',
  link: 'Web page',
  coach: 'Coach',
  roleplay: 'Roleplay',
};
const KIND_LABEL: Readonly<Record<ShownLibraryKind, string>> = {
  page: 'Page',
  file: 'File',
  lti: 'Outside tool',
  scorm: 'SCORM package',
  cmi5: 'cmi5 package',
  other: 'Another type',
  ...LINKED_LABEL,
};

type Labelled = { kind: ShownLibraryKind; untracked?: boolean } & LinkShown & FileShown;

/** What an item is. A link that is more than a page says what it is, and a file its type. */
export function libraryLabel({ kind, activity, fileType, untracked }: Labelled): string {
  if (activity) {
    return ACTIVITY_LABEL[activity];
  }
  if (untracked) {
    return CONTENT_PACKAGE;
  }
  return fileType ? FILE_LABEL[fileType] : KIND_LABEL[kind];
}

export const KIND_CHOICES = (Object.keys(LINKED_LABEL) as LinkedKind[]).map((value) => ({
  value,
  label: LINKED_LABEL[value],
}));

/** The types to show only the items of. */
export const KIND_FILTERS: readonly { value: LibraryKind; label: string }[] = [
  { value: 'page', label: 'Pages' },
  { value: 'file', label: 'Files' },
  { value: 'video', label: 'Videos' },
  { value: 'coach', label: 'Coaches' },
  { value: 'roleplay', label: 'Roleplays' },
  { value: 'link', label: 'Web pages' },
];
export const PACKAGE_FILTERS = [
  { value: 'scorm', label: 'SCORM packages' },
  { value: 'cmi5', label: 'cmi5 packages' },
] as const;

/** What is offered, or what was put away. */
export const PLACES = [
  { value: 'offered', label: 'Available' },
  { value: 'archived', label: 'Archived' },
] as const;

/** What an item is and how many courses have it. */
export const kindAndUse = (item: Labelled, courses: number): string => {
  const label = libraryLabel(item);
  if (courses === 0) {
    return `${label}, not in a course yet`;
  }
  return `${label}, in ${courses === 1 ? '1 course' : `${courses.toLocaleString('en-US')} courses`}`;
};

export const LIBRARY_COPY = {
  title: 'Library',
  intro: 'Videos, pages, files, coaches and roleplays for your courses.',
  add: 'Add to library',
  questions: 'Question bank',
  /** Under an uploaded video, which is a course by itself. */
  uploaded: 'Uploaded video',
  own: 'On their own',
  search: 'Search the library',
  type: 'Type',
  ownType: 'Library type',
  anyType: 'All',
  allTypes: 'All types',
  show: 'Show',
  list: 'Library',
  region: 'Library items',
  pages: 'Pages of the library',
  /** What the list holds, in the words for why it could not be loaded. */
  rows: 'library items',
  emptyTitle: 'Nothing in the library yet',
  emptyBody: 'Write a page, or add a file, a web page or a video, and it can go in any course.',
  noMatchTitle: 'Nothing matches that search',
  noMatchBody: 'Try another word or type, or add it to the library.',
  noneArchivedTitle: 'Nothing is archived',
  noneArchivedBody: 'What you archive is kept here, and you can restore it.',
  back: 'Back to the library',
  toLibrary: 'Go to the library',
  seeArchived: 'Show archived items',
  pastEndTitle: 'No more items',
  pastEndBody: 'This page is past the end of the library.',
  firstPage: 'Go to the first page',
  clear: 'Clear search and filters',
  recovered: 'That page link no longer works, so this is the first page.',
  refusedType: 'That package type is unavailable, so the type filter was cleared.',
  refusedSearch:
    'That search could not be run, so everything is shown. A search can be up to 100 characters.',
  loading: 'Loading the library.',
} as const;

/** What can be added. What is not added by its link is a course by itself for now. */
export const ADD_COPY = {
  title: 'What do you want to add?',
  file: 'File',
  fileNote: 'PDF, Word or slides',
  byLink: 'By link',
  alone: 'Other ways',
  aloneNote: 'These are assigned on their own for now, not inside a course.',
  tool: 'Assessment',
  video: 'Upload a video',
  package: 'Upload a package',
  libraryPackage: 'SCORM or cmi5 package',
  libraryPackageNote: 'A zip for many courses',
} as const;

export const ADD_PACKAGE_COPY = {
  title: 'Add a package',
  lead: 'It is kept here once, and many courses can use it.',
  another: 'Choose another file',
  maybeThere:
    'The package may be in the library already. Try again to find out: the same file is not added twice.',
  closing: {
    sending: { title: 'Stop sending the package?', message: 'Nothing of it is kept.' },
    sendingAgain: {
      title: 'Stop sending the package?',
      message:
        'It may be in the library already, from the first try. Look there before you send it again.',
    },
    checking: {
      title: 'Close before the check is done?',
      message:
        'The package may still be added to the library, but you will not see whether it was, or why not.',
    },
  },
} as const;

export const showAllText = (total: number): string => `Show all ${total}`;
export const itemsText = (count: number): string => (count === 1 ? '1 item' : `${count} items`);
export const addedText = (title: string): string => `${title} is in the library.`;

/** Said over a page whose item no longer has the words written here. It can be the person's own lost save. */
export const movedPageText = (title: string | null, isPage: boolean): string =>
  [
    'What is saved here was changed after you opened this page. It may have been you, if an answer was lost.',
    ...(title === null ? [] : [`It is called “${title}” there now.`]),
    ...(isPage ? ['Its words there are not these.'] : []),
    'What you wrote is still here: press Done again to use it instead.',
  ].join(' ');

/** The fields of the form, in the order they are shown. */
export const ITEM_FIELDS = ['url', 'targetId', 'length', 'title', 'description'] as const;
export type ItemField = (typeof ITEM_FIELDS)[number];

export const ITEM_COPY = {
  url: 'Link',
  urlExample: 'https://',
  name: 'Title',
  nameHint: 'What learners will see',
  description: 'Description',
  descriptionHint: 'One or two lines, optional',
  targetId: 'ID',
  length: 'Length',
  lengthHint: 'Optional here. A course needs it before the video is published.',
  minutes: 'Minutes',
  seconds: 'Seconds',
  add: 'Add to library',
  adding: 'Adding…',
} as const;

/** The title of the form, by what is added. */
export const ITEM_TITLE: Readonly<Record<FormKind, string>> = {
  file: 'Add a file',
  link: 'Add a web page',
  video: 'Add a video',
  coach: 'Add a coach',
  roleplay: 'Add a roleplay',
};

export const URL_HINT: Readonly<Record<LinkedKind, string>> = {
  link: LINK_COPY.urlHint,
  video: 'The video file people watch in the LMS.',
  coach: 'The address of the server the coach runs on.',
  roleplay: 'The address of the server the roleplay runs on.',
};

export const TARGET_HINT = 'What that server calls it. Letters, numbers, - and _ only.';

export const ITEM_ERRORS: Readonly<Record<ItemField, string>> = {
  url: 'Give a full address that starts with https:// or http://, without a name or password.',
  targetId: 'Give the ID in letters, numbers, - and _, up to 128 of them.',
  length: 'Give the length in whole minutes and seconds, up to 24 hours.',
  title: 'Give it a title of up to 200 characters, on one line.',
  description: 'Keep the description to 500 characters or fewer.',
};

export const SERVER_URL_ERROR =
  'Give the address of the server alone, starting with https:// or http://, with nothing after a ? or #.';

/** The API has no reason of its own to refuse a new item, so this should not be seen. */
export const NOT_ADDED = 'This could not be added as it is. Check it, then try again.';
