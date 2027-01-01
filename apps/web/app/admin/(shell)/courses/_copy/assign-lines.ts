import type { AssignFileNote, AssignFileReason, AssignFileRow } from '@open-lms/contracts';
import { lineLabel, number } from '../../people/_copy/import';
import { readableDate } from '../_course/model';
import { dueOn } from '../_due/due-copy';
import { quoted } from '../_form/their-changes';

/** The days a line gives, in words, so that a day and a month in the wrong order are seen. */
export const daysText = ({ due, ends }: Pick<AssignFileRow, 'due' | 'ends'>): string =>
  [due ? dueOn(due) : '', ends ? `Access ends ${readableDate(ends)}` : '']
    .filter(Boolean)
    .join(' · ');

/** Under the day of the file, when that is saved but another one is earlier. */
export const earlierDueText = (day: string): string =>
  `A group, a team, another course or a learning path makes this due on ${readableDate(day)}, so that date counts now. The date in your file is saved too, and counts once the other one no longer does.`;

export const NO_EMAIL = 'No email';
export const ALSO_NOTE =
  'They have this course already, but not directly. Saving assigns it to them, so they keep it if the other way ends.';
export const NOTES: Readonly<Record<AssignFileNote, string>> = {
  not_published: 'Not published yet. They see it once it is.',
  not_signed_in: 'Has not signed in yet.',
  keeps_days: 'The file has another date. It is not used.',
  keeps_end: 'The day their access ends stays as it is.',
  completed: 'They completed it before, and that stays.',
  access_ended: 'Their access has ended. Change that on the People tab of the course.',
};

export const REASONS: Readonly<Record<AssignFileReason, string>> = {
  extra_cells:
    'This line is split in the wrong place. Put quotes around a cell that has a comma in it.',
  no_person: 'It has no email.',
  unknown_person: 'This email is not in People. Check it, or add them first.',
  deactivated: 'This person is deactivated. Reactivate them first.',
  no_course: 'It has no course.',
  unknown_course: 'No course matches this. Copy the title from Courses.',
  ambiguous_course: 'Several courses have this title. Paste the right address.',
  duplicate: 'This person and course are on an earlier line.',
  bad_due:
    'The due date cannot be read. In Excel, set the cell to Text, then type it like 2027-01-14.',
  bad_end:
    'The day access ends cannot be read. In Excel, set the cell to Text, then type it like 2027-01-14.',
  unclear_date:
    'It is not clear which number is the month. In Excel, set the cell to Text, then type the date like 2027-01-14.',
  due_passed: 'The due date has passed. Write a later day, or leave it empty.',
  end_passed: 'The day access ends has passed. Write a later day, or leave it empty.',
  due_after_end: 'The due date is after the day access ends. Write an earlier due date.',
};
const endsAlready = (day: string): string =>
  `Their access already ends on ${readableDate(day)}, before this due date. Write an earlier one, or first change that day on the People tab of the course.`;
const hasEnded = (day: string): string =>
  `Their access ended on ${readableDate(day)}. To assign the course again, first change that day on the People tab of the course.`;
export const reasonText = ({ reason, otherLine, endsNow, notes }: AssignFileRow): string => {
  if (endsNow) {
    return notes.includes('access_ended') ? hasEnded(endsNow) : endsAlready(endsNow);
  }
  if (reason === 'duplicate' && otherLine) {
    const other = lineLabel(otherLine).toLowerCase();
    return `This person and course are on ${other} too. Only ${other} counts, so you can delete this one.`;
  }
  return reason ? REASONS[reason] : '';
};

/** Which of its dates a reason is about. */
const ABOUT_DATES: Readonly<Partial<Record<AssignFileReason, readonly ('due' | 'ends')[]>>> = {
  bad_due: ['due'],
  bad_end: ['ends'],
  unclear_date: ['due', 'ends'],
  due_passed: ['due'],
  end_passed: ['ends'],
  due_after_end: ['due', 'ends'],
};
const DATE_NAMES = { due: 'due date', ends: 'access ends' } as const;
/** The dates that stop a line, as they were typed, to find the cell by. Empty for another reason. */
export function typedDatesText({ reason, typed, endsNow }: AssignFileRow): string {
  // The end in the file is not the one that is in the way then.
  const about = endsNow ? (['due'] as const) : ((reason && ABOUT_DATES[reason]) ?? []);
  const dates = about
    .filter((date) => typed[date] !== '')
    .map((date) => `${DATE_NAMES[date]} ${quoted(typed[date])}`);
  return dates.length > 0 ? `In your file: ${dates.join(', ')}` : '';
}

/** In a few words, for a count of each. */
export const REASONS_IN_SHORT: Readonly<Record<AssignFileReason, string>> = {
  extra_cells: 'Split in the wrong place',
  no_person: 'No email',
  unknown_person: 'Email not in People',
  deactivated: 'Person is deactivated',
  no_course: 'No course',
  unknown_course: 'Course not found',
  ambiguous_course: 'Several courses with one title',
  duplicate: 'Same as another line',
  bad_due: 'Due date cannot be read',
  bad_end: 'End of access cannot be read',
  unclear_date: 'Date is not clear',
  due_passed: 'Due date has passed',
  end_passed: 'End of access has passed',
  due_after_end: 'Due date after the end of access',
};
/** How many lines have each reason, the most first: one wrong title can stop hundreds of them. */
export const reasonsText = (rows: readonly AssignFileRow[]): string =>
  countedReasons(rows, REASONS_IN_SHORT);

/** The same for the reasons of another kind of file. */
export function countedReasons<Reason extends string>(
  rows: readonly { reason?: Reason }[],
  inShort: Readonly<Record<Reason, string>>,
): string {
  const counts = new Map<Reason, number>();
  rows.forEach(({ reason }) => reason && counts.set(reason, (counts.get(reason) ?? 0) + 1));
  return [...counts]
    .sort(([, one], [, other]) => other - one)
    .map(([reason, count]) => `${inShort[reason]}: ${number(count)}`)
    .join(' · ');
}
