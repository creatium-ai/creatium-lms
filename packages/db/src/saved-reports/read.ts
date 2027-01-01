import { and, asc, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { courseInScope } from '../courses/course-scope.js';
import { type LearnerStatus } from '../courses/learner-status.js';
import { notDeleted } from '../courses/not-deleted.js';
import { courses, groups, orgUnits, reportSchedules, savedReports, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { unitInScope, type UnitScope } from '../unit-scope.js';
import { type ReportEvery, type ReportReader, type SavedReportRow } from './types.js';

const r = savedReports;

/**
 * Their own, and the shared ones whose team or group they may see: the name of a report can tell
 * what is not theirs to know.
 */
function mayOpen({ userId, scope, groups: seesGroups }: ReportReader): SQL | undefined {
  const inTheirTeams =
    scope.units === 'all' ? undefined : or(isNull(r.unitId), unitInScope(scope, r.unitId));
  const shared = and(r.shared, inTheirTeams, seesGroups ? undefined : isNull(r.groupId));
  return or(eq(r.ownerId, userId), shared);
}

const COLUMNS = {
  report: savedReports,
  ownerName: users.displayName,
  unitName: orgUnits.name,
  groupName: groups.name,
  courseTitle: courses.title,
  emailEvery: reportSchedules.every,
  emailCodeRoles: reportSchedules.codeRoles,
};

const courseSeen = (scope: UnitScope): SQL | undefined =>
  and(
    eq(courses.id, r.courseId),
    eq(courses.organisationId, scope.organisationId),
    notDeleted,
    courseInScope(scope, courses.id),
  );

const selectReports = (db: Database | Transaction, reader: ReportReader, id?: string) => {
  const { scope } = reader;
  const { organisationId } = scope;
  return db
    .select(COLUMNS)
    .from(r)
    .innerJoin(users, eq(users.id, r.ownerId))
    .leftJoin(
      orgUnits,
      and(
        eq(orgUnits.id, r.unitId),
        eq(orgUnits.organisationId, organisationId),
        unitInScope(scope, orgUnits.id),
      ),
    )
    .leftJoin(
      groups,
      and(
        eq(groups.id, r.groupId),
        eq(groups.organisationId, organisationId),
        reader.groups ? undefined : sql`false`,
      ),
    )
    .leftJoin(courses, courseSeen(scope))
    .leftJoin(
      reportSchedules,
      and(eq(reportSchedules.reportId, r.id), eq(reportSchedules.userId, reader.userId)),
    )
    .where(
      and(
        eq(r.organisationId, organisationId),
        id === undefined ? undefined : eq(r.id, id),
        mayOpen(reader),
      ),
    )
    .orderBy(asc(sql`lower(${r.name})`), asc(r.id));
};

type Selected = Awaited<ReturnType<typeof selectReports>>[number];

const rowOf =
  ({ userId, scope, manages }: ReportReader) =>
  ({ report, ownerName, emailEvery, ...names }: Selected): SavedReportRow => {
    const { organisationId: _company, ownerId, createdAt: _made, status, ...rest } = report;
    const mine = ownerId === userId;
    return {
      ...rest,
      ...names,
      status: status as LearnerStatus,
      emailEvery: emailEvery as ReportEvery | null,
      mine,
      canDelete: mine || manages,
      // Whoever reads some teams only reads no other names.
      ownerName: mine || scope.units !== 'all' ? null : ownerName,
    };
  };

/** The reports this person can open, by name. */
export async function listSavedReports(
  db: Database | Transaction,
  reader: ReportReader,
): Promise<SavedReportRow[]> {
  return (await selectReports(db, reader)).map(rowOf(reader));
}

export async function findSavedReport(
  db: Database | Transaction,
  reader: ReportReader,
  id: string,
): Promise<SavedReportRow | undefined> {
  return (await selectReports(db, reader, id)).map(rowOf(reader)).at(0);
}
