import { type PeopleActor } from '../../people/types.js';
import { type TestDb } from '../../__tests__/test-db.js';
import { createSavedReport, type ReportLimits } from '../change.js';
import { type ReaderOf } from '../reader.js';
import { type ReportSettings, type SavedReportRow } from '../types.js';

export const LIMITS: ReportLimits = { reports: 3, shared: 2 };

/** Who holds any role across the company reads everyone. Who holds one over a team reads that. */
export const readerOf: ReaderOf = ({ userId, organisationId }, roles) => {
  const isWide = roles.some(({ unitId }) => unitId === null);
  const units = roles.flatMap(({ unitId }) => unitId ?? []);
  const scope = { organisationId, units: isWide ? ('all' as const) : units };
  const manages = roles.some(({ role }) => role === 'it_admin');
  return roles.length > 0 ? { userId, scope, groups: isWide, manages } : undefined;
};

export const report = (more: Partial<ReportSettings> = {}): ReportSettings => ({
  ...{ name: 'Who is late', status: 'late', shared: false },
  ...{ unitId: null, groupId: null, courseId: null, fields: ['name', 'course'] },
  ...more,
});

export const ask = (
  db: TestDb,
  who: PeopleActor,
  more: Partial<ReportSettings> = {},
  key = crypto.randomUUID(),
) => createSavedReport(db, who, readerOf, { ...report(more), key, limits: LIMITS });

export async function made(
  db: TestDb,
  who: PeopleActor,
  more: Partial<ReportSettings> = {},
): Promise<SavedReportRow> {
  const outcome = await ask(db, who, more);
  if (!outcome.ok) {
    throw new Error(`no report: ${outcome.refused}`);
  }
  return outcome.report;
}
