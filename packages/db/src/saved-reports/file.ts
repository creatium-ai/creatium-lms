import { recordAudit } from '../audit.js';
import { type Database } from '../sign-in.js';
import { type ReportActor } from './hold.js';

/** That somebody took the people of a report as a file, and how many lines it had. */
export const recordReportFile = (
  db: Database,
  actor: ReportActor,
  targetId: string,
  lines: number,
): Promise<void> =>
  db.transaction((tx) =>
    recordAudit(tx, actor, {
      action: 'saved_report.exported',
      targetId,
      details: { lines: String(lines) },
    }),
  );
