import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  seedCourse,
  seedEnrolment,
  unnamed,
  type SeededEnrolment,
} from '../../__tests__/course-seeds.js';
import { expiresIn, giveCertificates, renew } from '../../__tests__/renewal-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedSkill,
  seedUnit,
  SQLSTATE,
  sqlStateOf,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import {
  attempts,
  auditEvents,
  courses,
  courseSkills,
  enrolments,
  learnerSkillLevels,
  orgUnitMembers,
} from '../../schema.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { copyCourse } from '../copy/index.js';
import { readCourseSkills, saveCourseSkills } from '../course-skills.js';
import { launchCourse } from '../launch.js';
import { confirmCompletion } from '../progress.js';
import { listMySkillCourses, readSkillEvidence } from '../skill-evidence.js';

let t: OpenTestDb;
let org: string;
let who: SeededEnrolment;
let negotiation: string;
let forecasting: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  who = await seedEnrolment(t.db, org, { title: 'Price talks' });
  negotiation = await seedSkill(t.db, org, 'Negotiation');
  forecasting = await seedSkill(t.db, org, 'Forecasting');
});

// Only a draft can be deleted.
const removeCourse = () =>
  t.db
    .update(courses)
    .set({ published: false, deletedAt: new Date() })
    .where(eq(courses.id, who.courseId));
const save = (skillIds: string[], was: string[] = [], courseId = who.courseId) =>
  saveCourseSkills(t.db, unnamed(org), { courseId, skillIds, was });
const read = (courseId = who.courseId, organisationId = org) =>
  readCourseSkills(t.db, { courseId, organisationId });
const finish = (completedAt: string, id = who.id) =>
  t.db
    .update(enrolments)
    .set({ completedAt: new Date(completedAt) })
    .where(eq(enrolments.id, id));
const mine = (skillId = negotiation, limit = 10) => listMySkillCourses(t.db, who, skillId, limit);
const evidence = (limit = 10) => readSkillEvidence(t.db, wholeOrganisation(org), who.userId, limit);
async function enrol(title: string, completedAt: string | null = null) {
  const courseId = await seedCourse(t.db, org, { title });
  const at = completedAt === null ? null : new Date(completedAt);
  await t.db
    .insert(enrolments)
    .values({ organisationId: org, userId: who.userId, courseId, completedAt: at });
  return courseId;
}

describe('the skills of a course', () => {
  it('start empty, and a change is recorded once', async () => {
    expect(await read()).toEqual([]);
    const both = [negotiation, forecasting].sort();
    expect(await save([negotiation, forecasting])).toEqual(both);
    expect(await save([forecasting, negotiation])).toEqual(both);
    expect(await read()).toEqual(both);
    const events = await t.db.select().from(auditEvents).where(eq(auditEvents.organisationId, org));
    expect(events).toMatchObject([
      { action: 'course.updated', targetId: who.courseId, details: { changed: ['skills'] } },
    ]);
  });

  it('refuse a change made from older ones', async () => {
    await save([negotiation]);
    expect(await save([forecasting])).toBe('changed_meanwhile');
    expect(await read()).toEqual([negotiation]);
    expect(await save([], [negotiation])).toEqual([]);
    expect(await read()).toEqual([]);
  });

  it('are those of the same company only', async () => {
    const other = await seedOrganisation(t.db);
    const theirs = await seedSkill(t.db, other, 'Negotiation');
    expect(await save([theirs])).toBe('missing_skill');
    expect(await save([negotiation], [], await seedCourse(t.db, other))).toBe('not_found');
    expect(await read(who.courseId, other)).toBeNull();
    const link = { organisationId: org, courseId: who.courseId, skillId: theirs };
    expect(await sqlStateOf(t.db.insert(courseSkills).values(link))).toBe(SQLSTATE.foreignKey);
  });

  it('cannot be read or changed once the course is deleted', async () => {
    await removeCourse();
    expect(await read()).toBeNull();
    expect(await save([negotiation])).toBe('not_found');
  });

  it('come along with a copy', async () => {
    await save([negotiation]);
    const copy = await copyCourse(t.db, unnamed(org), who.courseId);
    expect(copy).toMatchObject({ isNew: true });
    expect(await read((copy as { course: { id: string } }).course.id)).toEqual([negotiation]);
  });
});

