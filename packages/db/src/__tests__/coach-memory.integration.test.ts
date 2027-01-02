import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  findCoachMemory,
  findCoursesDone,
  findPastSessions,
  findRecentLessons,
  forgetCoachNotes,
  forgetOldCoachNotes,
  setOwnCoachMemory,
} from '../coach-memory.js';
import { recordLaunchResult } from '../courses/launch-result.js';
import { launchCourse } from '../courses/launch.js';
import { seedCorrectable } from '../courses/grade-corrections/__tests__/correction-seeds.js';
import { recordLtiScore } from '../lti/scores.js';
import * as schema from '../schema.js';
import { seedInModules, setHidden, setModuleHidden } from './course-item-seeds.js';
import {
  COACH_CONTENT,
  LINK_CONTENT,
  seedCourse,
  seedEnrolment,
  type SeededEnrolment,
} from './course-seeds.js';
import { judgeByAverage } from './pass-grade-seeds.js';
import { seedLtiLearner, seedLtiSharedCourse, startedLaunch } from './lti-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from './test-db.js';

const NOTE = { score: 0.4, skills: [{ name: 'Discovery', score: 0.4, improve: 'Ask more' }] };

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  judgeByAverage();
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const enrolled = (organisationId = org) => seedEnrolment(t.db, organisationId, COACH_CONTENT);
const personOf = ({ userId }: SeededEnrolment, organisationId = org) => ({
  organisationId,
  userId,
});

async function practice(
  e: SeededEnrolment,
  { mayNote = true, organisationId = org, before = () => Promise.resolve() } = {},
): Promise<string> {
  const person = personOf(e, organisationId);
  const launched = await launchCourse(t.db, { ...person, courseId: e.courseId });
  if (launched.status !== 'launched') {
    throw new Error(launched.status);
  }
  await before();
  const { launchId } = launched;
  const report = { ...person, launchId, score: 0.4, note: NOTE, mayNote: () => mayNote };
  expect(await recordLaunchResult(t.db, report)).toMatchObject({ status: 'recorded', score: 0.4 });
  return launchId;
}

async function rowOf(launchId: string) {
  const { launchResults } = schema;
  const [row] = await t.db.select().from(launchResults).where(eq(launchResults.launchId, launchId));
  return row;
}

describe('the note on a session', () => {
  it('is kept without asking, and read back for that learner', async () => {
    const e = await enrolled();
    await practice(e);
    await practice(e);
    expect(await findCoachMemory(t.db, personOf(e))).toEqual({ company: true, learner: true });
    const past = await findPastSessions(t.db, personOf(e));
    expect(past).toMatchObject([
      { courseId: e.courseId, kind: 'coach', daysAgo: 0, note: NOTE, times: 2 },
      { times: 2 },
    ]);
  });

  it('is not kept from another site, and the result still is', async () => {
    const launchId = await practice(await enrolled(), { mayNote: false });
    expect(await rowOf(launchId)).toMatchObject({ score: 0.4, coachNote: null });
  });

  it('is not kept once the learner turned memory off during the session', async () => {
    const e = await enrolled();
    const before = () => setOwnCoachMemory(t.db, personOf(e), false);
    expect(await rowOf(await practice(e, { before }))).toMatchObject({
      score: 0.4,
      coachNote: null,
    });
  });

  it('is not kept while the company has memory off', async () => {
    const other = await seedOrganisation(t.db);
    await t.db.insert(schema.aiCoaches).values({ organisationId: other, remembers: false });
    const e = await enrolled(other);
    const launchId = await practice(e, { organisationId: other });
    expect(await rowOf(launchId)).toMatchObject({ score: 0.4, coachNote: null });
  });

  it('stays when the same result is sent again without one', async () => {
    const e = await enrolled();
    const launchId = await practice(e);
    await recordLaunchResult(t.db, { ...personOf(e), launchId });
    expect((await rowOf(launchId)).coachNote).toEqual(NOTE);
  });

  it('never changes a skill level, also for a skill of the same name', async () => {
    const e = await enrolled();
    const { learnerSkillLevels: levels, skills } = schema;
    const [skill] = await t.db
      .insert(skills)
      .values({ organisationId: org, name: 'Discovery' })
      .returning();
    await t.db
      .insert(levels)
      .values({ ...personOf(e), skillId: skill.id, level: 4, source: 'assessment' });
    const kept = () => t.db.select().from(levels).where(eq(levels.userId, e.userId));
    const before = await kept();
    await practice(e);
    expect(before).toHaveLength(1);
    expect(await kept()).toEqual(before);
  });
});

