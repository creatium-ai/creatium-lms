import { type AuditActor, recordAudit } from '../audit.js';
import { type AllLearnersExported, type LearnersExported } from '../audit-course-files.js';
import { type Database } from '../sign-in.js';

/** Notes that someone took the learners of a course as a file. */
export const recordLearnersFile = (
  db: Database,
  actor: AuditActor,
  courseId: string,
  details: LearnersExported,
): Promise<void> =>
  db.transaction((tx) =>
    recordAudit(tx, actor, { action: 'course.learners_exported', targetId: courseId, details }),
  );

/** The same for a file with the learners of every course. */
export const recordAllLearnersFile = (
  db: Database,
  actor: AuditActor,
  details: AllLearnersExported,
): Promise<void> =>
  db.transaction((tx) =>
    recordAudit(tx, actor, {
      action: 'enrolment.exported',
      targetId: actor.organisationId,
      details,
    }),
  );
