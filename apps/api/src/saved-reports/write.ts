import { readReportLetter } from '@open-lms/db';
import { reportsMessage } from '../mail/reports-message.js';
import { type WriteEmail } from '../mail-queue/send.js';
import { analyticsLinks } from '../reminders/write.js';
import { readerNow } from './reader.js';
import { tellReport } from './rows.js';

/** Of each report. The page has the rest. */
const LINES = 20;

/** The reports somebody asked for, as they stand now and as far as the person may see them now. */
export const writeReports =
  (webOrigin: string): WriteEmail =>
  async (db, email) => {
    const letter = await readReportLetter(db, email, readerNow, (tx, { scope }, report) =>
      tellReport(tx, { scope, report }, LINES),
    );
    return (
      letter && reportsMessage(letter, await analyticsLinks(db, webOrigin, letter.company.slug))
    );
  };
