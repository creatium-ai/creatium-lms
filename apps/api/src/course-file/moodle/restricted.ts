import { allAt, at, type Element, textAt } from './xml.js';

/** Since Moodle 2.7. Each condition has a type: a date, a grade, a group. */
const CONDITION = /"type"\s*:/;
/** How Moodle up to 2.6 kept a condition of a lesson, a grade or a field of the person. */
const OLD_CONDITIONS = ['availability', 'availability_field'];

/** Older backups have a zero where there is no day and no group. */
const isSet = (element: Element | undefined, name: string): boolean =>
  !['', '0'].includes(textAt(element, name));

const hasOldLimit = (element: Element | undefined, names: readonly string[]): boolean =>
  names.some((name) => isSet(element, name)) ||
  [element, at(element, 'availability_info')].some((holder) =>
    OLD_CONDITIONS.some((name) => allAt(holder, name).some(({ children }) => children.length > 0)),
  );

/** Whether only some people can open this activity, or only on some days. */
export const isRestricted = (settings: Element | undefined): boolean =>
  CONDITION.test(textAt(settings, 'availability')) ||
  hasOldLimit(settings, ['availablefrom', 'availableuntil', 'groupmembersonly']);

/** The same for a section, where an older Moodle named the grouping alone. */
export const isSectionRestricted = (section: Element | undefined): boolean =>
  CONDITION.test(textAt(section, 'availabilityjson')) ||
  hasOldLimit(section, ['availablefrom', 'availableuntil', 'groupingid']);
