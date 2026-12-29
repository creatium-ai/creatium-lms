import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { hideItem } from '../../__tests__/course-item-seeds.js';
import { scoreFor, seedToolLessons, startedLesson } from '../../__tests__/lti-lesson-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedSkill,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { assessmentSkills, courseItems, learnerSkillLevels, skills } from '../../schema.js';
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

async function assessment() {
  const learner = await seedToolLessons(t.db, organisationId);
  const [courseItemId, otherId] = learner.items;
  await t.db
    .update(courseItems)
    .set({ activity: 'assessment' })
    .where(inArray(courseItems.id, learner.items));
  const skillId = await seedSkill(t.db, organisationId);
  const link = { organisationId, courseItemId, skillId };
  await t.db.insert(assessmentSkills).values(link);
  const started = await startedLesson(t.db, learner, courseItemId);
  const levels = () =>
    t.db.select().from(learnerSkillLevels).where(eq(learnerSkillLevels.userId, learner.userId));
  return { learner, link, started, levels, otherId };
}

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
