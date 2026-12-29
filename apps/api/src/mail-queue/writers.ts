import { COURSE_ASSIGNED, COURSE_DUE, OWN_SIGN_IN } from '@open-lms/db';
import { writeNewCourses } from '../course-emails/write.js';
import { type Mailer } from '../mail/mailer.js';
import { writeOwnSignIn } from '../my-sign-in/write.js';
import { fillReminders } from '../reminders/fill.js';
import { writeReminder } from '../reminders/write.js';
import { type MailQueue } from './send.js';

/**
 * Who writes each kind of email of the queue. A feature that adds a kind adds its writer here.
 * Without its own web address the LMS cannot put a link in an email. For those that need one that
 * counts as no mail server, so what waits is not sent months later, when the address is there again.
 */
export function queueMail(
  mailer: Mailer,
  webOrigin: string | undefined,
): Pick<MailQueue, 'mailer' | 'writers' | 'needLinks' | 'fill'> {
  const signIn = { [OWN_SIGN_IN]: writeOwnSignIn(webOrigin) };
  if (webOrigin === undefined) {
    return { mailer, writers: signIn, needLinks: [COURSE_ASSIGNED, COURSE_DUE] };
  }
  const writers = {
    ...signIn,
    [COURSE_ASSIGNED]: writeNewCourses(webOrigin),
    [COURSE_DUE]: writeReminder(webOrigin),
  };
  return { mailer, writers, fill: fillReminders };
}
