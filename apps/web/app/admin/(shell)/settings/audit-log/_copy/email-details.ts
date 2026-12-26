/** What is recorded of the emails learners get: on or off, and for reminders their days and the email to managers. */
export const EMAIL_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  courseEmails: ([stands]) => `Course emails: ${stands}`,
  reminders: ([stands]) => `Reminders: ${stands}`,
  managerEmails: ([stands]) => `Weekly emails to team managers: ${stands}`,
  daysBefore: (days) => `Days before the due date: ${days.join(', ') || 'none'}`,
  daysAfter: (days) => `Days after the due date: ${days.join(', ') || 'none'}`,
};
