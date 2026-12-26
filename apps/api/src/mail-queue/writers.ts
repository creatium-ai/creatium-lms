import { COURSE_ASSIGNED } from '@open-lms/db';
import { writeNewCourses } from '../course-emails/write.js';
import { noMailer, type Mailer } from '../mail/mailer.js';
import { type MailQueue } from './send.js';

/**
 * Who writes each kind of email of the queue. A feature that adds a kind adds its writer here.
 * Without its own web address the LMS cannot put a link in an email. That counts as no mail server,
 * so what waits is not sent months later, when the address is there again.
 */
export const queueMail = (
  mailer: Mailer,
  webOrigin: string | undefined,
): Pick<MailQueue, 'mailer' | 'writers'> => ({
  mailer: webOrigin === undefined ? noMailer : mailer,
  writers: { [COURSE_ASSIGNED]: writeNewCourses(webOrigin ?? '') },
});
