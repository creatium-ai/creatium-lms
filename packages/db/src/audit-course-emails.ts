import { oneOf } from './audit-roles.js';

const ON_OFF = ['on', 'off'] as const;

/** Whether a company emails learners about new courses, as it is after the change. */
export interface CourseEmailsAudit {
  'course_emails.changed': { courseEmails: (typeof ON_OFF)[number] };
}

export const COURSE_EMAILS_DETAILS = {
  'course_emails.changed': ({ courseEmails }: CourseEmailsAudit['course_emails.changed']) => ({
    courseEmails: oneOf(ON_OFF, courseEmails, 'on or off'),
  }),
};

export const COURSE_EMAILS_TARGETS = {
  'course_emails.changed': 'organisation',
} as const satisfies Record<keyof CourseEmailsAudit, string>;
