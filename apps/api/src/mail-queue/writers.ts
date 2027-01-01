import {
  COURSE_ASSIGNED,
  COURSE_DUE,
  OWN_SIGN_IN,
  REPORT_EMAIL,
  TEAM_FINISHED,
  TEAM_LATE,
} from '@open-lms/db';
import { writeNewCourses } from '../course-emails/write.js';
import { type Mailer } from '../mail/mailer.js';
import { writeOwnSignIn } from '../my-sign-in/write.js';
import { fillReminders } from '../reminders/fill.js';
import { writeFinished, writeManagerReminder, writeReminder } from '../reminders/write.js';
import { fillReports } from '../saved-reports/fill.js';
import { writeReports } from '../saved-reports/write.js';
import { type MailQueue } from './send.js';

const NEED_LINKS = [COURSE_ASSIGNED, COURSE_DUE, TEAM_LATE, TEAM_FINISHED, REPORT_EMAIL];

/** When one of the two fails, the other goes on. */
const fill: NonNullable<MailQueue['fill']> = async (queue, stopping) =>
  ((await fillReminders(queue, stopping)) ?? 0) + (await fillReports(queue));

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
    return { mailer, writers: signIn, needLinks: NEED_LINKS };
  }
  const writers = {
    ...signIn,
    [COURSE_ASSIGNED]: writeNewCourses(webOrigin),
    [COURSE_DUE]: writeReminder(webOrigin),
    [TEAM_LATE]: writeManagerReminder(webOrigin),
    [REPORT_EMAIL]: writeReports(webOrigin),
    [TEAM_FINISHED]: writeFinished(webOrigin),
  };
  return { mailer, writers, fill };
}
