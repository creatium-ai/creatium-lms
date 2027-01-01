const EVERY: Readonly<Record<string, string>> = {
  week: 'They get it by email every week',
  month: 'They get it by email every month',
};

/** The email settings recorded in the audit log, and who gets a report by email. */
export const EMAIL_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  courseEmails: ([stands]) => `Course emails: ${stands}`,
  reminders: ([stands]) => `Reminders: ${stands}`,
  managerEmails: ([stands]) => `Weekly emails to team managers: ${stands}`,
  every: ([every = '']) => EVERY[every] ?? 'They get no more emails about it',
  daysBefore: (days) => `Days before the due date: ${days.join(', ') || 'none'}`,
  daysAfter: (days) => `Days after the due date: ${days.join(', ') || 'none'}`,
};
