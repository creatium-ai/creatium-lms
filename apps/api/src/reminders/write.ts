import { readDueLetter, readManagerLetter } from '@open-lms/db';
import { linksFor } from '../course-emails/write.js';
import { companyLookOf } from '../invites/company-look.js';
import { managerMessage } from '../mail/manager-message.js';
import { reminderMessage } from '../mail/reminder-message.js';
import { type WriteEmail } from '../mail-queue/send.js';

/** The email that tells somebody which of their courses are due soon or late. */
export const writeReminder =
  (webOrigin: string): WriteEmail =>
  async (db, email) => {
    const letter = await readDueLetter(db, email);
    return letter && reminderMessage(letter, await linksFor(db, webOrigin, letter.company.slug));
  };

/** A company address opens the right LMS before taking the manager to Analytics. */
export const writeManagerReminder =
  (webOrigin: string): WriteEmail =>
  async (db, email) => {
    const letter = await readManagerLetter(db, email);
    if (!letter) {
      return undefined;
    }
    const company = await companyLookOf(db, letter.company.slug, webOrigin);
    return managerMessage(letter, {
      url: company ? `${webOrigin}/${company.slug}?to=analytics` : `${webOrigin}/admin/analytics`,
      logoUrl: company?.logoUrl,
      primaryColor: company?.color,
    });
  };
