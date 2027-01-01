// The learning summary and units routes of the mock API: the same paths, statuses and error codes
// as the real ones (apps/api/src/routes/progress-summary.ts). The Analytics page reads both.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  LearningSummaryQuery,
  UnitProgressQuery,
  type LearningDay,
  type LearningSummary,
  type OrgUnit,
} from '@open-lms/contracts';
import { completionNow, courseFailureNow, teamEnrolments } from './admin-courses.ts';
import { failure, type Answer } from './answers.ts';
import { atRisk } from './at-risk.ts';
import type { Enrolled } from './courses-data.ts';
import { findUnit, listUnits, type Scope } from './org-tree-read.ts';
import { treeNow } from './org-tree.ts';
import { personaFailure, send, tokenOf, whoCalls } from './people.ts';
import { UNREACHABLE } from './personas.ts';
import { progressReach } from './progress-reach.ts';

const DAY_MS = 86_400_000;
const SHARES = [0.86, 0.52, 0.71, 0.64, 0.93, 0.48];

// Each unit has its own numbers, the same on every run: they come from the digits of its id.
const seedOf = (id: string): number => Number(id.slice(-4));
function standingOf(id: string): { enrolments: number; completed: number } {
  const enrolments = 12 + ((seedOf(id) * 37) % 180);
  const share = SHARES[seedOf(id) % SHARES.length] ?? 1;
  return { enrolments, completed: Math.round(enrolments * share) };
}

/** Busy weekdays, quiet weekends and a slow rise, `daysAgo` days back. */
function dayOf(daysAgo: number, size: number): Pick<LearningDay, 'enrolled' | 'completed'> {
  const quiet = daysAgo % 7 < 2 ? 0.3 : 1;
  const rise = 1.3 - daysAgo / 200;
  const wave = (step: number) => 1 + Math.sin(daysAgo / step) / 3;
  return {
    enrolled: Math.round(size * quiet * rise * wave(3)),
    completed: Math.round(size * 0.7 * quiet * rise * wave(5)),
  };
}

type Totals = Pick<LearningDay, 'enrolled' | 'completed'>;
const sumOf = (days: readonly Totals[]): Totals => ({
  enrolled: days.reduce((sum, day) => sum + day.enrolled, 0),
  completed: days.reduce((sum, day) => sum + day.completed, 0),
});

type Unit = LearningSummary['unit'];

/** For a manager of some units, every number is counted from the enrollments of their people. */
const rowsFor = (token: string, scope: Scope, unit?: string): Enrolled[] | null =>
  scope === 'all' ? null : teamEnrolments(token, unit);

const standing = (rows: readonly Enrolled[]) => ({
  enrolments: rows.length,
  completed: rows.filter((row) => row.completedAt !== null).length,
});

/** The enrollments that stand now. */
function completionOf(token: string, rows: Enrolled[] | null, unit: Unit) {
  const everyones = () => (unit ? standingOf(unit.id) : completionNow(token));
  const { enrolments, completed } = rows ? standing(rows) : everyones();
  return { enrolments, completed, rate: enrolments === 0 ? null : completed / enrolments };
}

const daysSince = (at: string | null | undefined): number =>
  at ? Math.floor((Date.now() - Date.parse(at)) / DAY_MS) : Infinity;

const happenedOn = (rows: readonly Enrolled[], daysAgo: number): Totals => ({
  enrolled: rows.filter((row) => daysSince(row.enrolledAt) === daysAgo).length,
  completed: rows.filter((row) => daysSince(row.completedAt) === daysAgo).length,
});

function activeOf(rows: Enrolled[] | null, everyone: boolean) {
  if (!rows) {
    return everyone ? { last7Days: 46, last30Days: 118 } : { last7Days: 2, last30Days: 3 };
  }
  const within = (days: number) =>
    new Set(
      rows.filter((row) => daysSince(row.attempt?.lastActivityAt) < days).map((row) => row.userId),
    ).size;
  return { last7Days: within(7), last30Days: within(30) };
}

function coverageOf(scope: Scope, unit: Unit): LearningSummary['covers'] {
  if (unit) {
    return { units: [unit.id] };
  }
  return { units: scope === 'all' ? 'all' : [...scope] };
}

/** The period and the one before it, with what happened on each day. */
function periodOf(days: number, on: (daysAgo: number) => Totals) {
  const now = Date.now();
  const moment = (daysAgo: number) => new Date(now - daysAgo * DAY_MS).toISOString();
  const each = (from: number) =>
    Array.from({ length: days }, (_, at) => from - at).map((daysAgo) => ({
      to: moment(daysAgo),
      ...on(daysAgo),
    }));
  return {
    asOf: moment(0),
    period: { days, from: moment(days), to: moment(0) },
    daily: each(days - 1),
    previous: sumOf(each(2 * days - 1)),
  };
}

function summary(token: string, scope: Scope, url: URL): Answer {
  const query = LearningSummaryQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!query.success) {
    return failure('validation_failed', [{ path: 'query.days', message: 'mock: bad query' }]);
  }
  const { days, unit: id } = query.data;
  const found = id === undefined ? null : findUnit(treeNow(token), scope, id);
  if (id !== undefined && found === null) {
    return failure('not_found');
  }
  const unit = found && { id: found.id, name: found.name };
  const everyone = scope === 'all' && unit === null;
  const rows = rowsFor(token, scope, id);
  const counted = periodOf(days, (daysAgo) =>
    rows ? happenedOn(rows, daysAgo) : dayOf(daysAgo, everyone ? 14 : 3),
  );
  const body: LearningSummary = {
    ...counted,
    covers: coverageOf(scope, unit),
    unit,
    figures: {
      ...sumOf(counted.daily),
      activeLearners: activeOf(rows, everyone),
      completion: completionOf(token, rows, unit),
    },
  };
  return { status: 200, body };
}

function units(token: string, scope: Scope, url: URL): Answer {
  const query = UnitProgressQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!query.success) {
    return failure('validation_failed', [{ path: 'query.q', message: 'mock: bad query' }]);
  }
  const page = listUnits(treeNow(token), scope, query.data);
  const countsOf = ({ id, memberCount, childCount }: OrgUnit) => {
    const rows = memberCount + childCount === 0 ? [] : rowsFor(token, scope, id);
    return rows ? standing(rows) : standingOf(id);
  };
  return page === null
    ? failure('not_found')
    : {
        status: 200,
        body: {
          items: page.items.map((found) => {
            const { id, name, path } = found;
            return { id, name, path, ...countsOf(found) };
          }),
          nextCursor: page.nextCursor,
        },
      };
}

type Read = (token: string, scope: Scope, url: URL) => Answer;
function answerWith(read: Read) {
  return (req: IncomingMessage, res: ServerResponse, url: URL): void => {
    const caller = whoCalls(req);
    if (tokenOf(req).startsWith(UNREACHABLE)) {
      req.socket.destroy();
    } else if ('status' in caller) {
      send(res, personaFailure(caller));
    } else {
      const scope = progressReach(caller.token);
      const refused = courseFailureNow(caller.token) ?? (scope ? null : failure('forbidden'));
      send(res, refused ?? read(caller.token, scope ?? [], url));
    }
  };
}

export const answerAtRisk = answerWith(atRisk);
export const answerSummary = answerWith(summary);
export const answerUnitProgress = answerWith(units);