describe('whose notes are read', () => {
  it('is one learner in one company', async () => {
    const e = await enrolled();
    await practice(e);
    const elsewhere = await seedOrganisation(t.db);
    expect(await findPastSessions(t.db, personOf(await enrolled()))).toEqual([]);
    expect(await findPastSessions(t.db, personOf(e, elsewhere))).toEqual([]);
    expect(await findCoachMemory(t.db, personOf(e, elsewhere))).toEqual({
      company: false,
      learner: false,
    });
  });
});

describe('recent lessons', () => {
  it('reads only the latest finish, even when its note has expired', async () => {
    const e = await enrolled();
    const first = await practice(e);
    const last = await practice(e);
    await t.db.execute(sql`update launch_results set recorded_at =
      case when launch_id = ${first} then '2024-01-01'::timestamptz
        else '2024-01-02 23:00:00-03'::timestamptz end
      where launch_id in (${first}, ${last})`);
    expect(await findRecentLessons(t.db, personOf(e))).toMatchObject([
      { kind: 'coach', finishedOn: '2024-01-03', practice: 0.4, note: null },
    ]);
    expect(await findRecentLessons(t.db, personOf(e, await seedOrganisation(t.db)))).toEqual([]);
    await t.db
      .update(schema.enrolments)
      .set({ removedAt: new Date() })
      .where(eq(schema.enrolments.id, e.id));
    expect(await findRecentLessons(t.db, personOf(e))).toEqual([]);
    await forgetCoachNotes(t.db, personOf(e));
  });

  it('reads a tool result only after the lesson is finished', async () => {
    const who = await seedLtiLearner(t.db, org);
    const { lineItemId, subject } = await startedLaunch(t.db, who);
    expect(await findRecentLessons(t.db, who)).toEqual([]);
    await recordLtiScore(t.db, who, {
      lineItemId,
      subject,
      scoreGiven: 7,
      scoreMaximum: 10,
      activityProgress: 'Completed',
      gradingProgress: 'FullyGraded',
      completed: true,
      comment: null,
      timestamp: new Date().toISOString(),
    });
    expect(await findRecentLessons(t.db, who)).toMatchObject([
      { kind: 'lesson', lti: { scoreGiven: 7, scoreMaximum: 10 }, note: null },
    ]);
  });
});

describe('a lesson that a trainer gives a score', () => {
  const given = async (userId: string) =>
    (await findRecentLessons(t.db, { organisationId: org, userId })).map((lesson) => lesson.given);

  it('has that of work once it is accepted', async () => {
    const c = await seedCorrectable(t.db, org);
    await c.accepted({ score: 90 });
    expect(await given(c.userId)).toEqual([0.9]);
  });

  it('has the corrected one from then on', async () => {
    const c = await seedCorrectable(t.db, org);
    await c.accepted({ score: 40 });
    expect(await c.correct({ score: 85, seen: 0 })).toMatchObject({ status: 'saved' });
    expect(await given(c.userId)).toEqual([0.85]);
  });
});

describe('somebody from another LMS', () => {
  it('has their score kept, and nothing said about the session', async () => {
    const e = await enrolled();
    await seedLtiSharedCourse(t.db, {
      organisationId: org,
      courseId: e.courseId,
      userId: e.userId,
    });
    expect(await findCoachMemory(t.db, personOf(e))).toEqual({ company: true, learner: false });
    expect(await rowOf(await practice(e))).toMatchObject({ score: 0.4, coachNote: null });
  });
});

