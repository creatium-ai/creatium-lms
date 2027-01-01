import { and, eq, isNull, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedInModules, setHidden } from '../../__tests__/course-item-seeds.js';
import { deactivate, seedCourse } from '../../__tests__/course-seeds.js';
import { seedAssignment, seedPath } from '../../__tests__/learning-paths.js';
import { commitCounting, launchScorm, seedScormPackage } from '../../__tests__/scorm-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { attempts, courses, enrolmentRules, enrolments } from '../../schema.js';
import { listLearnersAtRisk, type AtRiskRequest } from '../at-risk.js';

const RULES = { daysAhead: 30, quietDays: 14, nearDays: 7, littleShare: 0.5 };
const SCORM = { kind: 'scorm', contentUrl: null, completionRule: 'content_reports' } as const;

let t: OpenTestDb;
let org: string;
let course: string;
let reader: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  course = await seedCourse(t.db, org, { title: 'Fire safety' });
  reader = await seedPerson(t.db, org, { status: 'active' });
});

const fromNow = (days: number) => sql`now() + ${days}::int * interval '24 hours'`;

interface Standing {
  /** Days from now, or none. */
  due?: number;
  enrolled?: number;
  /** How many days ago they were last there, and how far they are. */
  seen?: number;
  progress?: number;
}

/** Someone in the course: enrolled today, and due in ten days, unless said. */
async function add(displayName: string | null, standing: Standing = {}) {
  const { due = 10, enrolled = 0, seen, progress = 0 } = standing;
  const userId = await seedPerson(t.db, org, { displayName, status: 'active' });
  const [{ id }] = await t.db
    .insert(enrolments)
    .values({
      organisationId: org,
      userId,
      courseId: course,
      dueAt: fromNow(due),
      createdAt: fromNow(-enrolled),
    })
    .returning();
  if (seen !== undefined) {
    const lastActivityAt = fromNow(-seen);
    await t.db
      .insert(attempts)
      .values({ organisationId: org, enrolmentId: id, progress, lastActivityAt });
  }
  return { userId, id };
}

const list = (more: Partial<AtRiskRequest> = {}) =>
  listLearnersAtRisk(t.db, {
    scope: { organisationId: org, units: 'all' },
    rules: RULES,
    readerId: reader,
    limit: 50,
    ...more,
  });
const reasons = async () =>
  Object.fromEntries((await list()).items.map((row) => [row.displayName, row.reasons]));
const change = (
  id: string,
  values: Partial<Record<'completedAt' | 'removedAt' | 'endsAt', unknown>>,
) =>
  t.db
    .update(enrolments)
    .set(values as object)
    .where(eq(enrolments.id, id));

describe('who may not finish in time', () => {
  it('is whoever did nothing for two weeks, before or after the first visit', async () => {
    await add('Never', { enrolled: 20 });
    await add('New', { enrolled: 13 });
    await add('Away', { seen: 14, progress: 0.9 });
    await add('Busy', { seen: 13, progress: 0.1 });
    expect(await reasons()).toEqual({
      Never: [{ kind: 'not_started', days: 20 }],
      Away: [{ kind: 'inactive', days: 14 }],
    });
  });

  it('is whoever did less than half with a week left', async () => {
    await add('Behind', { due: 7, seen: 0, progress: 0.499 });
    await add('Half', { due: 7, seen: 0, progress: 0.5 });
    await add('Early', { due: 8, seen: 0, progress: 0.1 });
    expect(await reasons()).toEqual({
      Behind: [{ kind: 'little_done', percent: 49, daysLeft: 7 }],
    });
  });

  it('gives every reason there is', async () => {
    await add('Both', { due: 3, enrolled: 30 });
    expect((await reasons()).Both.map(({ kind }) => kind)).toEqual(['not_started', 'little_done']);
  });

  it('is nobody who is late, far from the day, or has none', async () => {
    await add('Late', { due: -1, enrolled: 30 });
    await add('Later', { due: 31, enrolled: 30 });
    const { id } = await add('No day', { enrolled: 30 });
    await t.db.update(enrolments).set({ dueAt: null }).where(eq(enrolments.id, id));
    expect(await reasons()).toEqual({});
  });

  it('is nobody who finished, was taken off, lost access or left, and never who asks', async () => {
    const quiet = { enrolled: 30 };
    await change((await add('Done', quiet)).id, { completedAt: new Date() });
    await change((await add('Off', quiet)).id, { removedAt: new Date() });
    await change((await add('Ended', quiet)).id, { endsAt: fromNow(-1) });
    await deactivate(t.db, (await add('Left', quiet)).userId);
    const me = await add('Me', quiet);
    expect(Object.keys(await reasons())).toEqual(['Me']);
    expect((await list({ readerId: me.userId })).items).toEqual([]);
  });

  it('is nobody in a course that is not published, or of another company', async () => {
    await add('Ada', { enrolled: 30 });
    const other = { organisationId: await seedOrganisation(t.db), units: 'all' } as const;
    expect((await list({ scope: other })).items).toEqual([]);
    await t.db.update(courses).set({ published: false }).where(eq(courses.id, course));
    expect(await reasons()).toEqual({});
  });

  it('is nobody in a scope of no team', async () => {
    await add('Ada', { enrolled: 30 });
    expect((await list({ scope: { organisationId: org, units: [] } })).items).toEqual([]);
  });
});

