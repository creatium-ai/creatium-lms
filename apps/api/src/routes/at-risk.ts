import { AtRiskList, AtRiskQuery, RISK_RULES } from '@open-lms/contracts';
import { findUnit, listLearnersAtRisk, type Database, type UnitScope } from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { overUnits, type Api } from '../http/route.js';
import { EnrolmentListKey } from './course-shapes.js';
import { noUnit } from './org-tree-answers.js';

/** The team asked for, for its name. One the caller may not see is answered like one that is not. */
async function teamOf(db: Database, scope: UnitScope, id: string | undefined) {
  if (id === undefined) {
    return null;
  }
  const unit = await findUnit(db, scope, id);
  if (!unit) {
    throw noUnit();
  }
  return { id: unit.id, name: unit.name };
}

export function registerAtRiskRoute(api: Api, db: () => Database): void {
  /**
   * Who may not finish a course in time and why, by plain rules. For whoever reads progress, about
   * the people they may see and never about themselves. No learner route gives any of it.
   */
  api.route({
    method: 'get',
    path: '/progress/at-risk',
    access: overUnits('progress.read'),
    query: AtRiskQuery,
    response: AtRiskList,
    errors: ['not_found'],
    handler: async ({ principal, scope, query: { cursor, limit, unit: unitId } }) => {
      const after = decodeCursor(EnrolmentListKey, cursor);
      const unit = await teamOf(db(), scope, unitId);
      const asked = { scope, unitId, rules: RISK_RULES, readerId: principal.id, after, limit };
      const { items, next } = await listLearnersAtRisk(db(), asked);
      const learners = items.map((item) => ({ ...item, dueAt: item.dueAt.toISOString() }));
      return { unit, items: learners, nextCursor: encodeCursor(next) };
    },
  });
}
