/** What is recorded of the emails learners get: on or off, and for reminders their days. */
export const EMAIL_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  courseEmails: ([stands]) => `Course emails: ${stands}`,
  reminders: ([stands]) => `Reminders: ${stands}`,
  daysBefore: (days) => `Days before the due date: ${days.join(', ') || 'none'}`,
  daysAfter: (days) => `Days after the due date: ${days.join(', ') || 'none'}`,
};
