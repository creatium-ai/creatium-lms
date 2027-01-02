const EVERY: Readonly<Record<string, string>> = {
  week: 'They get it by email every week',
  month: 'They get it by email every month',
};
const NOTICES: Readonly<Record<string, string>> = {
  course_assigned: 'New courses',
  course_due: 'Due dates',
  team_late: 'Late people on their teams',
  team_finished: 'Who finished a course on their teams',
  message: 'Messages',
  community: 'Replies in Community',
};

/** The email settings and who answers requests, as the audit log has them, and who gets a report. */
export const EMAIL_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  managersAnswer: ([stands]) => `Direct managers answer course requests: ${stands}`,
  courseEmails: ([stands]) => `Course emails: ${stands}`,
  reminders: ([stands]) => `Reminders: ${stands}`,
  managerEmails: ([stands]) => `Weekly emails to team managers about who is late: ${stands}`,
  completionEmails: ([stands]) => `Weekly emails to team managers about who finished: ${stands}`,
  every: ([every = '']) => EVERY[every] ?? 'They get no more emails about it',
  daysBefore: (days) => `Days before the due date: ${days.join(', ') || 'none'}`,
  daysAfter: (days) => `Days after the due date: ${days.join(', ') || 'none'}`,
  // What a person chose for themselves.
  notice: ([notice = '']) => `About: ${NOTICES[notice] ?? notice}`,
  channel: ([channel]) => `Sent by: ${channel}`,
  choice: ([choice]) => `Now: ${choice}`,
};
