import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { readPersonJob, readJob } from '../job-read.js';
import { saveJobTargets, setJobTitle } from '../job-write.js';
import { listJobRoles } from '../job-roles.js';
import { listSkills } from '../skills.js';
import { auditEvents, learnerSkillLevels, skills } from '../schema.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedJobRole,
  seedSkill,
  type OpenTestDb,
} from './test-db.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
const page = { limit: 1, offset: 0 };
it('keeps levels on removal and audits real changes once without names', async () => {
  const { db } = t;
  const organisationId = await seedOrganisation(db);
  const id = await seedPerson(db, organisationId);
  const actor = { organisationId, id, requestId: null };
  const job = await seedJobRole(db, organisationId);
  const skillId = await seedSkill(db, organisationId);
  const level = { organisationId, userId: id, skillId, level: 2, source: 'manual' as const };
  await db.insert(learnerSkillLevels).values(level);
  const targets = [{ skillId, targetLevel: 4 }];
  for (let n = 0; n < 2; n++) {
    expect(await setJobTitle(db, actor, id, job)).toBe('saved');
    expect(await saveJobTargets(db, actor, job, { expected: [], targets })).toBe('saved');
  }
  expect(await readJob(db, organisationId, job, page, 100)).toMatchObject({
    people: [{ id }],
    targets,
  });
  expect(await listJobRoles(db, organisationId, 1)).toMatchObject({
    items: [{ peopleCount: 1, skillCount: 1 }],
  });
  expect(await listSkills(db, organisationId, 1)).toMatchObject({ items: [{ titleCount: 1 }] });
  expect(await readPersonJob(db, organisationId, id, page)).toMatchObject({
    skills: [{ level: 2, target: 4 }],
  });
  await saveJobTargets(db, actor, job, { expected: targets, targets: [] });
  await setJobTitle(db, actor, id, null);
  expect(await readPersonJob(db, organisationId, id, page)).toMatchObject({
    title: null,
    skills: [{ level: 2, target: null }],
  });
  expect(await db.select().from(learnerSkillLevels)).toMatchObject([level]);
  const events = await db.select().from(auditEvents);
  expect(events.map((e) => e.details)).toEqual([{}, {}, {}, {}]);
});

it('rejects a skill deleted after selection without dropping the remaining targets', async () => {
  const { db } = t;
  const organisationId = await seedOrganisation(db);
  const actor = { organisationId, id: await seedPerson(db, organisationId), requestId: null };
  const job = await seedJobRole(db, organisationId);
  const skillId = await seedSkill(db, organisationId);
  const expected = [{ skillId: await seedSkill(db, organisationId), targetLevel: 2 }];
  await saveJobTargets(db, actor, job, { expected: [], targets: expected });
  await db.delete(skills).where(eq(skills.id, skillId));
  const targets = [{ skillId, targetLevel: 4 }];
  expect(await saveJobTargets(db, actor, job, { expected, targets })).toBe('missing_skill');
  expect(await readJob(db, organisationId, job, page, 100)).toMatchObject({ targets: expected });
});
