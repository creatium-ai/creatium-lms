import type { Failure } from '../_actions/outcome';
import { failureText } from '../_copy/reasons';
import type { CategoryInUse, Renamed } from './rename';

export const RENAME_COPY = {
  rename: 'Rename',
  renaming: 'Renaming…',
  merge: 'Merge',
  merging: 'Merging…',
  cancel: 'Cancel',
  name: 'Name',
  scope: 'Subcategories keep their current names and paths.',
  needed: 'Give the category a name.',
} as const;

export const renameTitle = (category: string): string => `Rename ${category}`;

const courses = (count: number): string => (count === 1 ? '1 course' : `${count} courses`);

/** The heading on the page counts fewer: it leaves out what is assigned on its own. */
export const changesText = (count: number): string =>
  `This changes ${courses(count)}: all that are in it, with drafts and those assigned on their own.`;

export const mergeText = (other: CategoryInUse, count: number): string =>
  `${other.name} is in use. Its ${courses(other.count)} and ${
    count === 1 ? 'this 1 course' : `these ${count}`
  } become one category.`;

export const renamedText = (from: string, { category, courses: count, merged }: Renamed): string =>
  `${from} is now ${merged ? `part of ${category}` : category}. ${courses(count)} changed.`;

export const goneText = (category: string): string =>
  `No course is in ${category} any more. Someone may have renamed it. This is the list as it is now.`;

export const renamedAlreadyText = (from: string, to: string): string => `${from} is now ${to}.`;

export const mergedAlreadyText = (from: string, to: string): string =>
  `No course is in ${from} any more, and ${to} is there. Look in it for the courses.`;

export const eitherText = (from: string, names: readonly string[]): string =>
  `No course is in ${from} any more. ${names.join(' and ')} are there: look in them for the courses.`;

export const unknownText = (category: string): string =>
  `No answer came back, so whether ${category} was renamed is not known. Reload to see.`;

/** `conflict`: the API sees a name in use that this page cannot find. */
export const notRenamed = (failure: Failure): string =>
  failureText(failure, 'This name is in use already. Reload the page to see the categories.');
