import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedInModules, type InModules } from '../../__tests__/course-item-seeds.js';
import { seedCourse, seedEnrolment } from '../../__tests__/course-seeds.js';
import { scoreFor, seedToolLessons, startedLesson } from '../../__tests__/lti-lesson-seeds.js';
import { seedLtiLearner, startedLaunch } from '../../__tests__/lti-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { launchItem } from '../../courses/items/launch.js';
import { launchCourse } from '../../courses/launch.js';
import { confirmCompletion } from '../../courses/progress.js';
import { recordLtiScore } from '../../lti/index.js';
import * as schema from '../../schema.js';
import { type LearningEventKind } from '../../schema/learning-events.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { listLearningEvents, type LearningLogFilter } from '../index.js';

const { attempts, courses, learnerActivity, learningEvents, orgUnitMembers, users } = schema;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

async function pageOf(asked: Partial<LearningLogFilter> = {}) {
  const filter = { scope: wholeOrganisation(org), limit: 50, ...asked };
  const outcome = await listLearningEvents(t.db, filter);
  if ('refused' in outcome) {
    throw new Error('the log took too long');
  }
  return outcome.page;
}
const kindsOf = async (asked: Partial<LearningLogFilter>) =>
  (await pageOf(asked)).events.map(({ kind }) => kind);

async function open(who: InModules, itemId: string): Promise<string> {
  const result = await launchItem(t.db, { ...who, itemId });
  if (result.status !== 'launched') {
    throw new Error(`the launch was refused: ${result.status}`);
  }
  return result.attempt.id;
}
const finish = async (who: InModules, itemId: string) =>
  confirmCompletion(t.db, { ...who, attemptId: await open(who, itemId) });
const wasLastHere = (enrolmentId: string, ago: string) =>
  t.db
    .update(attempts)
    .set({ lastActivityAt: sql`now() - ${ago}::interval` })
    .where(eq(attempts.enrolmentId, enrolmentId));

describe('what is kept', () => {
  it('is each lesson started and completed, and then the course, newest first', async () => {
    const who = await seedInModules(t.db, org, [{ title: 'Burns' }, { title: 'Cuts' }]);
    const [first, second] = who.items;
    await finish(who, first);
    await finish(who, second);
    const { events } = await pageOf({ userId: who.userId });
    expect(events.map(({ kind, lesson }) => [kind, lesson?.title ?? null])).toEqual([
      ['course_completed', null],
      ['lesson_completed', 'Cuts'],
      ['started', 'Cuts'],
      ['lesson_completed', 'Burns'],
      ['started', 'Burns'],
    ]);
    expect(events[0].course.id).toBe(who.courseId);
  });

  it('is a course that is one lesson of its own, without naming a lesson', async () => {
    const who = await seedEnrolment(t.db, org);
    const launched = await launchCourse(t.db, who);
    const attemptId = launched.status === 'launched' ? launched.attempt.id : '';
    await confirmCompletion(t.db, { ...who, attemptId });
    const { events } = await pageOf({ userId: who.userId });
    expect(events.map(({ kind, lesson }) => [kind, lesson])).toEqual([
      ['course_completed', null],
      ['started', null],
    ]);
  });

  it('has nothing new for the same day, and one step for coming back later', async () => {
    const who = await seedInModules(t.db, org, [{}, {}]);
    const [lesson] = who.items;
    await open(who, lesson);
    await open(who, lesson);
    expect(await kindsOf({ userId: who.userId })).toEqual(['started']);
    await wasLastHere(who.id, '2 days');
    await open(who, lesson);
    await open(who, lesson);
    expect(await kindsOf({ userId: who.userId })).toEqual(['continued', 'started']);
  });

  it.each(['a lesson', 'a whole course'])(
    'does not take a grade of an outside tool for %s as coming back',
    async (what) => {
      const started = async () => {
        if (what === 'a lesson') {
          const who = await seedToolLessons(t.db, org);
          const score = scoreFor(await startedLesson(t.db, who, who.items[0]));
          return { who, enrolmentId: who.id, score };
        }
        const who = await seedLtiLearner(t.db, org);
        const score = scoreFor(await startedLaunch(t.db, who));
        return { who, enrolmentId: who.enrolmentId, score };
      };
      const { who, enrolmentId, score } = await started();
      await wasLastHere(enrolmentId, '2 days');
      const mine = eq(learnerActivity.userId, who.userId);
      await t.db
        .update(learnerActivity)
        .set({ lastActiveAt: sql`now() - interval '2 days'` })
        .where(mine);
      const lastHere = async () => [
        await t.db
          .select({ at: attempts.lastActivityAt })
          .from(attempts)
          .where(eq(attempts.enrolmentId, enrolmentId)),
        await t.db.select({ at: learnerActivity.lastActiveAt }).from(learnerActivity).where(mine),
      ];
      const before = await lastHere();
      const scope = { toolId: who.toolId, organisationId: org };
      const grade = { ...score, completed: false };
      expect(await recordLtiScore(t.db, scope, grade)).toBe('recorded');
      expect(await kindsOf({ userId: who.userId })).not.toContain('continued');
      expect(await lastHere()).toEqual(before);
    },
  );

  it('is one completion, also when the lesson is done again', async () => {
    const who = await seedInModules(t.db, org, [{}]);
    await finish(who, who.items[0]);
    await finish(who, who.items[0]);
    const kinds = await kindsOf({ userId: who.userId });
    expect(kinds.filter((kind) => kind !== 'started')).toEqual([
      'course_completed',
      'lesson_completed',
    ]);
  });
});

