import type { DaysKey } from './days';

export const TITLE = 'Due date reminders';
export const NOTE = 'Learners get at most one email a day with every course due soon or late.';
export const WEEKLY = 'Weekly emails to team managers';
/** The two emails to managers. Each goes out only when there is somebody to name. */
export const WEEKLY_EMAILS = [
  {
    key: 'managers',
    label: 'Who is late',
    note: 'Team members with overdue courses. If no one is late, no email is sent.',
  },
  {
    key: 'completions',
    label: 'Who finished a course',
    note: 'Team members who finished a course last week, and the day. If no one did, no email is sent.',
  },
] as const;
export const CHANGED =
  'The reminders were changed since you opened this page, so your change was not saved. This is how they are now.';
export const UNKNOWN =
  'No answer came back, so how the reminders are saved is not known. Reload to see.';
export const LEGENDS: Readonly<Record<DaysKey, string>> = {
  daysBefore: 'Before the due date',
  daysAfter: 'After the due date',
};

export const dayLabel = (day: number): string => (day === 1 ? '1 day' : `${day} days`);
