import { readDueLetter } from '@open-lms/db';
import { linksFor } from '../course-emails/write.js';
import { reminderMessage } from '../mail/reminder-message.js';
import { type WriteEmail } from '../mail-queue/send.js';

/** The email that tells somebody which of their courses are due soon or late. */
export const writeReminder =
  (webOrigin: string): WriteEmail =>
  async (db, email) => {
    const letter = await readDueLetter(db, email);
    return letter && reminderMessage(letter, await linksFor(db, webOrigin, letter.company.slug));
  };
