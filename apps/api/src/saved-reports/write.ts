import { readReportLetter } from '@open-lms/db';
import { reportsMessage } from '../mail/reports-message.js';
import { type WriteEmail } from '../mail-queue/send.js';
import { analyticsLinks } from '../reminders/write.js';
import { readerByEmail } from './reader.js';
import { tellReport } from './rows.js';

/** Of each report. The page has the rest. */
const LINES = 20;

/** The report itself. A company address opens the right LMS first, and then the report. */
const reportAt = (analytics: string, id: string): string =>
  analytics.includes('?') ? `${analytics}&report=${id}` : `${analytics}/reports/${id}`;

/** The reports somebody asked for, as they stand now and as far as the person may see them now. */
export const writeReports =
  (webOrigin: string): WriteEmail =>
  async (db, email) => {
    const letter = await readReportLetter(db, email, readerByEmail, (tx, { scope }, report) =>
      tellReport(tx, { scope, report }, LINES),
    );
    if (!letter) {
      return undefined;
    }
    const links = await analyticsLinks(db, webOrigin, letter.company.slug);
    return reportsMessage(letter, { ...links, reportUrl: (id) => reportAt(links.url, id) });
  };
