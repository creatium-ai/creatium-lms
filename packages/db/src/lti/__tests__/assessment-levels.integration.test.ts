import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { hideItem } from '../../__tests__/course-item-seeds.js';
import { scoreFor, seedToolLessons, startedLesson } from '../../__tests__/lti-lesson-seeds.js';
import {
  openTestDb,
  seedJobRole,
  seedOrganisation,
  seedSkill,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { readPersonJob } from '../../job-read.js';
import {
  assessmentSkills,
  courseItems,
  learnerProfiles,
  learnerSkillLevels,
  roleSkillTargets,
  skills,
} from '../../schema.js';
import { listSkills } from '../../skills.js';
import { recordLtiScore } from '../scores.js';

let t: OpenTestDb;
let organisationId: string;

beforeAll(async () => {
  t = await openTestDb();
  organisationId = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

const earlier = '2026-01-01T10:00:00.000001Z';
const later = '2026-01-01T10:00:00.000002Z';
const latest = '2026-01-01T10:00:00.000003Z';

async function assessment(org = organisationId) {
  const learner = await seedToolLessons(t.db, org);
  const [courseItemId, otherId] = learner.items;
  await t.db
    .update(courseItems)
    .set({ activity: 'assessment' })
    .where(inArray(courseItems.id, learner.items));
  const skillId = await seedSkill(t.db, org);
  const link = { organisationId: org, courseItemId, skillId };
  await t.db.insert(assessmentSkills).values(link);
  const started = await startedLesson(t.db, learner, courseItemId);
  const levels = () =>
    t.db.select().from(learnerSkillLevels).where(eq(learnerSkillLevels.userId, learner.userId));
  return { learner, link, started, levels, otherId };
}

it('shows a scored level with and without a target and counts titles and assessments separately', async () => {
  const { db } = t;
  const org = await seedOrganisation(db);
  const { learner, link, started, otherId } = await assessment(org);
  const { userId } = learner;
  const { skillId } = link;
  const jobRoleId = await seedJobRole(db, org);
  const first = await seedSkill(db, org, 'Editing');
  await db.insert(assessmentSkills).values({ ...link, courseItemId: otherId });
  await db
    .insert(roleSkillTargets)
    .values({ organisationId: org, jobRoleId, skillId, targetLevel: 4 });
  expect(await recordLtiScore(db, learner, scoreFor(started))).toBe('recorded');
  const person = () => readPersonJob(db, org, userId, { limit: 1 });
  expect(await person()).toMatchObject({
    title: null,
    skills: [{ skillId, level: 3, target: null }],
  });
  await db.insert(learnerProfiles).values({ organisationId: org, userId, jobRoleId });
  expect(await person()).toMatchObject({ skills: [{ skillId, level: 3, target: 4 }] });
  const page = await listSkills(db, org, 1);
  expect(page.items).toMatchObject([{ id: first, titleCount: 0, assessmentCount: 0 }]);
  expect(await listSkills(db, org, 1, page.next!)).toMatchObject({
    items: [{ id: skillId, titleCount: 1, assessmentCount: 2 }],
    next: null,
  });
});

it('keeps the newest grade across assessments, even if lower, to the microsecond', async () => {
  const { learner, link, started, levels, otherId } = await assessment();
  await t.db.insert(assessmentSkills).values({ ...link, courseItemId: otherId });
  const other = await startedLesson(t.db, learner, otherId);
  const send = (launch: typeof started, timestamp: string, scoreGiven: number) =>
    recordLtiScore(t.db, learner, scoreFor(launch, { timestamp, scoreGiven }));
  expect(await send(started, later, 9)).toBe('recorded');
  expect(await send(other, earlier, 0)).toBe('recorded');
  expect(await send(other, later, 0)).toBe('recorded');
  expect(await levels()).toMatchObject([{ level: 5, source: 'assessment', skillId: link.skillId }]);
  expect(await send(other, latest, 0)).toBe('recorded');
  expect(await levels()).toMatchObject([{ level: 1 }]);
});

it('never applies a stale score to skills linked after the original score', async () => {
  const { learner, link, started, levels } = await assessment();
  const send = (timestamp: string) =>
    recordLtiScore(t.db, learner, scoreFor(started, { timestamp }));
  expect(await send(later)).toBe('recorded');
  await t.db.delete(assessmentSkills).where(eq(assessmentSkills.skillId, link.skillId));
  const skillId = await seedSkill(t.db, organisationId);
  await t.db.insert(assessmentSkills).values({ ...link, skillId });
  expect(await send(earlier)).toBe('stale');
  expect(await levels()).toMatchObject([{ skillId: link.skillId, level: 3 }]);
  expect(await send(latest)).toBe('recorded');
  expect((await levels()).map((row) => row.skillId).sort()).toEqual([link.skillId, skillId].sort());
});

it('updates every remaining skill when one skill was deleted', async () => {
  const { learner, link, started, levels } = await assessment();
  const ids = [await seedSkill(t.db, organisationId), await seedSkill(t.db, organisationId)];
  await t.db.insert(assessmentSkills).values(ids.map((skillId) => ({ ...link, skillId })));
  await t.db.delete(skills).where(eq(skills.id, link.skillId));
  expect(await recordLtiScore(t.db, learner, scoreFor(started))).toBe('recorded');
  expect((await levels()).map((row) => row.skillId).sort()).toEqual(ids.sort());
});

it('refuses another organization for both a skill link and a score', async () => {
  const { learner, link, started, levels } = await assessment();
  const elsewhere = await seedOrganisation(t.db);
  const skillId = await seedSkill(t.db, elsewhere);
  await expect(t.db.insert(assessmentSkills).values({ ...link, skillId })).rejects.toThrow();
  const scope = { ...learner, organisationId: elsewhere };
  expect(await recordLtiScore(t.db, scope, scoreFor(started))).toBe('no_line_item');
  expect(await levels()).toEqual([]);
});

it('does not apply a grade sent after a lesson was removed', async () => {
  const { learner, link, started, levels } = await assessment();
  await hideItem(t.db, link.courseItemId);
  expect(await recordLtiScore(t.db, learner, scoreFor(started))).toBe('no_line_item');
  expect(await levels()).toEqual([]);
});

it('ignores a tool that is no longer an assessment', async () => {
  const { learner, link, started, levels } = await assessment();
  await t.db
    .update(courseItems)
    .set({ activity: null })
    .where(eq(courseItems.id, link.courseItemId));
  expect(await recordLtiScore(t.db, learner, scoreFor(started))).toBe('recorded');
  expect(await levels()).toEqual([]);
});

it.each([
  { gradingProgress: 'PendingManual' },
  { scoreGiven: null },
  { scoreGiven: null, scoreMaximum: 0 },
])('stores %o without setting a level', async (change) => {
  const { learner, started, levels } = await assessment();
  expect(await recordLtiScore(t.db, learner, scoreFor(started, change))).toBe('recorded');
  expect(await levels()).toEqual([]);
});
