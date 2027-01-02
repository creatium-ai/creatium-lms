import type { CategoryRuleCount } from '@open-lms/contracts';
import { failureText } from '../_copy/reasons';
import { DUE_COPY, dueText } from '../_due/due-copy';
import { people } from '../_enrol/enrol-copy';
import type { Refused } from './change';

export const CATEGORY_COPY = {
  title: 'Assigned categories',
  intro: 'People get every published course of the category, also those you add later.',
  list: 'Categories and who gets them',
  empty: 'No category is assigned yet.',
  noCategories: 'No course has a category yet. Give a course one first.',
  assign: 'Assign a category',
  category: 'Category',
  choose: 'Choose a category',
  counting: 'Counting',
  save: 'Assign',
  saving: 'Assigning',
  cancel: 'Cancel',
  remove: 'Remove',
  removeBody:
    'People who have these courses only through this lose them, and what they did is kept. People who finished one of them keep it.',
  more: 'There are more than can be shown here.',
} as const;

export const coursesText = (count: number): string =>
  count === 1 ? '1 course' : `${count} courses`;

export const assignCategoryName = (category: string): string => `Assign ${category}`;
export const removeName = (category: string, who: string): string =>
  `Remove ${category} from ${who}`;
export const removeTitle = (category: string, who: string): string =>
  `Take ${category} from ${who}?`;
export const removedText = (category: string, who: string): string =>
  `${who} no longer has ${category}.`;
export const assignedText = (category: string, who: string, created: boolean): string =>
  created ? `${who} now has ${category}.` : `${who} had ${category} already, so nothing changed.`;

/** What saving would do now, before it is done. */
export function countText({ courses, people: all, assigned }: CategoryRuleCount): string {
  if (assigned) {
    const due = dueText(assigned.due);
    return `They have this category already${due === null ? '' : `. ${due}`}.`;
  }
  return `${coursesText(courses)} for ${people(all)}.`;
}

const GONE = 'This category, group or team is no longer there. Choose again.';
const MEANWHILE =
  'They have this category with another due date, or something else was changed at that moment. To change the date, remove it and assign it again.';

export function refusedText(failure: Refused): string {
  switch (failure.kind) {
    case 'past':
      return DUE_COPY.dateWrong;
    case 'gone':
      return GONE;
    default:
      return failureText(failure, MEANWHILE);
  }
}
