import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, seedEnrolment } from '../../__tests__/course-seeds.js';
import { applyAll, finishCourse, seedRule, standing } from '../../__tests__/enrolment-rules.js';
import { onPath, seedAssignment, seedPath } from '../../__tests__/learning-paths.js';
import { personRow, policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { seedCaptions, seedCourseFile } from '../../__tests__/video-seeds.js';
import { companiesOwedCourses } from '../../enrolment-rules/after-course.js';
import { dryRunEnrolmentRule } from '../../enrolment-rules/dry-run.js';
import { linkPersonToSubject } from '../../first-sign-in.js';
import { updatePerson } from '../../people/edit.js';
import { listScimPeople } from '../../people/scim-read.js';
import { changeScimPerson } from '../../people/scim.js';
import { deactivatePerson, reactivatePerson } from '../../people/status.js';
import { enrolments } from '../../schema.js';
import { captionsFor } from '../../videos/captions.js';
import { FROM_OTHER_LMS } from '../from-other-lms.js';

let t: OpenTestDb;
let org: string;
let learner: string;
let courseId: string;
const rules = policy('people');

const addVisitor = () =>
  seedPerson(t.db, org, {
    email: `${randomUUID()}@from-other-lms.invalid`,
    status: 'active',
    source: FROM_OTHER_LMS,
    sourceId: randomUUID(),
  });

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  learner = await seedPerson(t.db, org, { status: 'active' });
  courseId = await seedCourse(t.db, org);
});

describe('somebody from another LMS gets nothing that is for the whole company', () => {
  const dryRun = (target: Parameters<typeof dryRunEnrolmentRule>[1]['target']) =>
    dryRunEnrolmentRule(t.db, { organisationId: org, courseId, target });

  it('no course by a rule, whether they come before it or after', async () => {
    await addVisitor();
    await seedRule(t.db, org, courseId, { kind: 'organisation' });
    await addVisitor();
    expect(await standing(t.db, courseId)).toEqual([learner]);
    await applyAll(t.db, org);
    expect(await standing(t.db, courseId)).toEqual([learner]);
  });

  it('no learning path, nor its courses', async () => {
    await addVisitor();
    const path = await seedPath(t.db, org, [courseId]);
    await seedAssignment(t.db, org, path, { kind: 'organisation' });
    await addVisitor();
    expect(await onPath(t.db, path)).toEqual([learner]);
    expect(await standing(t.db, courseId)).toEqual([learner]);
  });

  it.each([true, false])('no course that follows theirs (on enrolling: %s)', async (onEnrolled) => {
    const visitor = await addVisitor();
    const first = await seedCourse(t.db, org);
    const target = { kind: 'course', afterCourseId: first, onEnrolled } as const;
    await seedRule(t.db, org, courseId, target);
    for (const userId of [visitor, learner]) {
      await finishCourse(t.db, { organisationId: org, userId, courseId: first });
    }
    await applyAll(t.db, org);
    expect(await standing(t.db, courseId)).toEqual([learner]);
    expect(await companiesOwedCourses(t.db, { all: true })).not.toContain(org);
  });

  it('and is not counted before such a rule is saved', async () => {
    const visitor = await addVisitor();
    const first = await seedCourse(t.db, org);
    for (const userId of [visitor, learner]) {
      await finishCourse(t.db, { organisationId: org, userId, courseId: first });
    }
    expect(await dryRun({ kind: 'organisation' })).toMatchObject({ people: 1 });
    for (const enrolled of [true, undefined] as const) {
      const after = { kind: 'course', afterCourseId: first, enrolled } as const;
      expect(await dryRun(after)).toMatchObject({ people: 1 });
    }
  });
});

describe('the account of somebody from another LMS', () => {
  const email = () => `${randomUUID()}@example.test`;
  const directory = () => ({
    type: 'scim_token' as const,
    id: randomUUID(),
    organisationId: org,
    requestId: null,
  });

  it('keeps its address', async () => {
    const visitor = await addVisitor();
    const before = await personRow(t.db, visitor);
    const admin = await seedActor(t.db, org, 'admin');
    const change = { email: email(), was: { email: before.email } };
    expect(await updatePerson(t.db, admin, rules, visitor, change)).toEqual({
      ok: false,
      refused: 'email_fixed',
    });
    expect((await personRow(t.db, visitor)).email).toBe(before.email);
  });

  it('is of the other LMS only', async () => {
    const visitor = await addVisitor();
    const { totalResults, resources } = await listScimPeople(t.db, org, {
      startIndex: 1,
      count: 50,
    });
    expect(totalResults).toBe(1);
    expect(resources.map(({ id }) => id)).toEqual([learner]);
    const change = changeScimPerson(t.db, directory(), rules, visitor, (now) => ({
      ...now,
      email: email(),
    }));
    await expect(change).rejects.toMatchObject({ reason: 'not_found' });
  });

  it('is passed over at a first sign-in', async () => {
    const shared = email();
    await seedPerson(t.db, await seedOrganisation(t.db), {
      email: shared,
      status: 'active',
      source: FROM_OTHER_LMS,
      sourceId: randomUUID(),
    });
    const person = await seedPerson(t.db, org, { email: shared });
    const subject = randomUUID();
    expect(await linkPersonToSubject(t.db, { subject, email: shared })).toBe(true);
    expect((await personRow(t.db, person)).externalId).toBe(subject);
  });

  it('is open again at once after it was turned off', async () => {
    const visitor = await addVisitor();
    const admin = await seedActor(t.db, org, 'admin');
    await deactivatePerson(t.db, admin, rules, visitor);
    const back = await reactivatePerson(t.db, admin, rules, visitor);
    expect(back).toMatchObject({ ok: true, person: { status: 'active', hasSignedIn: true } });
  });
});

it('captions follow the one course', async () => {
  const mine = await seedEnrolment(t.db, org);
  const other = await seedCourse(t.db, org);
  const { id: videoId } = await seedCourseFile(t.db, org, other);
  const vtt = await seedCaptions(t.db, org, videoId);
  const { userId } = mine;
  await t.db.insert(enrolments).values({ organisationId: org, userId, courseId: other });
  const asked = { organisationId: org, userId, videoId, language: 'en' };
  expect(await captionsFor(t.db, asked)).toBe(vtt);
  expect(await captionsFor(t.db, { ...asked, courseId: other })).toBe(vtt);
  expect(await captionsFor(t.db, { ...asked, courseId: mine.courseId })).toBeUndefined();
});