describe('what finished courses show for a skill', () => {
  it('lists the learner’s own courses, and changes no level', async () => {
    const { userId } = who;
    await t.db
      .insert(learnerSkillLevels)
      .values({ organisationId: org, userId, skillId: negotiation, level: 2, source: 'manual' });
    const levels = () =>
      t.db.select().from(learnerSkillLevels).where(eq(learnerSkillLevels.userId, userId));
    const before = await levels();
    const begun = await enrol('Closing');
    await save([negotiation]);
    await save([negotiation], [], begun);
    await save([negotiation], [], await seedCourse(t.db, org));
    await t.db.insert(attempts).values({ organisationId: org, enrolmentId: who.id });
    expect(await mine()).toEqual([
      { id: begun, title: 'Closing', state: 'not_started', completedOn: null },
      { id: who.courseId, title: 'Price talks', state: 'in_progress', completedOn: null },
    ]);
    expect(await evidence()).toEqual({ courses: [], more: false });

    await finish('2026-12-08T22:00:00Z');
    expect(await mine()).toMatchObject([
      { id: who.courseId, state: 'completed', completedOn: '2026-12-08' },
      { id: begun, state: 'not_started' },
    ]);
    expect(await mine(forecasting)).toEqual([]);
    expect(await levels()).toEqual(before);
  });

  it('has a course that is renewed in progress until it is done again', async () => {
    const take = async () => {
      const launched = await launchCourse(t.db, who);
      const attemptId = 'attempt' in launched ? launched.attempt.id : launched.status;
      await confirmCompletion(t.db, { ...who, attemptId });
    };
    await save([negotiation]);
    await giveCertificates(t.db, who);
    await take();
    await expiresIn(t.db, who, 20);
    expect(await mine()).toMatchObject([{ state: 'completed' }]);

    expect(await renew(t.db, who)).toMatchObject({ status: 'started' });
    expect(await mine()).toMatchObject([{ state: 'in_progress', completedOn: null }]);
    await take();
    expect(await mine()).toMatchObject([{ state: 'completed' }]);
  });

  it('gives the day a person chose when it was marked by hand', async () => {
    await save([negotiation]);
    await t.db
      .update(enrolments)
      .set({
        completedAt: new Date('2026-12-07T20:00:00Z'),
        completedDay: '2026-12-08',
        completedReason: 'Done in class',
      })
      .where(eq(enrolments.id, who.id));
    expect(await mine()).toMatchObject([{ completedOn: '2026-12-08' }]);
  });

  it('names every skill, newest first, and says when there are more', async () => {
    await save([negotiation, forecasting]);
    await finish('2026-11-02T10:00:00Z');
    const newer = await enrol('Closing', '2026-12-08T10:00:00Z');
    await enrol('About no skill', '2026-12-09T10:00:00Z');
    await save([negotiation], [], newer);
    const closing = {
      id: newer,
      title: 'Closing',
      completedOn: '2026-12-08',
      skills: [{ id: negotiation, name: 'Negotiation' }],
    };
    expect(await evidence(1)).toEqual({ courses: [closing], more: true });
    expect(await evidence()).toEqual({
      courses: [
        closing,
        {
          id: who.courseId,
          title: 'Price talks',
          completedOn: '2026-11-02',
          skills: [
            { id: forecasting, name: 'Forecasting' },
            { id: negotiation, name: 'Negotiation' },
          ],
        },
      ],
      more: false,
    });
  });

  it('leaves out a course that was taken away or deleted', async () => {
    await save([negotiation]);
    await finish('2026-12-08T10:00:00Z');
    const set = (removedAt: Date | null) =>
      t.db.update(enrolments).set({ removedAt }).where(eq(enrolments.id, who.id));
    await set(new Date());
    expect([await mine(), (await evidence())?.courses]).toEqual([[], []]);
    await set(null);
    expect(await mine()).toHaveLength(1);
    await removeCourse();
    expect([await mine(), (await evidence())?.courses]).toEqual([[], []]);
  });

  it('is told only to someone who may read about the person', async () => {
    await save([negotiation]);
    await finish('2026-12-08T10:00:00Z');
    const sales = await seedUnit(t.db, org, { name: 'Sales' });
    const ofSales = () =>
      readSkillEvidence(t.db, { organisationId: org, units: [sales] }, who.userId, 10);
    expect(await ofSales()).toBeUndefined();
    await t.db
      .insert(orgUnitMembers)
      .values({ organisationId: org, orgUnitId: sales, userId: who.userId, source: 'manual' });
    expect((await ofSales())?.courses).toHaveLength(1);

    const other = await seedOrganisation(t.db);
    const elsewhere = wholeOrganisation(other);
    expect(await readSkillEvidence(t.db, elsewhere, who.userId, 10)).toBeUndefined();
    const stranger = await seedPerson(t.db, org, { status: 'active' });
    expect(await listMySkillCourses(t.db, { ...who, userId: stranger }, negotiation, 10)).toEqual(
      [],
    );
  });
});
