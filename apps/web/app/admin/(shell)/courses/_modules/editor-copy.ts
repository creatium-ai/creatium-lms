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
  up: 'Move up',
  down: 'Move down',
  elsewhere: 'Move to another module',
  remove: 'Remove',
  noLength: 'No length yet',
  changeTitle: 'Change the lesson',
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
    'Everything you changed here is saved first. Learners see your changes and the package right away.',
  moveTitle: 'Move to another module',
  move: 'Move',
  removeItemTitle: (title: string): string => `Remove ${quoted(title)}?`,
  /** Of what someone has opened: the page is not told whether they finished it. */
  openedItem: 'People who finished it may see their progress go down.',
  openedModule: 'People who finished a lesson in it may see their progress go down.',
  /** The course page has the way to them, once the change is saved. */
  comesBack: `You can bring it back for ${REMOVED_ITEM_DAYS} days, under “${REMOVED_TITLE}” on the course page.`,
  comeBack: `You can bring back only saved lessons for ${REMOVED_ITEM_DAYS} days, under “${REMOVED_TITLE}” on the course page.`,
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

/** The course form's errors, where they are about an item instead. */
export const ITEM_ERRORS: FieldErrors = {
  title: 'Give a title of up to 200 characters.',
  description: `Keep the description to ${MAX_ITEM_DESCRIPTION_LENGTH} characters or fewer.`,
};
