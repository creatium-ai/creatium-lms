import type { DaysKey } from './days';

export const TITLE = 'Due date reminders';
export const NOTE =
  'Learners get an email when a course is due soon or late. One a day at most, with all of these courses.';
export const MANAGERS = 'Also email team managers once a week';
export const MANAGERS_NOTE = 'They see who on their teams is late.';
export const CHANGED =
  'The reminders were changed since you opened this page, so your change was not saved. This is how they are now.';
export const NOT_KEPT = 'No answer came back. This is how the reminders are saved now.';
export const UNKNOWN =
  'No answer came back, so how the reminders are saved is not known. Reload to see.';
export const LEGENDS: Readonly<Record<DaysKey, string>> = {
  daysBefore: 'Before the due date',
  daysAfter: 'After the due date',
};

export const dayLabel = (day: number): string => (day === 1 ? '1 day' : `${day} days`);
