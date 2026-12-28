import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { deactivate, seedCourse } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { type UnitScope, wholeOrganisation } from '../../unit-scope.js';
import { type EnrolmentKey } from '../enrolment-page.js';
import { type LearnerStatus } from '../learner-status.js';
import { listCourseLearners, type LearnerProgress } from '../lists.js';
import { countCourseProgress } from '../progress-counts.js';

const PAST = new Date('2026-01-10T00:00:00Z');
const FAR = new Date('2099-01-10T00:00:00Z');

let t: OpenTestDb;
let everyone: UnitScope;
let leeds: UnitScope;
let course: string;
let draft: string;

interface Case {
  due?: Date;
  done?: boolean;
  removed?: boolean;
  gone?: boolean;
  inLeeds?: boolean;
}
/** Every way to stand in a course that a filter could get wrong. */
const PEOPLE: Readonly<Record<string, Case>> = {
  late: { due: PAST },
  'late in Leeds': { due: PAST, inLeeds: true },
  'done in time': { due: FAR, done: true, inLeeds: true },
  'done after the day': { due: PAST, done: true },
  'has time': { due: FAR },
  'no day': {},
  'removed while late': { due: PAST, removed: true },
  'removed when done': { done: true, removed: true },
  'late but deactivated': { due: PAST, gone: true },
};

async function enrol(organisationId: string, unitId: string, [name, is]: [string, Case]) {
  const userId = await seedPerson(t.db, organisationId, { displayName: name, status: 'active' });
  if (is.gone) {
    await deactivate(t.db, userId);
  }
  if (is.inLeeds) {
    await t.db
      .insert(schema.orgUnitMembers)
      .values({ organisationId, orgUnitId: unitId, userId, source: 'manual' });
  }
  const mark = {
    organisationId,
    userId,
    dueAt: is.due,
    completedAt: is.done ? PAST : null,
    removedAt: is.removed ? PAST : null,
  };
  await t.db.insert(schema.enrolments).values([
    { ...mark, courseId: course },
    { ...mark, courseId: draft },
  ]);
}

const ofCourse = () => ({ organisationId: everyone.organisationId, courseId: course });

beforeAll(async () => {
  t = await openTestDb();
  const organisationId = await seedOrganisation(t.db);
  course = await seedCourse(t.db, organisationId);
  draft = await seedCourse(t.db, organisationId, { published: false });
  const unit = await seedUnit(t.db, organisationId, { name: 'Leeds' });
  everyone = wholeOrganisation(organisationId);
  leeds = { organisationId, units: [unit] };
  for (const person of Object.entries(PEOPLE)) {
    await enrol(organisationId, unit, person);
  }
});
afterAll(() => t.close());

interface Asked {
  scope?: UnitScope;
  courseId?: string;
  limit?: number;
}

/** Page by page, as a reader of the list goes through it. */
async function listed(status?: LearnerStatus, asked: Asked = {}): Promise<LearnerProgress[]> {
  const found: LearnerProgress[] = [];
  let after: EnrolmentKey | undefined;
  do {
    const page = await listCourseLearners(t.db, {
      scope: everyone,
      courseId: course,
      limit: 2,
      ...asked,
      status,
      after,
    });
    found.push(...page!.items);
    after = page!.next ?? undefined;
  } while (after);
  return found;
}
const names = (people: readonly LearnerProgress[]) => people.map(({ displayName }) => displayName);

describe('the learners of a course by how they stand', () => {
  it('are everyone ever enrolled without a filter, and with "all"', async () => {
    expect(names(await listed())).toEqual(Object.keys(PEOPLE));
    expect(names(await listed('all'))).toEqual(Object.keys(PEOPLE));
  });

  it('are with "late" exactly the rows the whole list marks as late', async () => {
    const marked = (await listed('all')).filter(({ overdue }) => overdue);
    expect(await listed('late')).toEqual(marked);
    expect(names(marked)).toEqual(['late', 'late in Leeds']);
  });

  it('are never late in a course nobody can open', async () => {
    expect(await listed('late', { courseId: draft })).toEqual([]);
  });

  it('are with "finished" those who did, in time or not, without the removed', async () => {
    expect(names(await listed('finished'))).toEqual(['done in time', 'done after the day']);
  });

  it('are with "not_finished" all the others who are still enrolled, the late ones too', async () => {
    expect(names(await listed('not_finished'))).toEqual([
      'late',
      'late in Leeds',
      'has time',
      'no day',
      'late but deactivated',
    ]);
  });

  it('finds those still enrolled without a completion or a course attempt across pages', async () => {
    const untouched = (await listed()).filter(
      (row) => row.removedAt === null && row.completedAt === null && row.attempt === null,
    );
    expect(await listed('not_started')).toEqual(untouched);
  });

  it('are only those of the reader’s own teams, whatever the filter', async () => {
    const found = async (status: LearnerStatus) => names(await listed(status, { scope: leeds }));
    expect(await found('all')).toEqual(['late in Leeds', 'done in time']);
    expect(await found('late')).toEqual(['late in Leeds']);
    expect(await found('finished')).toEqual(['done in time']);
    expect(await found('not_finished')).toEqual(['late in Leeds']);
    expect(await found('not_started')).toEqual(['late in Leeds']);
  });

  it('are the same after their access ended, and as many as the counts say', async () => {
    const { organisationId } = everyone;
    const courseId = await seedCourse(t.db, organisationId);
    const people = [
      ['done', { completedAt: PAST }],
      ['late', { dueAt: PAST }],
      ['no day', {}],
    ] as const;
    for (const [displayName, is] of people) {
      const userId = await seedPerson(t.db, organisationId, { displayName, status: 'active' });
      const row = { organisationId, userId, courseId, endsAt: PAST, ...is };
      await t.db.insert(schema.enrolments).values(row);
    }
    const found = async (status: LearnerStatus) => names(await listed(status, { courseId }));
    expect(await found('finished')).toEqual(['done']);
    expect(await found('late')).toEqual(['late']);
    expect(await found('not_finished')).toEqual(['late', 'no day']);
    const countsOf = await countCourseProgress(t.db, everyone, [courseId]);
    expect(countsOf(courseId)).toEqual({ learners: 3, completed: 1 });
  });

  it('say whose account is deactivated', async () => {
    const marked = (await listed('all')).filter(({ status }) => status === 'deactivated');
    expect(names(marked)).toEqual(['late but deactivated']);
  });

  it('are found late by a rule too, not only by a day of their own', async () => {
    await t.db
      .update(schema.enrolments)
      .set({ dueAt: null })
      .where(eq(schema.enrolments.courseId, course));
    const [rule] = await t.db
      .insert(schema.enrolmentRules)
      .values({ ...ofCourse(), kind: 'organisation', dueAt: PAST })
      .returning();
    // The day had not passed when the rule began to cover them.
    await t.db
      .update(schema.enrolmentRuleCoverage)
      .set({ since: new Date('2025-12-01T00:00:00Z') })
      .where(eq(schema.enrolmentRuleCoverage.ruleId, rule.id));
    const marked = (await listed('all')).filter(({ overdue }) => overdue);
    expect(marked.length).toBeGreaterThan(2);
    expect(await listed('late')).toEqual(marked);
  });
});
