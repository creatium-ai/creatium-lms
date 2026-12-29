import { SKILL_IDS_MAX } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  seedCourse,
  seedItem,
  seedLtiTool,
  seedModule,
  seedSkill,
  toolItem,
} from '@open-lms/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { CourseFile } from '../format.js';
import { type CourseWorld, EMPTY, filesIn, jsonIn, openCourseWorld } from './course-world.js';

let w: CourseWorld;
let author: Actor;
let zip: Buffer;

async function exportAssessments() {
  const organisationId = w.org;
  const courseId = await seedCourse(w.db, organisationId, EMPTY);
  const at = await seedModule(w.db, { organisationId, courseId });
  const tool = await seedLtiTool(w.db, organisationId);
  const activity = 'assessment';
  const link = await seedItem(w.db, at, 0, { activity });
  const lti = await seedItem(w.db, at, 1, { ...toolItem(tool.id), activity });
  const skillId = await seedSkill(w.db, organisationId, 'Listening');
  const other = await seedSkill(w.db, organisationId, 'Writing');
  await w.db.insert(schema.assessmentSkills).values([
    { organisationId, courseItemId: link, skillId },
    { organisationId, courseItemId: link, skillId: other },
    { organisationId, courseItemId: lti, skillId },
  ]);
  return w.download(author, courseId);
}

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
  zip = await exportAssessments();
});
afterAll(() => w.close());

it('exports names without IDs and leaves tool registration to the destination', async () => {
  const file = jsonIn(await filesIn(zip));
  expect(file.version).toBe(3);
  expect(JSON.stringify(file)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
  const [link, tool] = file.modules[0].lessons;
  expect(link.skillNames.sort()).toEqual(['Listening', 'Writing']);
  expect(tool).toMatchObject({ content: { kind: 'tool' }, skillNames: ['Listening'] });
  const { course, toolsLeftOut } = await w.bringIn(author, zip);
  expect(toolsLeftOut).toHaveLength(1);
  const again = jsonIn(await filesIn(await w.download(author, course.id)));
  expect(again.modules[0].lessons).toEqual([link]);
});

it('matches only existing names in the receiving organization', async () => {
  const other = await w.actor(['author'], w.otherOrg);
  await seedSkill(w.db, w.otherOrg, 'LISTENING');
  const { course } = await w.bringIn(other, zip);
  const again = jsonIn(await filesIn(await w.download(other, course.id)));
  expect(again.modules[0].lessons[0].skillNames).toEqual(['LISTENING']);
});

it('rejects raw IDs, excessive names and names on non-assessments', async () => {
  const file = jsonIn(await filesIn(zip));
  const [link] = file.modules[0].lessons;
  link.content.skillIds = [w.org];
  expect(CourseFile.safeParse(file).success).toBe(false);
  delete link.content.skillIds;
  link.skillNames = Array.from({ length: SKILL_IDS_MAX + 1 }, (_, i) => `Skill ${i}`);
  expect(CourseFile.safeParse(file).success).toBe(false);
  link.skillNames = ['Writing'];
  link.content.activity = 'video';
  expect(CourseFile.safeParse(file).success).toBe(false);
});
