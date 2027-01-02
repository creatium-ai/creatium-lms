import { countAuditEvents, listAuditEvents, type AuditFilter } from '../../../audit-log/index.js';
import { listGroups } from '../../../groups/index.js';
import { listPathLearners, listReportedPaths, pathCounts } from '../../../learning-paths/index.js';
import { listUnitMembers } from '../../../org-unit-people.js';
import { listUnits, type UnitListOptions } from '../../../org-units-read.js';
import { countUnitProgress, readLearningSummary, readOverview } from '../../../overview/index.js';
import { type Database } from '../../../sign-in.js';
import { type UnitScope } from '../../../unit-scope.js';
import { type Read, read } from '../read.js';

const PAGE = 25;
const AUDIT_PAGE = 50;
const DAYS = 30;
const YEAR = 365;
// The totals of everyone there is, by day: there is no less to read.
const YEAR_BUDGET = 600;

const overview = (db: Database, scope: UnitScope) =>
  readOverview(db, {
    organisationId: scope.organisationId,
    days: DAYS,
    people: scope,
    learning: scope,
    courses: scope.units === 'all',
  });

// As `GET /progress/units` does.
async function unitProgress(db: Database, scope: UnitScope, asked: Partial<UnitListOptions> = {}) {
  const page = await listUnits(db, scope, { limit: PAGE, ...asked });
  const ids = page?.items.map(({ id }) => id) ?? [];
  const countsOf = await countUnitProgress(db, scope, ids);
  return ids.map(countsOf);
}

const FIGURES: readonly Read[] = [
  read('overview', 400, (db, { everyone }) => overview(db, everyone)),
  read('overview, manager of a division', 400, (db, { ofDivision }) => overview(db, ofDivision)),
  read('overview, manager of a team', 400, (db, { ofTeam }) => overview(db, ofTeam)),
  read('daily figures: 30 days', 400, (db, { everyone }) =>
    readLearningSummary(db, { scope: everyone, days: DAYS }),
  ),
  read('daily figures: a year', YEAR_BUDGET, (db, { everyone }) =>
    readLearningSummary(db, { scope: everyone, days: YEAR }),
  ),
  read('daily figures: a year of a division', YEAR_BUDGET, (db, { everyone, division }) =>
    readLearningSummary(db, { scope: everyone, days: YEAR, unitId: division }),
  ),
];

const UNITS: readonly Read[] = [
  read('teams: top of the tree', 150, (db, { everyone }) =>
    listUnits(db, everyone, { limit: PAGE }),
  ),
  read('teams: search', 150, (db, { everyone }) =>
    listUnits(db, everyone, { limit: PAGE, search: 'team 1' }),
  ),
  read('teams: everyone in a division', 150, (db, { everyone, division }) =>
    listUnitMembers(db, everyone, division, { limit: PAGE, descendants: true }),
  ),
  read('analytics: teams at the top', 400, (db, { everyone }) => unitProgress(db, everyone)),
  read('analytics: teams of a division', 400, (db, { everyone, division }) =>
    unitProgress(db, everyone, { parentId: division }),
  ),
  read('groups: first page', 150, (db, { everyone }) =>
    listGroups(db, everyone.organisationId, { limit: PAGE }),
  ),
];

const pathLearners = (name: string, status: 'all' | 'overdue', scope: 'everyone' | 'ofTeam') =>
  read(`learning path: ${name}`, 200, (db, { path: pathId, ...subjects }) =>
    listPathLearners(db, subjects[scope], { pathId, status, limit: PAGE }),
  );

const PATHS: readonly Read[] = [
  read('learning path: list', 200, (db, { everyone }) =>
    listReportedPaths(db, everyone, { limit: PAGE }),
  ),
  read('learning path: list, manager of a team', 200, (db, { ofTeam }) =>
    listReportedPaths(db, ofTeam, { limit: PAGE }),
  ),
  read('learning path: counts', 200, (db, { everyone, path }) => pathCounts(db, everyone, path)),
  read('learning path: counts, manager of a division', 200, (db, { ofDivision, path }) =>
    pathCounts(db, ofDivision, path),
  ),
  pathLearners('learners', 'all', 'everyone'),
  pathLearners('late learners', 'overdue', 'everyone'),
  pathLearners('late learners, manager of a team', 'overdue', 'ofTeam'),
];

const auditLog = (name: string, asked: Partial<AuditFilter> = {}) =>
  read(`audit log: ${name}`, 300, async (db, { everyone: { organisationId } }) => {
    const filter = { limit: AUDIT_PAGE, ...asked };
    const page = await listAuditEvents(db, organisationId, filter);
    return [page, await countAuditEvents(db, organisationId, filter)];
  });

const AUDIT: readonly Read[] = [
  auditLog('first page'),
  auditLog('one action', { actions: ['enrolment.removed'] }),
  auditLog('two actions', { actions: ['enrolment.added', 'person.updated'] }),
  read('audit log: one person', 300, (db, { everyone, busy }) =>
    listAuditEvents(db, everyone.organisationId, {
      limit: AUDIT_PAGE,
      subject: { type: 'person', id: busy },
    }),
  ),
];

export const REPORT_READS: readonly Read[] = [...FIGURES, ...UNITS, ...PATHS, ...AUDIT];
