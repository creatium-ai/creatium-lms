import { REMINDERS_DETAILS, REMINDERS_TARGETS, type RemindersAudit } from './audit-reminders.js';
import { oneOf } from './audit-roles.js';

const ON_OFF = ['on', 'off'] as const;

/** Whether a company emails learners about new courses, as it is after the change. */
export interface CourseEmailsAudit extends RemindersAudit {
  'course_emails.changed': { courseEmails: (typeof ON_OFF)[number] };
}

export const COURSE_EMAILS_DETAILS = {
  'course_emails.changed': ({ courseEmails }: CourseEmailsAudit['course_emails.changed']) => ({
    courseEmails: oneOf(ON_OFF, courseEmails, 'on or off'),
  }),
  ...REMINDERS_DETAILS,
};

export const COURSE_EMAILS_TARGETS = {
  'course_emails.changed': 'organisation',
  ...REMINDERS_TARGETS,
} as const satisfies Record<keyof CourseEmailsAudit, string>;
