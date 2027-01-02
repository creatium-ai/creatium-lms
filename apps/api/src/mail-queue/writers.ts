import { COURSE_ASSIGNED, COURSE_DUE, OWN_SIGN_IN, TEAM_FINISHED, TEAM_LATE } from '@open-lms/db';
import { writeNewCourses } from '../course-emails/write.js';
import { type Mailer } from '../mail/mailer.js';
import { writeOwnSignIn } from '../my-sign-in/write.js';
import { fillReminders } from '../reminders/fill.js';
import { writeFinished, writeManagerReminder, writeReminder } from '../reminders/write.js';
import { type MailQueue } from './send.js';

/**
 * Who writes each kind of email of the queue. A feature that adds a kind adds its writer here.
 * Without its own web address the LMS cannot put a link in an email. Those that need one wait for
 * twelve hours, as without a mail server, and are not sent months later, when the address is there.
 */
export function queueMail(
  mailer: Mailer,
  webOrigin: string | undefined,
): Pick<MailQueue, 'mailer' | 'writers' | 'needLinks' | 'fill'> {
  const signIn = { [OWN_SIGN_IN]: writeOwnSignIn(webOrigin) };
  if (webOrigin === undefined) {
    const needLinks = [COURSE_ASSIGNED, COURSE_DUE, TEAM_LATE, TEAM_FINISHED];
    return { mailer, writers: signIn, needLinks };
  }
  const writers = {
    ...signIn,
    [COURSE_ASSIGNED]: writeNewCourses(webOrigin),
    [COURSE_DUE]: writeReminder(webOrigin),
    [TEAM_LATE]: writeManagerReminder(webOrigin),
    [TEAM_FINISHED]: writeFinished(webOrigin),
  };
  return { mailer, writers, fill: fillReminders };
}
