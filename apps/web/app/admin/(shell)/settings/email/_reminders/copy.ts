import type { DaysKey } from './days';

export const TITLE = 'Due date reminders';
export const NOTE = 'Learners get at most one email a day with every course due soon or late.';
export const MANAGERS = 'Also email team managers once a week';
export const MANAGERS_NOTE =
  'Managers get a list of team members with overdue courses. If no one is late, they get no email.';
export const CHANGED =
  'The reminders were changed since you opened this page, so your change was not saved. This is how they are now.';
export const UNKNOWN =
  'No answer came back, so how the reminders are saved is not known. Reload to see.';
export const LEGENDS: Readonly<Record<DaysKey, string>> = {
  daysBefore: 'Before the due date',
  daysAfter: 'After the due date',
};

export const dayLabel = (day: number): string => (day === 1 ? '1 day' : `${day} days`);
