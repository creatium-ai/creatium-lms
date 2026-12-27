import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listJobRoles, saveJobRole } from '../job-roles.js';
import { auditEvents, jobRoles, learnerProfiles, roleAssignments } from '../schema.js';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from './test-db.js';

let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => t.close());

async function company() {
  const organisationId = await seedOrganisation(t.db);
  return { organisationId, id: await seedPerson(t.db, organisationId), requestId: 'job-test' };
}

describe('job titles', () => {
  it('creates two and renames one without changing assignments or learner profiles', async () => {
    const actor = await company();
    const { organisationId, id } = actor;
    const learner = await seedPerson(t.db, organisationId);
    await t.db.insert(roleAssignments).values([
      { userId: id, organisationId, role: 'admin' },
      { userId: learner, organisationId, role: 'learner' },
    ]);
    const before = await t.db.select().from(roleAssignments);
    const first = await saveJobRole(t.db, actor, 'Designer');
    if ('refused' in first) {
      throw new Error(first.refused);
    }
    await t.db
      .insert(learnerProfiles)
      .values({ organisationId, userId: learner, jobRoleId: first.id });
    const second = await saveJobRole(t.db, actor, 'Editor');
    const renamed = await saveJobRole(t.db, actor, 'Artist', first.id);
    expect(renamed).toEqual({ ...first, name: 'Artist' });
    expect(await listJobRoles(t.db, organisationId, 25)).toEqual({
      items: [renamed, second],
      next: null,
    });
    expect(await t.db.select().from(roleAssignments)).toEqual(before);
    expect(await t.db.select().from(learnerProfiles)).toMatchObject([
      { userId: learner, jobRoleId: first.id },
    ]);
    await saveJobRole(t.db, actor, 'Artist', first.id);
    const logs = await t.db.select().from(auditEvents);
    expect(
      logs
        .filter((event) => event.organisationId === organisationId)
        .map((event) => event.action)
        .sort(),
    ).toEqual(['job_role.created', 'job_role.created', 'job_role.renamed']);
  });

  it('pages only this company and refuses renames across companies or of synced titles', async () => {
    const actor = await company();
    const other = await company();
    const { organisationId } = actor;
    const [synced] = await t.db
      .insert(jobRoles)
      .values({ organisationId, name: 'Analyst', source: 'hr' })
      .returning();
    await saveJobRole(t.db, actor, 'Writer');
    await saveJobRole(t.db, other, 'Writer');
    const page = await listJobRoles(t.db, organisationId, 1);
    expect(page.items).toEqual([{ id: synced.id, name: 'Analyst', manual: false }]);
    expect(page.next).toBeTruthy();
    expect(await listJobRoles(t.db, organisationId, 1, page.next!)).toMatchObject({
      items: [{ name: 'Writer' }],
      next: null,
    });
    expect(await saveJobRole(t.db, other, 'New', synced.id)).toEqual({ refused: 'not_found' });
    expect(await saveJobRole(t.db, actor, 'New', synced.id)).toEqual({ refused: 'synced' });
    expect((await listJobRoles(t.db, other.organisationId, 25)).items).toMatchObject([
      { name: 'Writer' },
    ]);
  });

  it('refuses duplicate names on create and rename without changing the original', async () => {
    const actor = await company();
    await saveJobRole(t.db, actor, 'Analyst');
    const job = await saveJobRole(t.db, actor, 'Editor');
    if ('refused' in job) {
      throw new Error(job.refused);
    }
    for (const id of [undefined, job.id]) {
      expect(await saveJobRole(t.db, actor, 'ANALYST', id)).toEqual({ refused: 'name_taken' });
    }
    expect(
      (await listJobRoles(t.db, actor.organisationId, 25)).items.map((item) => item.name),
    ).toEqual(['Analyst', 'Editor']);
  });
});