describe('reading the log', () => {
  const AT = new Date('2026-12-10T09:00:00Z');
  const keep = async (userId: string, courseId: string, kinds: LearningEventKind[], at = AT) =>
    t.db
      .insert(learningEvents)
      .values(
        kinds.map((kind) => ({ organisationId: org, userId, courseId, kind, happenedAt: at })),
      );
  const person = (displayName: string | null = 'Ada') =>
    seedPerson(t.db, org, { displayName, status: 'active' });

  it('gives each step once over the pages, also those of one moment', async () => {
    const [userId, courseId] = [await person(), await seedCourse(t.db, org)];
    await keep(userId, courseId, ['started', 'continued', 'lesson_completed', 'continued']);
    const whole = (await pageOf({ courseId })).events.map(({ id }) => id);
    const seen: string[] = [];
    let after: LearningLogFilter['after'];
    do {
      const { events, next } = await pageOf({ courseId, limit: 1, after });
      seen.push(...events.map(({ id }) => id));
      after = next ?? undefined;
    } while (after);
    expect(whole).toHaveLength(4);
    expect(seen).toEqual(whole);
  });

  it('is narrowed by person, course, kind and time', async () => {
    const [ada, ben] = [await person(), await person()];
    const [one, other] = [await seedCourse(t.db, org), await seedCourse(t.db, org)];
    await keep(ada, one, ['started', 'course_completed']);
    await keep(ada, other, ['started']);
    await keep(ben, one, ['started'], new Date('2026-12-12T09:00:00Z'));
    expect(await kindsOf({ userId: ada })).toHaveLength(3);
    expect(await kindsOf({ courseId: one })).toHaveLength(3);
    expect(await kindsOf({ courseId: one, userId: ada, kind: 'started' })).toEqual(['started']);
    const from = '2026-12-10T09:00:00Z';
    const to = '2026-12-12T09:00:00Z';
    // The start counts and the end does not.
    expect(await kindsOf({ courseId: one, from, to })).toHaveLength(2);
    expect(await kindsOf({ courseId: one, from: to })).toHaveLength(1);
  });

  it('is only what the reader may see', async () => {
    const [ada, ben] = [await person(), await person()];
    const courseId = await seedCourse(t.db, org);
    const unit = await seedUnit(t.db, org, { name: 'Sales' });
    await t.db.insert(orgUnitMembers).values({ organisationId: org, orgUnitId: unit, userId: ada });
    await keep(ada, courseId, ['started']);
    await keep(ben, courseId, ['started']);
    const people = async (asked: Partial<LearningLogFilter>) =>
      (await pageOf({ courseId, ...asked })).events.map((event) => event.person.id);
    expect((await people({})).sort()).toEqual([ada, ben].sort());
    const scope = { organisationId: org, units: [unit] };
    expect(await people({ scope })).toEqual([ada]);
    expect(await people({ scope, userId: ben })).toEqual([]);
    const elsewhere = wholeOrganisation(await seedOrganisation(t.db));
    expect(await people({ scope: elsewhere })).toEqual([]);
  });

  it('gives an email only for someone without a name', async () => {
    const courseId = await seedCourse(t.db, org);
    await keep(await person('Ada'), courseId, ['started']);
    expect((await pageOf({ courseId })).events[0].person).toMatchObject({
      displayName: 'Ada',
      email: null,
    });
    const nobodyYet = await person(null);
    await keep(nobodyYet, courseId, ['started']);
    const [row] = await t.db.select().from(users).where(eq(users.id, nobodyYet));
    const { events } = await pageOf({ courseId, userId: nobodyYet });
    expect(events[0].person.email).toBe(row.email);
  });

  it('leaves a deleted course out until it is back', async () => {
    const courseId = await seedCourse(t.db, org);
    await keep(await person(), courseId, ['started']);
    const deleted = (deletedAt: Date | null) =>
      t.db.update(courses).set({ published: false, deletedAt }).where(eq(courses.id, courseId));
    await deleted(new Date());
    expect(await kindsOf({ courseId })).toEqual([]);
    await deleted(null);
    expect(await kindsOf({ courseId })).toEqual(['started']);
  });
});
