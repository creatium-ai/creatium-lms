import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { readPersonJob, readJob } from '../job-read.js';
import { saveJobTargets, setJobTitle } from '../job-write.js';
import { listJobRoles } from '../job-roles.js';
import { listSkills } from '../skills.js';
import { auditEvents, learnerSkillLevels, roleSkillTargets, skills, users } from '../schema.js';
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
const page = { limit: 1 };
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
    expect(await setJobTitle(db, actor, id, job, n ? job : null)).toBe('saved');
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
  await setJobTitle(db, actor, id, null, job);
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

it('rejects stale assignments and removals under the person lock', async () => {
  const { db } = t;
  const organisationId = await seedOrganisation(db);
  const id = await seedPerson(db, organisationId);
  const actor = { organisationId, id, requestId: null };
  const first = await seedJobRole(db, organisationId);
  const next = await seedJobRole(db, organisationId);
  expect(await setJobTitle(db, actor, id, first, null)).toBe('saved');
  expect(await setJobTitle(db, actor, id, next, null)).toBe('changed');
  expect(await setJobTitle(db, actor, id, next, first)).toBe('saved');
  expect(await setJobTitle(db, actor, id, null, first)).toBe('changed');
  expect(await setJobTitle(db, actor, id, next, first)).toBe('changed');
  expect(await readPersonJob(db, organisationId, id, page)).toMatchObject({ title: { id: next } });
});

it('allows only removal after the person is deactivated', async () => {
  const { db } = t;
  const organisationId = await seedOrganisation(db);
  const actor = { organisationId, id: await seedPerson(db, organisationId), requestId: null };
  const id = await seedPerson(db, organisationId);
  const job = await seedJobRole(db, organisationId);
  const next = await seedJobRole(db, organisationId);
  expect(await setJobTitle(db, actor, id, job, null)).toBe('saved');
  await db
    .update(users)
    .set({ status: 'deactivated', deactivatedAt: new Date() })
    .where(eq(users.id, id));
  expect(await setJobTitle(db, actor, id, next, job)).toBe('not_found');
  expect(await setJobTitle(db, actor, id, null, job)).toBe('saved');
  expect(await setJobTitle(db, actor, id, job, null)).toBe('not_found');
  expect(await readPersonJob(db, organisationId, id, page, true)).toMatchObject({ title: null });
});

it('preserves creation dates and only updates changed levels', async () => {
  const { db } = t;
  const organisationId = await seedOrganisation(db);
  const actor = { organisationId, id: await seedPerson(db, organisationId), requestId: null };
  const jobRoleId = await seedJobRole(db, organisationId);
  const target = async () => ({ skillId: await seedSkill(db, organisationId), targetLevel: 2 });
  const keep = await target();
  const update = await target();
  const expected = [keep, update, await target()];
  const old = new Date('2020-01-01');
  await db.insert(roleSkillTargets).values(
    expected.map((row) => ({
      ...row,
      organisationId,
      jobRoleId,
      createdAt: old,
      updatedAt: old,
    })),
  );
  const changed = { ...update, targetLevel: 4 };
  const added = await target();
  const targets = [added, changed, keep];
  expect(await saveJobTargets(db, actor, jobRoleId, { expected, targets })).toBe('saved');
  const rows = await db
    .select()
    .from(roleSkillTargets)
    .where(eq(roleSkillTargets.jobRoleId, jobRoleId));
  expect(rows).toHaveLength(3);
  expect(rows.find((row) => row.skillId === changed.skillId)?.updatedAt).not.toEqual(old);
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ ...keep, createdAt: old, updatedAt: old }),
      expect.objectContaining({ ...changed, createdAt: old }),
      expect.objectContaining(added),
    ]),
  );
});
