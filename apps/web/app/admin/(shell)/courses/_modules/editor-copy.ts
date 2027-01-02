import {
  MAX_COURSE_ITEMS,
  MAX_COURSE_MODULES,
  MAX_ITEM_DESCRIPTION_LENGTH,
  MAX_MODULE_ITEMS,
  REMOVED_ITEM_DAYS,
} from '@open-lms/contracts';
import { ownName, placeName } from '../../../../_api/module-name';
import type { FieldErrors } from '../_form/course-form';
import { REMOVED_TITLE } from '../_removed/copy';

export const quoted = (name: string): string => `“${name}”`;

/** A module by its place, with its name after it when it has one. */
const withName = (place: string, title: string, between: string): string =>
  [place, ownName(title)].filter(Boolean).join(between);

export const EDITOR_COPY = {
  editor: 'Modules',
  module: placeName,
  moduleName: (place: number): string => `Name of module ${place}`,
  noName: 'Module name (optional)',
  moduleLabel: (place: number, title: string): string => withName(placeName(place), title, ': '),
  moduleActions: (place: number, title: string): string =>
    withName(`Actions for module ${place}`, title, ', '),
  itemActions: (title: string): string => `Actions for ${title}`,
  newModule: 'New module',
  addItem: 'Add lesson',
  addItemTo: (title: string): string => `Add lesson to ${title}`,
  emptyTitle: 'Nothing in this module yet',
  emptyBody: (takesPackages: boolean): string =>
    takesPackages ? 'Add a page, PDF, video or package.' : 'Add a page, PDF or video.',
  change: 'Change',
  replace: 'Replace the package',
  replaceFileLead: (title: string): string =>
    `“${title}” keeps its name and its place. Learners get the new file once you save.`,
  up: 'Move up',
  down: 'Move down',
  elsewhere: 'Move to another module',
  hide: 'Hide',
  show: 'Show',
  hidden: 'Hidden',
  textAbove: (isThere: boolean): string => (isThere ? 'Change the text above' : 'Add text above'),
  textBelow: (isThere: boolean): string =>
    isThere ? 'Change the text at the end' : 'Add text at the end',
  textAboveTitle: (title: string): string => `Text above ${quoted(title)}`,
  textBelowTitle: (module: string): string => `Text at the end of ${module}`,
  textLead: 'Learners read it between the lessons. It does not count as a lesson.',
  text: 'Text',
  textExample: 'Such as: Watch the next two videos before you meet your manager.',
  textEmpty: 'Leave it empty to remove it.',
  remove: 'Remove',
  noLength: 'No length yet',
  changeTitle: 'Change the lesson',
  moduleSettings: 'Module settings',
  kind: 'How do you add it?',
  kindFixed: 'People have opened it, so it stays what it is.',
  link: 'A link or embed code',
  video: 'A video file',
  title: 'Title',
  itemTitleHint: 'What learners see.',
  description: 'Description',
  descriptionHint: 'Optional. One or two lines.',
  into: 'Module',
  added: 'Added',
  save: 'Save',
  cancel: 'Cancel',
  done: 'Done',
  another: 'Add another lesson',
  packageSaves: 'Everything you changed here is saved first.',
  packageSavesLive:
    'Everything you changed here is saved first. Learners see your changes and the new file right away.',
  uploadLive: 'This course is published, so learners get the file as soon as it is added.',
  /** Of another video for a lesson that has one. */
  startAgain: 'People in the middle start again. People who finished stay finished.',
  carryOnTitle: 'Carry on with the video',
  sameFile: (fileName: string): string => `Choose ${quoted(fileName)} again.`,
  uploadInto: (module: string): string => `New lesson in ${module}`,
  uploadFor: (title: string): string => `New video for ${quoted(title)}`,
  finishedFirst: 'This video is in the course already. Load this page again if you do not see it.',
  uploadNowhere: 'The module or lesson it was for is gone.',
  closeCheckingTitle: 'Close before the check is done?',
  closeChecking: 'The video may still be added. Load this page again to see it.',
  moveTitle: 'Move to another module',
  move: 'Move',
  removeItemTitle: (title: string): string => `Remove ${quoted(title)}?`,
  /** Of what someone has opened: the page is not told whether they finished it. */
  openedItem: 'People who finished it may see their progress go down.',
  openedModule: 'People who finished a lesson in it may see their progress go down.',
  /** The course page has the way to them, once the change is saved. */
  comesBack: `You can bring it back for ${REMOVED_ITEM_DAYS} days, under “${REMOVED_TITLE}” on the course page.`,
  removePackage: (takesPackages: boolean): string =>
    takesPackages
      ? 'You would have to upload its package again to get it back.'
      : 'Packages are not set up on this LMS, so its package cannot be uploaded again.',
  removeVideo: 'You would have to upload its video again to get it back.',
  comeBack: `You can bring saved lessons back for ${REMOVED_ITEM_DAYS} days, under “${REMOVED_TITLE}” on the course page.`,
  hideTitle: (title: string): string => `Hide ${quoted(title)}?`,
  removeModuleTitle: (title: string): string => `Remove ${quoted(title)}?`,
  removeModule: (count: number): string =>
    count === 1 ? 'The lesson in it goes too.' : `The ${count} lessons in it go too.`,
} as const;

/** What a screen reader hears after a change. */
export const SAID = {
  moduleAdded: (place: number): string => `Module ${place} added.`,
  moduleRemoved: (title: string): string => `${title} removed.`,
  moduleMoved: (title: string, place: number, of: number): string =>
    `${title} is now module ${place} of ${of}.`,
  added: (title: string, module: string): string => `${title} added to ${module}.`,
  addedAll: (count: number): string => `${count} lessons added.`,
  textSaved: 'Text saved.',
  textRemoved: 'Text removed.',
  hidden: (title: string): string => `${title} is hidden from learners.`,
  shown: (title: string): string => `${title} is shown to learners.`,
  changed: (title: string): string => `${title} changed.`,
  removed: (title: string): string => `${title} removed.`,
  moved: (title: string, place: number, of: number, module: string): string =>
    `${title} is now lesson ${place} of ${of} in ${module}.`,
} as const;

export const LIMIT_COPY = {
  modules: `A course holds up to ${MAX_COURSE_MODULES} modules.`,
  course: `A course holds up to ${MAX_COURSE_ITEMS} lessons.`,
  module: `A module holds up to ${MAX_MODULE_ITEMS} lessons.`,
} as const;

/** Why an uploaded video did not get to its module or lesson, where a course has other reasons. */
export const VIDEO_WORDS: Readonly<Record<string, string>> = {
  startConflict:
    'If learners started this lesson with other content, create a new lesson. Otherwise, wait a few minutes and choose the file again.',
  module_full: `${LIMIT_COPY.module} Make room there first, or upload the video to another module instead.`,
  course_full: LIMIT_COPY.course,
  not_found:
    'This upload has ended: it was canceled, or its module, lesson or course was removed. Load this page again to see what is there.',
  item_changed:
    'This lesson was changed after the upload started, so it keeps what it has now. Upload the video again to replace that.',
  conflict:
    'This video cannot be added now. Too many uploads may be open, or the lesson may have changed. Cancel an open upload, or load this page again.',
};

/** The course form's errors, where they are about an item instead. */
export const ITEM_ERRORS: FieldErrors = {
  title: 'Give a title of up to 200 characters.',
  description: `Keep the description to ${MAX_ITEM_DESCRIPTION_LENGTH} characters or fewer.`,
};
