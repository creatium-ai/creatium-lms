// Who may not finish in time, by the rules of the real API (packages/db/src/courses/at-risk.ts).
import { AtRiskQuery, RISK_RULES, type AtRiskLearner, type RiskReason } from '@open-lms/contracts';
import { dueNow, pageOf } from './admin-courses.ts';
import { failure, type Answer } from './answers.ts';
import type { Enrolled } from './courses-data.ts';
import { findUnit, type Scope } from './org-tree-read.ts';
import { treeNow } from './org-tree.ts';

const DAY_MS = 86_400_000;
const PERCENT = 100;
const daysFrom = (from: number, to: number): number => (to - from) / DAY_MS;

/** How long nothing was done, from the last visit or else from the day they were enrolled. */
function quietReason({ attempt, enrolledAt }: Enrolled): RiskReason[] {
  const since = Date.parse(attempt?.lastActivityAt ?? enrolledAt);
  const days = Math.floor(daysFrom(since, Date.now()));
  const kind = attempt ? ('inactive' as const) : ('not_started' as const);
  return days >= RISK_RULES.quietDays ? [{ kind, days }] : [];
}

function behindReason({ attempt }: Enrolled, dueAt: string): RiskReason[] {
  const progress = attempt?.progress ?? 0;
  const daysLeft = Math.ceil(daysFrom(Date.now(), Date.parse(dueAt)));
  const isBehind = daysLeft <= RISK_RULES.nearDays && progress < RISK_RULES.littleShare;
  return isBehind
    ? [{ kind: 'little_done', percent: Math.floor(progress * PERCENT), daysLeft }]
    : [];
}

function failedReason({ scores }: Enrolled): RiskReason[] {
  const lessons = scores.filter(({ verdict }) => verdict === 'failed').length;
  return lessons > 0 ? [{ kind: 'failed', lessons }] : [];
}

/** Their due date, while it is ahead, in reach, and there is still something to finish. */
function dueInReach({ dueAt, completedAt, removedAt }: Enrolled): string | null {
  if (dueAt === null || completedAt !== null || removedAt !== null) {
    return null;
  }
  const left = daysFrom(Date.now(), Date.parse(dueAt));
  return left >= 0 && left < RISK_RULES.daysAhead ? dueAt : null;
}

function learnerOf({ row, title }: { row: Enrolled; title: string }): AtRiskLearner[] {
  const dueAt = dueInReach(row);
  if (dueAt === null) {
    return [];
  }
  const { enrolmentId, userId, displayName, email, courseId } = row;
  const reasons = [...quietReason(row), ...behindReason(row, dueAt), ...failedReason(row)];
  const course = { id: courseId, title };
  return reasons.length > 0
    ? [{ enrolmentId, userId, displayName, email, course, dueAt, reasons }]
    : [];
}

export function atRisk(token: string, scope: Scope, url: URL): Answer {
  const query = AtRiskQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!query.success) {
    return failure('validation_failed', [{ path: 'query.unit', message: 'mock: bad query' }]);
  }
  const { unit: id } = query.data;
  const unit = id === undefined ? null : findUnit(treeNow(token), scope, id);
  if (id !== undefined && unit === null) {
    return failure('not_found');
  }
  const learners = dueNow(token, id)
    .flatMap(learnerOf)
    .sort((one, other) => one.dueAt.localeCompare(other.dueAt));
  const page = pageOf(learners, url.searchParams);
  return page.status === 200
    ? {
        ...page,
        body: { ...(page.body as object), unit: unit && { id: unit.id, name: unit.name } },
      }
    : page;
}
