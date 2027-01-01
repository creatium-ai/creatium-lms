/** The email settings recorded in the audit log. */
export const EMAIL_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  courseEmails: ([stands]) => `Course emails: ${stands}`,
  reminders: ([stands]) => `Reminders: ${stands}`,
  managerEmails: ([stands]) => `Weekly emails to team managers about who is late: ${stands}`,
  completionEmails: ([stands]) => `Weekly emails to team managers about who finished: ${stands}`,
  daysBefore: (days) => `Days before the due date: ${days.join(', ') || 'none'}`,
  daysAfter: (days) => `Days after the due date: ${days.join(', ') || 'none'}`,
};
