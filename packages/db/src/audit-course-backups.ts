import { count } from './audit-people.js';
import { oneOf } from './audit-roles.js';

const EVERY = ['off', 'weekly', 'monthly'] as const;

/** What a company chose for the course files that the LMS makes by itself. */
export interface CourseBackupsChange {
  courseFiles: (typeof EVERY)[number];
  /** How many of each course stay. Left out when it is off. */
  filesKept?: string;
}
export interface CourseBackupsAudit {
  'course_backups.changed': CourseBackupsChange;
}

export const COURSE_BACKUPS_DETAILS = {
  'course_backups.changed': ({ courseFiles, filesKept }: CourseBackupsChange) => ({
    courseFiles: oneOf(EVERY, courseFiles, 'how often'),
    ...(filesKept !== undefined && { filesKept: count(filesKept) }),
  }),
};

export const COURSE_BACKUPS_TARGETS = {
  'course_backups.changed': 'organisation',
} as const satisfies Record<keyof CourseBackupsAudit, string>;