describe('a finished lesson that its author hides later', () => {
  it('is left out, also when its whole module is hidden', async () => {
    const e = await seedInModules(t.db, org, [{ title: 'Opening a call' }]);
    const [itemId] = e.items;
    await t.db.insert(schema.attempts).values({
      organisationId: org,
      enrolmentId: e.id,
      itemId,
      number: 2,
      completedAt: new Date(),
    });
    const titles = async () =>
      (await findRecentLessons(t.db, personOf(e))).map(({ title }) => title);

    expect(await titles()).toEqual(['Opening a call']);
    await setHidden(t.db, itemId);
    expect(await titles()).toEqual([]);
    await setHidden(t.db, itemId, false);
    await setModuleHidden(t.db, e.module.id);
    expect(await titles()).toEqual([]);
  });
});

describe('forgetting', () => {
  it('deletes the notes of that learner only, and keeps their scores', async () => {
    const [e, other] = [await enrolled(), await enrolled()];
    const [mine, theirs] = [await practice(e), await practice(other)];
    await forgetCoachNotes(t.db, personOf(e, await seedOrganisation(t.db)));
    expect((await rowOf(mine)).coachNote).toEqual(NOTE);
    await forgetCoachNotes(t.db, personOf(e));
    expect(await rowOf(mine)).toMatchObject({ score: 0.4, coachNote: null });
    expect((await rowOf(theirs)).coachNote).toEqual(NOTE);
  });

  it('starts empty when memory is turned on again', async () => {
    const e = await enrolled();
    const launchId = await practice(e);
    await setOwnCoachMemory(t.db, personOf(e), false);
    await setOwnCoachMemory(t.db, personOf(e), true);
    await recordLaunchResult(t.db, { ...personOf(e), launchId, note: NOTE, mayNote: () => true });
    expect(await rowOf(launchId)).toMatchObject({ score: 0.4, coachNote: null });
    expect(await findPastSessions(t.db, personOf(e))).toEqual([]);
    expect(await findCoachMemory(t.db, personOf(e))).toMatchObject({ learner: true });
  });

  it('comes by itself after 180 days', async () => {
    const e = await enrolled();
    const [recent, old] = [await practice(e), await practice(e)];
    const age = (launchId: string, days: number) =>
      t.db.execute(sql`update launch_results
        set recorded_at = now() - make_interval(days => ${days}) where launch_id = ${launchId}`);
    await age(old, 181);
    await age(recent, 179);
    expect(await findPastSessions(t.db, personOf(e))).toHaveLength(1);
    expect(await forgetOldCoachNotes(t.db)).toBe(1);
    await recordLaunchResult(t.db, {
      ...personOf(e),
      launchId: old,
      note: NOTE,
      mayNote: () => true,
    });
    expect(await rowOf(old)).toMatchObject({ score: 0.4, coachNote: null });
    expect((await rowOf(recent)).coachNote).toEqual(NOTE);
  });
});

it('lists finished courses without the coaches and roleplays', async () => {
  const e = await enrolled();
  await practice(e);
  expect(await findCoursesDone(t.db, personOf(e))).toEqual([]);
  const courseId = await seedCourse(t.db, org, {
    ...LINK_CONTENT,
    completionRule: 'on_open',
    title: 'Safety first',
  });
  await t.db.insert(schema.enrolments).values({ organisationId: org, userId: e.userId, courseId });
  await launchCourse(t.db, { ...personOf(e), courseId });
  expect(await findCoursesDone(t.db, personOf(e))).toEqual([
    { title: 'Safety first', on: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) },
  ]);
  const elsewhere = await seedOrganisation(t.db);
  expect(await findCoursesDone(t.db, personOf(e, elsewhere))).toEqual([]);
});
