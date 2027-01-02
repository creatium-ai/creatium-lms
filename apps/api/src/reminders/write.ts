import { readDueLetter, readFinishedLetter, readManagerLetter, type Database } from '@open-lms/db';
import { linksFor } from '../course-emails/write.js';
import { companyLookOf } from '../invites/company-look.js';
import { finishedMessage, managerMessage, type ManagerLinks } from '../mail/manager-message.js';
import { reminderMessage } from '../mail/reminder-message.js';
import { type WriteEmail } from '../mail-queue/send.js';

/** The email that tells somebody which of their courses are due soon or late. */
export const writeReminder =
  (webOrigin: string): WriteEmail =>
  async (db, email) => {
    const letter = await readDueLetter(db, email);
    return letter && reminderMessage(letter, await linksFor(db, webOrigin, letter.company.slug));
  };

/** A company address opens the right LMS before taking somebody to Analytics. */
export async function analyticsLinks(
  db: Database,
  webOrigin: string,
  slug: string | null,
): Promise<ManagerLinks> {
  const company = await companyLookOf(db, slug, webOrigin);
  return {
    url: company ? `${webOrigin}/${company.slug}?to=analytics` : `${webOrigin}/admin/analytics`,
    logo: company?.logo,
    primaryColor: company?.color,
  };
}

/** The weekly email that tells a manager who on their teams is late. */
export const writeManagerReminder =
  (webOrigin: string): WriteEmail =>
  async (db, email) => {
    const letter = await readManagerLetter(db, email);
    return (
      letter && managerMessage(letter, await analyticsLinks(db, webOrigin, letter.company.slug))
    );
  };

/** The weekly email that tells a manager who on their teams finished a course last week. */
export const writeFinished =
  (webOrigin: string): WriteEmail =>
  async (db, email) => {
    const letter = await readFinishedLetter(db, email);
    return (
      letter && finishedMessage(letter, await analyticsLinks(db, webOrigin, letter.company.slug))
    );
  };
