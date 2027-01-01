import { LEARNERS_FILE_ROWS, type ReportRows } from '@open-lms/contracts';
import {
  choiceMissing,
  listAllLearners,
  pageOfAllLearners,
  type AllLearnersRequest,
  type Database,
  type LearnerOfCourse,
  type ReportPosition,
  type SavedReportRow,
  type UnitScope,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { reportCells, reportCsv } from '../progress/learners-csv.js';
import { withTeams, type LearnersFile } from '../progress/learners-file.js';
import { progressPage } from '../progress/learners-page.js';
import { fieldsOf } from './answer.js';
import { reportCursor } from './cursor.js';

const MOST = LEARNERS_FILE_ROWS.toLocaleString('en-US');
const TOO_MANY = `One file holds up to ${MOST} lines, one for each person and course. Choose fewer people or one course.`;

/**
 * Whom a report is about, always with the eyes of the reader and never of who made it. Undefined
 * once its team, group or course is gone, or is not theirs to see: then it is about nobody.
 */
const askedOf = (
  scope: UnitScope,
  report: SavedReportRow,
): Omit<AllLearnersRequest, 'limit'> | undefined =>
  choiceMissing(report)
    ? undefined
    : {
        scope,
        status: report.status,
        unitId: report.unitId ?? undefined,
        groupId: report.groupId ?? undefined,
        courseId: report.courseId ?? undefined,
      };

/** The learners with everything a column of a report can say. */
async function toldOf(db: Database, scope: UnitScope, found: LearnerOfCourse[]) {
  const { items } = await progressPage(db, scope, { items: found, next: null });
  return withTeams(db, scope, items);
}

export async function reportPage(
  db: Database,
  { scope, report }: { scope: UnitScope; report: SavedReportRow },
  page: { limit: number; after?: ReportPosition },
): Promise<ReportRows> {
  const fields = fieldsOf(report);
  const asked = askedOf(scope, report);
  if (!asked) {
    return { fields, items: [], nextCursor: null };
  }
  const { items, next } = await pageOfAllLearners(db, { ...asked, ...page });
  const learners = await toldOf(db, scope, items);
  return {
    fields,
    items: learners.map((learner) => ({
      enrolmentId: learner.enrolmentId,
      cells: reportCells(learner, fields),
    })),
    nextCursor: reportCursor(next),
  };
}

/** The same lines as one file. Refused rather than cut short. */
export async function reportFile(
  db: Database,
  scope: UnitScope,
  report: SavedReportRow,
): Promise<LearnersFile> {
  const asked = askedOf(scope, report);
  const found = asked ? await listAllLearners(db, { ...asked, limit: LEARNERS_FILE_ROWS + 1 }) : [];
  if (found.length > LEARNERS_FILE_ROWS) {
    throw new ApiError('query_too_broad', TOO_MANY);
  }
  const csv = reportCsv(await toldOf(db, scope, found), fieldsOf(report));
  return { csv, rows: found.length };
}
