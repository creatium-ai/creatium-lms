import type { DueDate } from '@open-lms/contracts';
import { dueText } from '../_due/due-copy';
import { sameDue } from '../_due/model';

const IN_DETAILS =
  'open the Details tab and choose “Change due date” next to its name under “Assigned to”';
const ALREADY = {
  inList: { has: 'this group or team has this course already', how: IN_DETAILS },
  afterCourse: { has: 'that course gives this one already', how: IN_DETAILS },
  fromGroup: {
    has: 'this group has this course already',
    how: 'open the course, go to Details, and choose “Change due date” next to the group under “Assigned to”',
  },
};
/** Where a course is being given: on its page, from a group's page, or after another course. */
export type GivenFrom = keyof typeof ALREADY;

const NO_DUE = 'without a due date';
const NOTHING = 'Assigning it again changes nothing.';
const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const hasDate = (due: DueDate): boolean => due.kind !== 'none';

const changeText = (from: GivenFrom, dated: boolean): string =>
  `${dated ? 'To change that date' : 'To set a due date'}, ${ALREADY[from].how}.`;

const differsText = (from: GivenFrom, dated: boolean): string =>
  `${ALREADY[from].has} ${dated ? 'with another due date' : NO_DUE}. ${changeText(from, dated)}`;

/** The API gives one code for another change at the same moment and for another due date. */
export const otherDueText = (from: GivenFrom): string =>
  `Another change was being made, or ${differsText(from, true)} Otherwise try again.`;

/** `there`: the due date they have the course with. */
export function alreadyText(there: DueDate, from: GivenFrom): string {
  const due = dueText(there);
  const when = due === null ? NO_DUE : due.charAt(0).toLowerCase() + due.slice(1);
  return sentence(`${ALREADY[from].has}, ${when}.`);
}

/** Whether the API would refuse to save it. `chosen` is null while no whole date is filled in. */
export const isRefused = (there: DueDate, chosen: DueDate | null): boolean =>
  chosen !== null && hasDate(chosen) && !sameDue(there, chosen);

interface Again {
  there: DueDate;
  chosen: DueDate | null;
  from: GivenFrom;
}

/** What assigning it once more would do, and where the due date is changed. */
export function againNote({ there, chosen, from }: Again): string {
  const change = changeText(from, hasDate(there));
  if (chosen === null) {
    return change;
  }
  if (isRefused(there, chosen)) {
    return sentence(differsText(from, hasDate(there)));
  }
  return hasDate(chosen) ? NOTHING : `${NOTHING} ${change}`;
}