describe('the day it goes by', () => {
  const ruleInDays = (dueDays: number) =>
    t.db
      .insert(enrolmentRules)
      .values({ organisationId: org, courseId: course, kind: 'organisation', dueDays });

  it('is the soonest of their own, a rule and a learning path', async () => {
    const { userId } = await add('Ada', { due: 25, enrolled: 30 });
    const daysLeft = async () => {
      const [row] = (await list()).items;
      return Math.round((row.dueAt.getTime() - Date.now()) / 86_400_000);
    };
    expect(await daysLeft()).toBe(25);
    await ruleInDays(20);
    expect(await daysLeft()).toBe(20);
    const path = await seedPath(t.db, org, [course]);
    await seedAssignment(t.db, org, path, { kind: 'person', userId }, { dueDays: 12 });
    expect(await daysLeft()).toBe(12);
  });

  it('is not a later one once the soonest has passed', async () => {
    const { id } = await add('Ada', { due: -2, enrolled: 30 });
    await ruleInDays(20);
    expect((await list()).items).toEqual([]);
    await t.db.update(enrolments).set({ dueAt: null }).where(eq(enrolments.id, id));
    expect((await list()).items).toHaveLength(1);
  });
});

describe('a failed lesson', () => {
  async function failed(success: 'failed' | 'passed', completed = false) {
    const made = await seedInModules(t.db, org, [SCORM, SCORM]);
    for (const itemId of made.items) {
      await seedScormPackage(t.db, org, made.courseId, { target: { itemId } });
    }
    await t.db
      .update(enrolments)
      .set({ dueAt: fromNow(20) })
      .where(eq(enrolments.id, made.id));
    const { tokenHash } = await launchScorm(t.db, made, { itemId: made.items[0] });
    await commitCounting(t.db, tokenHash, {}, { success, completed });
    return made;
  }

  it('counts while it still has to be finished', async () => {
    const made = await failed('failed');
    const [row] = (await list()).items;
    expect(row.reasons).toEqual([{ kind: 'failed', lessons: 1 }]);
    await setHidden(t.db, made.items[0]);
    expect((await list()).items).toEqual([]);
  });

  it('does not count when it was passed, or is finished all the same', async () => {
    await failed('passed');
    await failed('failed', true);
    const open = await t.db
      .select()
      .from(attempts)
      .where(and(eq(attempts.organisationId, org), isNull(attempts.completedAt)));
    expect(open.length).toBeGreaterThan(0);
    expect((await list()).items).toEqual([]);
  });
});

describe('the pages', () => {
  it('have everyone once, the soonest first, and an email only for want of a name', async () => {
    const dueAt = new Date(Date.now() + 5 * 86_400_000);
    for (const name of ['Ada', 'Bo', null, 'Cy']) {
      const { id } = await add(name, { enrolled: 30 });
      await t.db.update(enrolments).set({ dueAt }).where(eq(enrolments.id, id));
    }
    await add('Soon', { due: 2, enrolled: 30 });
    const all = (await list()).items;
    expect(all).toHaveLength(5);
    expect(all[0].displayName).toBe('Soon');
    expect(all.filter(({ email }) => email !== null).map((row) => row.displayName)).toEqual([null]);
    const seen: string[] = [];
    let after: AtRiskRequest['after'];
    do {
      const { items, next } = await list({ limit: 2, after });
      seen.push(...items.map(({ enrolmentId }) => enrolmentId));
      after = next ?? undefined;
    } while (after);
    expect(seen).toEqual(all.map(({ enrolmentId }) => enrolmentId));
  });
});
